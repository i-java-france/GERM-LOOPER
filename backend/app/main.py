import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
import logging
import secrets
from random import SystemRandom

import jwt
from fastapi import Depends, FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.websockets import WebSocketState

from .db import SessionLocal, get_db
from .models import (
    GameEvent,
    GameRound,
    GameScore,
    PlayerSession,
    Room,
    RoomPlayer,
    RoundVocabulary,
    VocabularyWord,
    WebSocketTicket,
    WordEvaluation,
    utc_now,
)
from .realtime import room_connections
from .schemas import (
    ApprovalRequest,
    CheckerStateResponse,
    CheckerTransferRequest,
    CheckerWordView,
    EvaluationBatch,
    HealthResponse,
    JoinRequest,
    JoinResponse,
    LanguageUpdateRequest,
    PlayerView,
    RoomCreateRequest,
    RoomCreatedResponse,
    RoomSnapshot,
    RoundResultsResponse,
    RoundView,
    ScoreView,
    StartRoundRequest,
    StudyListResponse,
    StudyWordView,
    TimerActionRequest,
    WebSocketTicketResponse,
)
from .security import (
    AuthenticatedPlayer,
    create_websocket_ticket,
    get_authenticated_player,
    hash_token,
    issue_player_session,
    require_host,
    require_room_member,
)
from .settings import get_settings


logger = logging.getLogger("wort_duell")
settings = get_settings()
limiter = Limiter(key_func=get_remote_address, default_limits=["120/minute"])

TOPICS = (
    "Alltag",
    "Freundschaft",
    "Arbeit",
    "Liebe",
    "Reisen",
    "Familie",
    "Essen",
    "Freizeit",
)
RELATED_TOPICS = {
    "Alltag": ("Alltag", "Familie", "Essen"),
    "Freundschaft": ("Freundschaft", "Liebe", "Freizeit"),
    "Arbeit": ("Arbeit", "Alltag", "Reisen"),
    "Liebe": ("Liebe", "Freundschaft", "Familie"),
    "Reisen": ("Reisen", "Freizeit", "Alltag"),
    "Familie": ("Familie", "Alltag", "Essen"),
    "Essen": ("Essen", "Alltag", "Freizeit"),
    "Freizeit": ("Freizeit", "Freundschaft", "Reisen"),
}
PROMPTS = {
    "Alltag": "Was wäre dein perfekter freier Tag?",
    "Freundschaft": "Was macht eine richtig gute Freundschaft aus?",
    "Arbeit": "Wie sieht ein Arbeitstag aus, auf den du dich freust?",
    "Liebe": "Woran merkt man, dass zwei Menschen gut zusammenpassen?",
    "Reisen": "Wohin würdest du reisen und was würdest du dort erleben?",
    "Familie": "Welche Tradition sollte jede Familie haben?",
    "Essen": "Beschreibe dein perfektes Essen mit Freunden.",
    "Freizeit": "Wie verbringst du einen Tag, an dem du ganz frei entscheiden kannst?",
}
PREPARATION_SECONDS = 30


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _remaining_seconds(round_: GameRound) -> int:
    now = datetime.now(timezone.utc)
    if round_.status == "study":
        return 0
    if round_.status == "paused":
        return max(0, round_.paused_remaining_seconds or 0)
    if round_.status == "active" and round_.deadline_at is not None:
        return max(0, int((_as_utc(round_.deadline_at) - now).total_seconds()))
    return 0


def _preparation_remaining(round_: GameRound) -> int:
    if round_.status != "study" or round_.preparation_deadline_at is None:
        return 0
    return max(0, int((_as_utc(round_.preparation_deadline_at) - datetime.now(timezone.utc)).total_seconds()))


def _event(
    db: Session,
    room_id: str,
    event_type: str,
    actor_id: str | None,
    payload: dict,
) -> None:
    db.add(GameEvent(room_id=room_id, event_type=event_type, actor_player_id=actor_id, payload=payload))


def _approved_player(db: Session, room_id: str, player_id: str) -> RoomPlayer:
    player = db.scalar(
        select(RoomPlayer).where(
            RoomPlayer.id == player_id,
            RoomPlayer.room_id == room_id,
            RoomPlayer.approval_status == "approved",
        )
    )
    if player is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Approved room player not found")
    return player


def _get_room(db: Session, room_id: str) -> Room:
    room = db.get(Room, room_id)
    if room is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found")
    if _as_utc(room.expires_at) <= datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="This room has expired")
    return room


def _get_round(db: Session, room_id: str, round_id: str, *, lock: bool = False) -> GameRound:
    query = select(GameRound).where(GameRound.id == round_id, GameRound.room_id == room_id)
    if lock:
        query = query.with_for_update()
    round_ = db.scalar(query)
    if round_ is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Round not found")
    return round_


def _words_for_round(db: Session, round_id: str) -> list[CheckerWordView]:
    rows = db.execute(
        select(RoundVocabulary, VocabularyWord, WordEvaluation)
        .join(VocabularyWord, VocabularyWord.id == RoundVocabulary.word_id)
        .outerjoin(WordEvaluation, WordEvaluation.round_vocabulary_id == RoundVocabulary.id)
        .where(RoundVocabulary.round_id == round_id)
        .order_by(RoundVocabulary.position)
    ).all()
    return [
        CheckerWordView(
            id=round_word.id,
            position=round_word.position,
            german=word.german,
            english=word.english,
            example=word.example,
            status=evaluation.status if evaluation else "not_used",
            comment=evaluation.comment if evaluation else None,
        )
        for round_word, word, evaluation in rows
    ]


def _round_view(db: Session, round_: GameRound) -> RoundView:
    word_count = db.scalar(
        select(func.count(RoundVocabulary.id)).where(RoundVocabulary.round_id == round_.id)
    ) or 0
    evaluated_count = db.scalar(
        select(func.count(WordEvaluation.id))
        .join(RoundVocabulary, RoundVocabulary.id == WordEvaluation.round_vocabulary_id)
        .where(RoundVocabulary.round_id == round_.id)
    ) or 0
    return RoundView(
        id=round_.id,
        challenge_round_id=round_.challenge_round_id or round_.id,
        sequence=round_.sequence,
        status=round_.status,
        active_speaker_id=round_.active_speaker_id,
        checker_player_id=round_.checker_player_id,
        topic=round_.topic,
        prompt=round_.prompt,
        duration_seconds=round_.duration_seconds,
        preparation_remaining_seconds=_preparation_remaining(round_),
        remaining_seconds=_remaining_seconds(round_),
        word_count=word_count,
        evaluated_count=evaluated_count,
    )


def _room_snapshot(db: Session, room: Room) -> RoomSnapshot:
    players = db.scalars(
        select(RoomPlayer).where(RoomPlayer.room_id == room.id).order_by(RoomPlayer.created_at)
    ).all()
    latest_round = db.scalar(
        select(GameRound)
        .where(GameRound.room_id == room.id)
        .order_by(GameRound.sequence.desc())
        .limit(1)
    )
    score_rows = db.execute(
        select(
            GameScore.player_id,
            func.sum(GameScore.correct_count),
            func.sum(GameScore.correct_count + GameScore.incorrect_count + GameScore.not_used_count),
            func.count(GameScore.id),
        )
        .where(GameScore.room_id == room.id)
        .group_by(GameScore.player_id)
    ).all()
    scores = []
    for player_id, correct_count, total_words, turns_completed in score_rows:
        correct = int(correct_count or 0)
        total = int(total_words or 0)
        scores.append(
            ScoreView(
                player_id=player_id,
                correct_count=correct,
                total_words=total,
                turns_completed=int(turns_completed or 0),
                completion_percent=int(correct * 100 / total + 0.5) if total else 0,
            )
        )
    return RoomSnapshot(
        id=room.id,
        status=room.status,
        level=room.level,
        topic=room.topic,
        word_count=room.word_count,
        speaking_seconds=room.speaking_seconds,
        players=[
            PlayerView(
                id=player.id,
                nickname=player.nickname,
                display_name=player.display_name,
                language=player.language,
                role=player.role,
                approval_status=player.approval_status,
                online=room_connections.is_online(room.id, player.id),
            )
            for player in players
        ],
        active_round=_round_view(db, latest_round) if latest_round else None,
        scores=scores,
    )


def _append_default_evaluations(db: Session, round_: GameRound) -> None:
    words = db.scalars(
        select(RoundVocabulary).where(RoundVocabulary.round_id == round_.id)
    ).all()
    existing = set(
        db.scalars(
            select(WordEvaluation.round_vocabulary_id)
            .join(RoundVocabulary, RoundVocabulary.id == WordEvaluation.round_vocabulary_id)
            .where(RoundVocabulary.round_id == round_.id)
        ).all()
    )
    for word in words:
        if word.id not in existing:
            db.add(
                WordEvaluation(
                    round_vocabulary_id=word.id,
                    checker_player_id=round_.checker_player_id,
                    status="not_used",
                )
            )


def _finalize_round(db: Session, round_: GameRound, actor_id: str | None, reason: str) -> bool:
    if round_.status in {"completed", "cancelled"}:
        return False
    _append_default_evaluations(db, round_)
    db.flush()
    counts = db.execute(
        select(WordEvaluation.status, func.count(WordEvaluation.id))
        .join(RoundVocabulary, RoundVocabulary.id == WordEvaluation.round_vocabulary_id)
        .where(RoundVocabulary.round_id == round_.id)
        .group_by(WordEvaluation.status)
    ).all()
    score_counts = {key: int(count) for key, count in counts}
    score = db.scalar(
        select(GameScore).where(
            GameScore.round_id == round_.id,
            GameScore.player_id == round_.active_speaker_id,
        )
    )
    score_values = {
        "correct_count": score_counts.get("correct", 0),
        "incorrect_count": score_counts.get("incorrect", 0),
        "not_used_count": score_counts.get("not_used", 0),
    }
    if score is None:
        db.add(
            GameScore(
                room_id=round_.room_id,
                round_id=round_.id,
                player_id=round_.active_speaker_id,
                **score_values,
            )
        )
    else:
        for key, value in score_values.items():
            setattr(score, key, value)
    now = datetime.now(timezone.utc)
    round_.status = "completed"
    round_.deadline_at = None
    round_.paused_remaining_seconds = None
    round_.ended_at = now
    _event(db, round_.room_id, "round_finished", actor_id, {"round_id": round_.id, "reason": reason})
    return True


def _select_topic_and_words(db: Session, room: Room) -> tuple[str, list[VocabularyWord]]:
    target_topic = (
        SystemRandom().choice(TOPICS)
        if room.topic == "Zufälliges Thema"
        else room.topic
    )
    included_topics = RELATED_TOPICS[target_topic]
    candidates = db.scalars(
        select(VocabularyWord).where(
            VocabularyWord.level == room.level,
            VocabularyWord.topic.in_(included_topics),
        )
    ).all()
    unique_words = {}
    for word in candidates:
        unique_words.setdefault(word.german.strip().casefold(), word)
    pool = list(unique_words.values())
    if len(pool) < room.word_count:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Not enough vocabulary for {room.level} / {target_topic}; seed the vocabulary catalog.",
        )
    return target_topic, SystemRandom().sample(pool, room.word_count)


def _reuse_challenge_words(
    db: Session,
    room_id: str,
    challenge_round_id: str,
) -> tuple[GameRound, list[VocabularyWord]]:
    previous_round = db.get(GameRound, challenge_round_id)
    if previous_round is None or previous_round.room_id != room_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shared vocabulary challenge not found")
    root_id = previous_round.challenge_round_id or previous_round.id
    root_round = db.get(GameRound, root_id)
    if root_round is None or root_round.room_id != room_id or root_round.status != "completed":
        raise _issue_error("The shared vocabulary challenge must have a completed turn before reuse.")
    words = db.scalars(
        select(VocabularyWord)
        .join(RoundVocabulary, RoundVocabulary.word_id == VocabularyWord.id)
        .where(RoundVocabulary.round_id == root_round.id)
        .order_by(RoundVocabulary.position)
    ).all()
    if len(words) != _get_room(db, room_id).word_count:
        raise _issue_error("The shared vocabulary challenge is incomplete.")
    return root_round, words


def _issue_error(detail: str, code: int = status.HTTP_409_CONFLICT) -> HTTPException:
    return HTTPException(status_code=code, detail=detail)


def _require_secret_access(actor: AuthenticatedPlayer, round_: GameRound) -> None:
    if actor.player.id == round_.active_speaker_id and round_.status != "completed":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="The active speaker cannot view the checking list")
    if actor.player.role != "admin" and actor.player.id != round_.checker_player_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the host or current checker may view these words")


async def _broadcast(room_id: str, event_type: str, payload: dict) -> None:
    await room_connections.broadcast(room_id, {"type": event_type, "payload": payload})


async def _timer_watchdog() -> None:
    while True:
        await asyncio.sleep(1)
        now = datetime.now(timezone.utc)
        with SessionLocal() as db:
            due_rounds = db.scalars(
                select(GameRound).where(
                    GameRound.status == "active",
                    GameRound.deadline_at.is_not(None),
                    GameRound.deadline_at <= now,
                )
            ).all()
            due_ids = [(round_.id, round_.room_id) for round_ in due_rounds]
            for round_id, room_id in due_ids:
                try:
                    round_ = db.scalar(
                        select(GameRound)
                        .where(GameRound.id == round_id)
                        .with_for_update()
                    )
                    if round_ is None or round_.status != "active" or round_.deadline_at is None:
                        continue
                    if _as_utc(round_.deadline_at) > datetime.now(timezone.utc):
                        continue
                    if _finalize_round(db, round_, None, "timeout"):
                        db.commit()
                        await _broadcast(room_id, "round_finished", {"round_id": round_id, "reason": "timeout"})
                except SQLAlchemyError:
                    db.rollback()
                    logger.exception("Could not finalize expired round %s", round_id)


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = asyncio.create_task(_timer_watchdog())
    try:
        yield
    finally:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


app = FastAPI(title="Wort-Duell API", version="1.0.0", lifespan=lifespan)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/healthz", response_model=HealthResponse, tags=["operations"])
def health() -> HealthResponse:
    return HealthResponse()


@app.post("/api/rooms", response_model=RoomCreatedResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("5/hour")
def create_room(
    request: Request,
    payload: RoomCreateRequest,
    db: Session = Depends(get_db),
) -> RoomCreatedResponse:
    invitation_token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    room = Room(
        invitation_hash=hash_token(invitation_token),
        status="waiting",
        level=payload.level,
        topic=payload.topic,
        word_count=payload.word_count,
        speaking_seconds=payload.duration_minutes * 60,
        created_at=now,
        expires_at=now + timedelta(hours=settings.room_ttl_hours),
    )
    player = RoomPlayer(
        room=room,
        nickname=payload.nickname,
        normalized_nickname=payload.nickname.casefold(),
        display_name=payload.display_name,
        language=payload.language,
        role="admin",
        approval_status="approved",
    )
    db.add(room)
    db.add(player)
    try:
        db.flush()
        access_token = issue_player_session(db, player, room)
        _event(db, room.id, "room_created", player.id, {"player_id": player.id})
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise _issue_error("That nickname is already used in this room.") from error
    invitation_url = f"{settings.cors_origins[0]}/online.html?join={invitation_token}"
    return RoomCreatedResponse(
        room_id=room.id,
        player_id=player.id,
        access_token=access_token,
        invitation_url=invitation_url,
    )


@app.post("/api/join/{invite_token}", response_model=JoinResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("20/minute")
async def join_room(
    request: Request,
    invite_token: str,
    payload: JoinRequest,
    db: Session = Depends(get_db),
) -> JoinResponse:
    room = db.scalar(select(Room).where(Room.invitation_hash == hash_token(invite_token)))
    if room is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invitation not found")
    if _as_utc(room.expires_at) <= datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="This invitation has expired")
    if room.status != "waiting":
        raise _issue_error("This room is no longer accepting players.", status.HTTP_410_GONE)
    player = RoomPlayer(
        room_id=room.id,
        nickname=payload.nickname,
        normalized_nickname=payload.nickname.casefold(),
        display_name=payload.display_name,
        language=payload.language,
        role="player",
        approval_status="pending",
    )
    db.add(player)
    try:
        db.flush()
        access_token = issue_player_session(db, player, room)
        _event(db, room.id, "player_join_requested", player.id, {"player_id": player.id})
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise _issue_error("That nickname is already used in this room.") from error
    await _broadcast(room.id, "player_join_requested", {"player_id": player.id})
    return JoinResponse(room_id=room.id, player_id=player.id, approval_status="pending", access_token=access_token)


@app.get("/api/rooms/{room_id}", response_model=RoomSnapshot)
def get_room(
    room_id: str,
    actor: AuthenticatedPlayer = Depends(get_authenticated_player),
    db: Session = Depends(get_db),
) -> RoomSnapshot:
    require_room_member(actor, room_id, require_approved=False)
    return _room_snapshot(db, actor.room)


@app.put("/api/rooms/{room_id}/language", response_model=RoomSnapshot)
def update_language(
    room_id: str,
    payload: LanguageUpdateRequest,
    actor: AuthenticatedPlayer = Depends(get_authenticated_player),
    db: Session = Depends(get_db),
) -> RoomSnapshot:
    require_room_member(actor, room_id, require_approved=False)
    actor.player.language = payload.language
    _event(db, room_id, "player_language_changed", actor.player.id, {"language": payload.language})
    db.commit()
    return _room_snapshot(db, actor.room)


@app.post("/api/rooms/{room_id}/players/{player_id}/approval", response_model=RoomSnapshot)
async def decide_player(
    room_id: str,
    player_id: str,
    payload: ApprovalRequest,
    actor: AuthenticatedPlayer = Depends(get_authenticated_player),
    db: Session = Depends(get_db),
) -> RoomSnapshot:
    require_host(actor, room_id)
    player = db.scalar(
        select(RoomPlayer).where(RoomPlayer.id == player_id, RoomPlayer.room_id == room_id)
    )
    if player is None or player.role != "player" or player.approval_status != "pending":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pending player not found")
    player.approval_status = "approved" if payload.decision == "approve" else "rejected"
    if payload.decision == "reject":
        now = datetime.now(timezone.utc)
        for player_session in player.sessions:
            player_session.revoked_at = now
    event_type = "player_approved" if payload.decision == "approve" else "player_rejected"
    _event(db, room_id, event_type, actor.player.id, {"player_id": player.id})
    db.commit()
    if payload.decision == "reject":
        await room_connections.close_player(room_id, player_id)
    await _broadcast(
        room_id,
        "player_approval_changed",
        {"player_id": player.id, "approval_status": player.approval_status},
    )
    return _room_snapshot(db, actor.room)


@app.delete("/api/rooms/{room_id}/players/{player_id}", response_model=RoomSnapshot)
async def remove_player(
    room_id: str,
    player_id: str,
    actor: AuthenticatedPlayer = Depends(get_authenticated_player),
    db: Session = Depends(get_db),
) -> RoomSnapshot:
    require_host(actor, room_id)
    player = db.scalar(
        select(RoomPlayer).where(RoomPlayer.id == player_id, RoomPlayer.room_id == room_id)
    )
    if player is None or player.role != "player" or player.approval_status not in {"approved", "pending"}:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Active player not found")
    player.approval_status = "removed"
    now = datetime.now(timezone.utc)
    for player_session in player.sessions:
        player_session.revoked_at = now
    _event(db, room_id, "player_removed", actor.player.id, {"player_id": player.id})
    db.commit()
    await room_connections.close_player(room_id, player_id)
    await _broadcast(room_id, "player_removed", {"player_id": player.id})
    return _room_snapshot(db, actor.room)


@app.post("/api/rooms/{room_id}/rounds", response_model=RoundView, status_code=status.HTTP_201_CREATED)
async def create_round(
    room_id: str,
    payload: StartRoundRequest,
    actor: AuthenticatedPlayer = Depends(get_authenticated_player),
    db: Session = Depends(get_db),
) -> RoundView:
    require_host(actor, room_id)
    room = db.scalar(select(Room).where(Room.id == room_id).with_for_update())
    if room is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found")
    if _as_utc(room.expires_at) <= datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="This room has expired")
    existing = db.scalar(
        select(GameRound).where(
            GameRound.room_id == room_id,
            GameRound.status.in_(("study", "active", "paused")),
        )
    )
    if existing is not None:
        raise _issue_error("Finish the current turn before creating another.")
    approved_players = db.scalars(
        select(RoomPlayer).where(
            RoomPlayer.room_id == room_id,
            RoomPlayer.approval_status == "approved",
        )
    ).all()
    if len(approved_players) < 2:
        raise _issue_error("At least two approved players are required to start a turn.")
    speaker = _approved_player(db, room_id, payload.speaker_player_id)
    checker = _approved_player(db, room_id, payload.checker_player_id)
    if speaker.id == checker.id:
        raise _issue_error("The speaker cannot be their own checker.")
    last_round = db.scalar(
        select(GameRound)
        .where(GameRound.room_id == room_id, GameRound.status == "completed")
        .order_by(GameRound.sequence.desc())
        .limit(1)
    )
    if len(approved_players) == 2 and last_round and last_round.active_speaker_id == speaker.id:
        raise _issue_error("Players must alternate speaking turns.")

    root_round = None
    if payload.challenge_round_id:
        root_round, words = _reuse_challenge_words(db, room_id, payload.challenge_round_id)
        topic = root_round.topic
    else:
        topic, words = _select_topic_and_words(db, room)
    sequence = (db.scalar(select(func.max(GameRound.sequence)).where(GameRound.room_id == room_id)) or 0) + 1
    now = datetime.now(timezone.utc)
    round_ = GameRound(
        room_id=room_id,
        challenge_round_id=root_round.id if root_round else None,
        sequence=sequence,
        active_speaker_id=speaker.id,
        checker_player_id=checker.id,
        topic=topic,
        prompt=PROMPTS[topic],
        status="study",
        duration_seconds=room.speaking_seconds,
        started_at=None,
        preparation_deadline_at=now + timedelta(seconds=PREPARATION_SECONDS),
        created_at=now,
    )
    db.add(round_)
    db.flush()
    if root_round is None:
        round_.challenge_round_id = round_.id
        db.flush()
    db.add_all(
        RoundVocabulary(round_id=round_.id, word_id=word.id, position=index)
        for index, word in enumerate(words)
    )
    room.status = "active"
    _event(
        db,
        room_id,
        "round_created",
        actor.player.id,
        {
            "round_id": round_.id,
            "speaker_player_id": speaker.id,
            "checker_player_id": checker.id,
            "sequence": sequence,
        },
    )
    db.commit()
    await _broadcast(
        room_id,
        "round_created",
        {"round_id": round_.id, "speaker_player_id": speaker.id, "checker_player_id": checker.id},
    )
    return _round_view(db, round_)


@app.get(
    "/api/rooms/{room_id}/rounds/{round_id}/study-list",
    response_model=StudyListResponse,
)
def get_study_list(
    room_id: str,
    round_id: str,
    actor: AuthenticatedPlayer = Depends(get_authenticated_player),
    db: Session = Depends(get_db),
) -> StudyListResponse:
    require_room_member(actor, room_id)
    round_ = _get_round(db, room_id, round_id)
    if round_.status != "study":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Study words are hidden after speaking starts")
    words = db.execute(
        select(RoundVocabulary, VocabularyWord)
        .join(VocabularyWord, VocabularyWord.id == RoundVocabulary.word_id)
        .where(RoundVocabulary.round_id == round_.id)
        .order_by(RoundVocabulary.position)
    ).all()
    return StudyListResponse(
        round_id=round_.id,
        topic=round_.topic,
        prompt=round_.prompt,
        preparation_seconds=_preparation_remaining(round_),
        words=[
            StudyWordView(
                id=round_word.id,
                position=round_word.position,
                german=word.german,
                english=word.english,
                example=word.example,
            )
            for round_word, word in words
        ],
    )


@app.post("/api/rooms/{room_id}/rounds/{round_id}/start", response_model=RoundView)
async def start_speaking(
    room_id: str,
    round_id: str,
    actor: AuthenticatedPlayer = Depends(get_authenticated_player),
    db: Session = Depends(get_db),
) -> RoundView:
    require_host(actor, room_id)
    round_ = _get_round(db, room_id, round_id, lock=True)
    if round_.status != "study":
        raise _issue_error("This round is not in the study phase.")
    now = datetime.now(timezone.utc)
    round_.status = "active"
    round_.started_at = now
    round_.preparation_deadline_at = None
    round_.deadline_at = now + timedelta(seconds=round_.duration_seconds)
    _event(db, room_id, "speaking_started", actor.player.id, {"round_id": round_.id})
    db.commit()
    await _broadcast(
        room_id,
        "speaking_started",
        {
            "round_id": round_.id,
            "speaker_player_id": round_.active_speaker_id,
            "checker_player_id": round_.checker_player_id,
            "deadline_at": _as_utc(round_.deadline_at).isoformat(),
        },
    )
    return _round_view(db, round_)


@app.post("/api/rooms/{room_id}/rounds/{round_id}/checker", response_model=RoundView)
async def transfer_checker(
    room_id: str,
    round_id: str,
    payload: CheckerTransferRequest,
    actor: AuthenticatedPlayer = Depends(get_authenticated_player),
    db: Session = Depends(get_db),
) -> RoundView:
    require_host(actor, room_id)
    round_ = _get_round(db, room_id, round_id, lock=True)
    if round_.status not in {"study", "active", "paused"}:
        raise _issue_error("Checker assignment can only change before the round ends.")
    checker = _approved_player(db, room_id, payload.checker_player_id)
    if checker.id == round_.active_speaker_id:
        raise _issue_error("The active speaker cannot be the checker.")
    previous_checker_id = round_.checker_player_id
    round_.checker_player_id = checker.id
    _event(
        db,
        room_id,
        "checker_transferred",
        actor.player.id,
        {"round_id": round_.id, "from_player_id": previous_checker_id, "to_player_id": checker.id},
    )
    db.commit()
    await _broadcast(
        room_id,
        "checker_transferred",
        {"round_id": round_.id, "checker_player_id": checker.id},
    )
    return _round_view(db, round_)


@app.get(
    "/api/rooms/{room_id}/rounds/{round_id}/checker-state",
    response_model=CheckerStateResponse,
)
def get_checker_state(
    room_id: str,
    round_id: str,
    actor: AuthenticatedPlayer = Depends(get_authenticated_player),
    db: Session = Depends(get_db),
) -> CheckerStateResponse:
    require_room_member(actor, room_id)
    round_ = _get_round(db, room_id, round_id, lock=True)
    _require_secret_access(actor, round_)
    if round_.status == "study":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Use the shared study list before speaking starts")
    return CheckerStateResponse(round_id=round_.id, status=round_.status, words=_words_for_round(db, round_.id))


@app.put("/api/rooms/{room_id}/rounds/{round_id}/evaluations", response_model=CheckerStateResponse)
async def update_evaluations(
    room_id: str,
    round_id: str,
    payload: EvaluationBatch,
    actor: AuthenticatedPlayer = Depends(get_authenticated_player),
    db: Session = Depends(get_db),
) -> CheckerStateResponse:
    require_room_member(actor, room_id)
    round_ = _get_round(db, room_id, round_id, lock=True)
    _require_secret_access(actor, round_)
    if round_.status not in {"active", "paused"}:
        raise _issue_error("Words may only be evaluated during a speaking turn.")
    if (
        round_.status == "active"
        and round_.deadline_at is not None
        and _as_utc(round_.deadline_at) <= datetime.now(timezone.utc)
    ):
        _finalize_round(db, round_, None, "timeout")
        db.commit()
        await _broadcast(room_id, "round_finished", {"round_id": round_.id, "reason": "timeout"})
        raise _issue_error("The speaking time has ended.", status.HTTP_409_CONFLICT)
    submitted_ids = {item.round_vocabulary_id for item in payload.evaluations}
    round_words = db.scalars(
        select(RoundVocabulary).where(
            RoundVocabulary.round_id == round_.id,
            RoundVocabulary.id.in_(submitted_ids),
        )
    ).all()
    if len(round_words) != len(submitted_ids):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="An evaluation references a word outside this round")
    existing = {
        evaluation.round_vocabulary_id: evaluation
        for evaluation in db.scalars(
            select(WordEvaluation).where(
                WordEvaluation.round_vocabulary_id.in_(submitted_ids)
            )
        ).all()
    }
    for item in payload.evaluations:
        evaluation = existing.get(item.round_vocabulary_id)
        if evaluation is None:
            evaluation = WordEvaluation(
                round_vocabulary_id=item.round_vocabulary_id,
                checker_player_id=actor.player.id,
            )
            db.add(evaluation)
        evaluation.status = item.status
        evaluation.comment = item.comment.strip() if item.comment and item.comment.strip() else None
        evaluation.checker_player_id = actor.player.id
    _event(db, room_id, "evaluations_updated", actor.player.id, {"round_id": round_.id, "count": len(submitted_ids)})
    db.commit()
    await room_connections.send_player(
        room_id,
        actor.player.id,
        {"type": "evaluations_updated", "payload": {"round_id": round_.id}},
    )
    return CheckerStateResponse(round_id=round_.id, status=round_.status, words=_words_for_round(db, round_.id))


@app.post("/api/rooms/{room_id}/rounds/{round_id}/timer", response_model=RoundView)
async def update_timer(
    room_id: str,
    round_id: str,
    payload: TimerActionRequest,
    actor: AuthenticatedPlayer = Depends(get_authenticated_player),
    db: Session = Depends(get_db),
) -> RoundView:
    require_host(actor, room_id)
    round_ = _get_round(db, room_id, round_id, lock=True)
    now = datetime.now(timezone.utc)
    if payload.action == "pause":
        if round_.status != "active" or round_.deadline_at is None:
            raise _issue_error("Only a running turn can be paused.")
        remaining = int((_as_utc(round_.deadline_at) - now).total_seconds())
        if remaining <= 0:
            _finalize_round(db, round_, None, "timeout")
            db.commit()
            await _broadcast(room_id, "round_finished", {"round_id": round_.id, "reason": "timeout"})
            raise _issue_error("The speaking time has ended.", status.HTTP_409_CONFLICT)
        round_.status = "paused"
        round_.paused_remaining_seconds = remaining
        round_.paused_at = now
        round_.deadline_at = None
        event_type = "timer_paused"
    else:
        if round_.status != "paused" or not round_.paused_remaining_seconds:
            raise _issue_error("Only a paused turn can be resumed.")
        round_.status = "active"
        round_.deadline_at = now + timedelta(seconds=round_.paused_remaining_seconds)
        round_.paused_remaining_seconds = None
        round_.paused_at = None
        event_type = "timer_resumed"
    _event(db, room_id, event_type, actor.player.id, {"round_id": round_.id})
    db.commit()
    await _broadcast(
        room_id,
        event_type,
        {
            "round_id": round_.id,
            "deadline_at": _as_utc(round_.deadline_at).isoformat() if round_.deadline_at else None,
            "remaining_seconds": _remaining_seconds(round_),
        },
    )
    return _round_view(db, round_)


@app.post("/api/rooms/{room_id}/rounds/{round_id}/finish", response_model=RoundResultsResponse)
async def finish_round(
    room_id: str,
    round_id: str,
    actor: AuthenticatedPlayer = Depends(get_authenticated_player),
    db: Session = Depends(get_db),
) -> RoundResultsResponse:
    require_host(actor, room_id)
    round_ = _get_round(db, room_id, round_id, lock=True)
    if round_.status not in {"study", "active", "paused"}:
        raise _issue_error("This turn has already ended.")
    reason = (
        "timeout"
        if round_.status == "active"
        and round_.deadline_at is not None
        and _as_utc(round_.deadline_at) <= datetime.now(timezone.utc)
        else "host_finished"
    )
    _finalize_round(db, round_, actor.player.id if reason == "host_finished" else None, reason)
    db.commit()
    await _broadcast(room_id, "round_finished", {"round_id": round_.id, "reason": reason})
    return _round_results(db, round_)


def _round_results(db: Session, round_: GameRound) -> RoundResultsResponse:
    if round_.status != "completed":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Results are available after the turn ends")
    score = db.scalar(
        select(GameScore).where(
            GameScore.round_id == round_.id,
            GameScore.player_id == round_.active_speaker_id,
        )
    )
    if score is None:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Final score is missing")
    speaker = db.get(RoomPlayer, round_.active_speaker_id)
    if speaker is None:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Speaker record is missing")
    total = score.correct_count + score.incorrect_count + score.not_used_count
    return RoundResultsResponse(
        round_id=round_.id,
        sequence=round_.sequence,
        speaker_player_id=speaker.id,
        speaker_nickname=speaker.nickname,
        correct_count=score.correct_count,
        incorrect_count=score.incorrect_count,
        not_used_count=score.not_used_count,
        completion_percent=int(score.correct_count * 100 / total + 0.5) if total else 0,
        words=_words_for_round(db, round_.id),
    )


@app.get("/api/rooms/{room_id}/rounds/{round_id}/results", response_model=RoundResultsResponse)
def get_round_results(
    room_id: str,
    round_id: str,
    actor: AuthenticatedPlayer = Depends(get_authenticated_player),
    db: Session = Depends(get_db),
) -> RoundResultsResponse:
    require_room_member(actor, room_id)
    return _round_results(db, _get_round(db, room_id, round_id))


@app.post(
    "/api/rooms/{room_id}/ws-ticket",
    response_model=WebSocketTicketResponse,
)
def mint_websocket_ticket(
    room_id: str,
    actor: AuthenticatedPlayer = Depends(get_authenticated_player),
    db: Session = Depends(get_db),
) -> WebSocketTicketResponse:
    require_room_member(actor, room_id, require_approved=False)
    ticket = create_websocket_ticket(db, actor)
    db.commit()
    return WebSocketTicketResponse(ticket=ticket)


@app.post("/api/rooms/{room_id}/close", response_model=RoomSnapshot)
async def close_room(
    room_id: str,
    actor: AuthenticatedPlayer = Depends(get_authenticated_player),
    db: Session = Depends(get_db),
) -> RoomSnapshot:
    require_host(actor, room_id)
    room = _get_room(db, room_id)
    room.status = "closed"
    now = datetime.now(timezone.utc)
    for player in room.players:
        for player_session in player.sessions:
            player_session.revoked_at = now
    _event(db, room_id, "room_closed", actor.player.id, {})
    db.commit()
    await _broadcast(room_id, "room_closed", {})
    for player in room.players:
        await room_connections.close_player(room_id, player.id)
    return _room_snapshot(db, room)


def _consume_websocket_ticket(db: Session, room_id: str, ticket: str) -> tuple[Room, RoomPlayer]:
    now = datetime.now(timezone.utc)
    with db.begin():
        record = db.scalar(
            select(WebSocketTicket)
            .where(
                WebSocketTicket.room_id == room_id,
                WebSocketTicket.ticket_hash == hash_token(ticket),
            )
            .with_for_update()
        )
        if (
            record is None
            or record.consumed_at is not None
            or _as_utc(record.expires_at) <= now
        ):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired WebSocket ticket")
        player_session = db.get(PlayerSession, record.player_session_id)
        if (
            player_session is None
            or player_session.revoked_at is not None
            or _as_utc(player_session.expires_at) <= now
            or player_session.room_id != room_id
        ):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="WebSocket session has expired")
        player = db.get(RoomPlayer, player_session.player_id)
        room = db.get(Room, room_id)
        if (
            player is None
            or room is None
            or player.approval_status not in {"approved", "pending"}
            or _as_utc(room.expires_at) <= now
            or room.status in {"closed", "expired"}
        ):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Room membership is no longer active")
        record.consumed_at = now
    return room, player


@app.websocket("/ws/rooms/{room_id}")
async def room_websocket(websocket: WebSocket, room_id: str, ticket: str) -> None:
    origin = websocket.headers.get("origin")
    if origin and origin.rstrip("/") not in settings.cors_origins:
        await websocket.close(code=1008, reason="Origin is not allowed")
        return
    try:
        with SessionLocal() as db:
            room, player = _consume_websocket_ticket(db, room_id, ticket)
            snapshot = _room_snapshot(db, room)
    except HTTPException as error:
        await websocket.close(
            code=4401 if error.status_code == status.HTTP_401_UNAUTHORIZED else 4403,
            reason="WebSocket access denied",
        )
        return

    await websocket.accept()
    await room_connections.connect(room_id, player.id, websocket)
    for participant in snapshot.players:
        if participant.id == player.id:
            participant.online = True
    try:
        await websocket.send_json({"type": "room_snapshot", "payload": snapshot.model_dump()})
        await _broadcast(
            room_id,
            "player_connection",
            {"player_id": player.id, "online": True},
        )
        while True:
            message = await websocket.receive_text()
            if len(message) > 16 or message != "ping":
                await websocket.close(code=1008, reason="Only heartbeat messages are supported")
                break
            await websocket.send_json({"type": "pong", "payload": {}})
    except WebSocketDisconnect:
        pass
    finally:
        await room_connections.disconnect(room_id, player.id, websocket)
        if websocket.client_state == WebSocketState.CONNECTED:
            await _broadcast(
                room_id,
                "player_connection",
                {"player_id": player.id, "online": room_connections.is_online(room_id, player.id)},
            )
