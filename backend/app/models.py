from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return str(uuid4())


class Room(Base):
    __tablename__ = "rooms"
    __table_args__ = (
        CheckConstraint("status IN ('waiting', 'active', 'closed', 'expired')", name="ck_rooms_status"),
        CheckConstraint("level IN ('A1', 'A2', 'B1', 'B2')", name="ck_rooms_level"),
        CheckConstraint("word_count IN (8, 10, 12, 14)", name="ck_rooms_word_count"),
        CheckConstraint("speaking_seconds IN (60, 120, 180, 300)", name="ck_rooms_speaking_seconds"),
        Index("ix_rooms_status_expires", "status", "expires_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    invitation_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="waiting")
    level: Mapped[str] = mapped_column(String(2), nullable=False)
    topic: Mapped[str] = mapped_column(String(32), nullable=False)
    word_count: Mapped[int] = mapped_column(Integer, nullable=False)
    speaking_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    players: Mapped[list["RoomPlayer"]] = relationship(back_populates="room", cascade="all, delete-orphan")
    rounds: Mapped[list["GameRound"]] = relationship(back_populates="room", cascade="all, delete-orphan")


class RoomPlayer(Base):
    __tablename__ = "room_players"
    __table_args__ = (
        CheckConstraint("role IN ('admin', 'player')", name="ck_room_players_role"),
        CheckConstraint("approval_status IN ('pending', 'approved', 'rejected', 'removed')", name="ck_room_players_approval"),
        CheckConstraint("language IN ('en', 'ar', 'de')", name="ck_room_players_language"),
        UniqueConstraint("room_id", "normalized_nickname", name="uq_room_players_nickname"),
        Index("ix_room_players_room_approval", "room_id", "approval_status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    room_id: Mapped[str] = mapped_column(ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False)
    nickname: Mapped[str] = mapped_column(String(40), nullable=False)
    normalized_nickname: Mapped[str] = mapped_column(String(80), nullable=False)
    display_name: Mapped[str | None] = mapped_column(String(80))
    language: Mapped[str] = mapped_column(String(2), nullable=False, default="en")
    role: Mapped[str] = mapped_column(String(16), nullable=False, default="player")
    approval_status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    room: Mapped[Room] = relationship(back_populates="players")
    sessions: Mapped[list["PlayerSession"]] = relationship(back_populates="player", cascade="all, delete-orphan")


class PlayerSession(Base):
    __tablename__ = "player_sessions"
    __table_args__ = (Index("ix_player_sessions_player_revoked", "player_id", "revoked_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    room_id: Mapped[str] = mapped_column(ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False)
    player_id: Mapped[str] = mapped_column(ForeignKey("room_players.id", ondelete="CASCADE"), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    player: Mapped[RoomPlayer] = relationship(back_populates="sessions")


class VocabularyWord(Base):
    __tablename__ = "vocabulary_words"
    __table_args__ = (
        CheckConstraint("level IN ('A1', 'A2', 'B1', 'B2')", name="ck_vocabulary_level"),
        Index("ix_vocabulary_level_topic", "level", "topic"),
    )

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    level: Mapped[str] = mapped_column(String(2), nullable=False)
    topic: Mapped[str] = mapped_column(String(32), nullable=False)
    german: Mapped[str] = mapped_column(String(160), nullable=False)
    english: Mapped[str] = mapped_column(String(160), nullable=False)
    example: Mapped[str] = mapped_column(String(320), nullable=False)


class GameRound(Base):
    __tablename__ = "game_rounds"
    __table_args__ = (
        CheckConstraint("status IN ('study', 'active', 'paused', 'completed', 'cancelled')", name="ck_game_rounds_status"),
        CheckConstraint("duration_seconds IN (60, 120, 180, 300)", name="ck_game_rounds_duration"),
        UniqueConstraint("room_id", "sequence", name="uq_game_rounds_room_sequence"),
        Index(
            "uq_game_rounds_one_open_per_room",
            "room_id",
            unique=True,
            postgresql_where=text("status IN ('study', 'active', 'paused')"),
            sqlite_where=text("status IN ('study', 'active', 'paused')"),
        ),
        Index("ix_game_rounds_room_status", "room_id", "status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    room_id: Mapped[str] = mapped_column(ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False)
    challenge_round_id: Mapped[str | None] = mapped_column(ForeignKey("game_rounds.id"))
    sequence: Mapped[int] = mapped_column(Integer, nullable=False)
    active_speaker_id: Mapped[str] = mapped_column(ForeignKey("room_players.id"), nullable=False)
    checker_player_id: Mapped[str] = mapped_column(ForeignKey("room_players.id"), nullable=False)
    topic: Mapped[str] = mapped_column(String(32), nullable=False)
    prompt: Mapped[str] = mapped_column(String(240), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="active")
    duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    preparation_deadline_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deadline_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    paused_remaining_seconds: Mapped[int | None] = mapped_column(Integer)
    paused_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    room: Mapped[Room] = relationship(back_populates="rounds")
    words: Mapped[list["RoundVocabulary"]] = relationship(back_populates="round", cascade="all, delete-orphan")


class RoundVocabulary(Base):
    __tablename__ = "round_vocabulary"
    __table_args__ = (
        UniqueConstraint("round_id", "word_id", name="uq_round_vocabulary_word"),
        UniqueConstraint("round_id", "position", name="uq_round_vocabulary_position"),
        Index("ix_round_vocabulary_round", "round_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    round_id: Mapped[str] = mapped_column(ForeignKey("game_rounds.id", ondelete="CASCADE"), nullable=False)
    word_id: Mapped[str] = mapped_column(ForeignKey("vocabulary_words.id"), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)

    round: Mapped[GameRound] = relationship(back_populates="words")
    word: Mapped[VocabularyWord] = relationship()
    evaluation: Mapped["WordEvaluation | None"] = relationship(
        back_populates="round_word",
        cascade="all, delete-orphan",
        uselist=False,
    )


class WordEvaluation(Base):
    __tablename__ = "word_evaluations"
    __table_args__ = (
        CheckConstraint("status IN ('correct', 'incorrect', 'not_used')", name="ck_word_evaluations_status"),
        UniqueConstraint("round_vocabulary_id", name="uq_word_evaluations_round_word"),
        Index("ix_word_evaluations_checker", "checker_player_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    round_vocabulary_id: Mapped[str] = mapped_column(ForeignKey("round_vocabulary.id", ondelete="CASCADE"), nullable=False)
    checker_player_id: Mapped[str] = mapped_column(ForeignKey("room_players.id"), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="not_used")
    comment: Mapped[str | None] = mapped_column(String(500))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    round_word: Mapped[RoundVocabulary] = relationship(back_populates="evaluation")


class GameScore(Base):
    __tablename__ = "game_scores"
    __table_args__ = (
        UniqueConstraint("round_id", "player_id", name="uq_game_scores_round_player"),
        Index("ix_game_scores_room_player", "room_id", "player_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    room_id: Mapped[str] = mapped_column(ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False)
    round_id: Mapped[str] = mapped_column(ForeignKey("game_rounds.id", ondelete="CASCADE"), nullable=False)
    player_id: Mapped[str] = mapped_column(ForeignKey("room_players.id"), nullable=False)
    correct_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    incorrect_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    not_used_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    finalized_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class GameEvent(Base):
    __tablename__ = "game_events"
    __table_args__ = (
        Index("ix_game_events_room_created", "room_id", "created_at"),
        Index("ix_game_events_actor", "actor_player_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    room_id: Mapped[str] = mapped_column(ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False)
    actor_player_id: Mapped[str | None] = mapped_column(ForeignKey("room_players.id", ondelete="SET NULL"))
    event_type: Mapped[str] = mapped_column(String(48), nullable=False)
    payload: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class WebSocketTicket(Base):
    __tablename__ = "websocket_tickets"
    __table_args__ = (Index("ix_websocket_tickets_expiry", "expires_at", "consumed_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    room_id: Mapped[str] = mapped_column(ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False)
    player_session_id: Mapped[str] = mapped_column(ForeignKey("player_sessions.id", ondelete="CASCADE"), nullable=False)
    ticket_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
