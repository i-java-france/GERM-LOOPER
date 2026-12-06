from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from uuid import uuid4

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import InvalidTokenError
from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import get_db
from .models import PlayerSession, Room, RoomPlayer, WebSocketTicket
from .settings import get_settings


bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedPlayer:
    player: RoomPlayer
    room: Room
    player_session: PlayerSession


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def issue_player_session(db: Session, player: RoomPlayer, room: Room) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    session_id = str(uuid4())
    expires_at = now + timedelta(hours=settings.session_ttl_hours)
    db.add(
        PlayerSession(
            id=session_id,
            player_id=player.id,
            room_id=room.id,
            expires_at=expires_at,
        )
    )
    return jwt.encode(
        {
            "sub": player.id,
            "room_id": room.id,
            "jti": session_id,
            "iat": now,
            "exp": expires_at,
            "iss": settings.jwt_issuer,
        },
        settings.jwt_secret.get_secret_value(),
        algorithm="HS256",
    )


def get_authenticated_player(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> AuthenticatedPlayer:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="A bearer token is required")

    settings = get_settings()
    try:
        claims = jwt.decode(
            credentials.credentials,
            settings.jwt_secret.get_secret_value(),
            algorithms=["HS256"],
            issuer=settings.jwt_issuer,
        )
        player_id = claims["sub"]
        room_id = claims["room_id"]
        session_id = claims["jti"]
    except (InvalidTokenError, KeyError, TypeError) as error:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired session") from error

    player_session = db.get(PlayerSession, session_id)
    if (
        player_session is None
        or player_session.player_id != player_id
        or player_session.room_id != room_id
        or player_session.revoked_at is not None
        or _as_utc(player_session.expires_at) <= datetime.now(timezone.utc)
    ):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session has been revoked or expired")

    player = db.get(RoomPlayer, player_id)
    room = db.get(Room, room_id)
    if (
        player is None
        or room is None
        or player.room_id != room.id
        or player.approval_status not in {"approved", "pending"}
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Room membership is no longer active")
    if _as_utc(room.expires_at) <= datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="This room has expired")

    return AuthenticatedPlayer(player=player, room=room, player_session=player_session)


def require_room_member(
    actor: AuthenticatedPlayer,
    room_id: str,
    *,
    require_approved: bool = True,
) -> None:
    if actor.room.id != room_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This session belongs to another room")
    if require_approved and actor.player.approval_status != "approved":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Host approval is required")
    if actor.room.status in {"closed", "expired"}:
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="This room is no longer active")


def require_host(actor: AuthenticatedPlayer, room_id: str) -> None:
    require_room_member(actor, room_id)
    if actor.player.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Host permission is required")


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_websocket_ticket(db: Session, actor: AuthenticatedPlayer) -> str:
    ticket = secrets.token_urlsafe(32)
    db.add(
        WebSocketTicket(
            room_id=actor.room.id,
            player_session_id=actor.player_session.id,
            ticket_hash=hash_token(ticket),
            expires_at=datetime.now(timezone.utc) + timedelta(seconds=60),
        )
    )
    return ticket
