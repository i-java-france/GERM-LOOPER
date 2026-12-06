import os
from urllib.parse import parse_qs, urlparse

os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = "sqlite://"
os.environ["JWT_SECRET"] = "test-only-signing-secret-with-enough-length"
os.environ["FRONTEND_URL"] = "http://localhost:8000"

import pytest
from fastapi.testclient import TestClient

from app.db import Base, engine
from app.main import app
from app.seed import seed_vocabulary
from app import models  # noqa: F401
from app.db import SessionLocal


@pytest.fixture
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_vocabulary(db)
    with TestClient(app) as test_client:
        yield test_client
    Base.metadata.drop_all(bind=engine)


def create_room_and_player(client: TestClient) -> tuple[dict, str, str]:
    created = client.post(
        "/api/rooms",
        json={
            "nickname": "Host",
            "language": "en",
            "level": "A1",
            "topic": "Alltag",
            "word_count": 8,
            "duration_minutes": 1,
        },
    )
    assert created.status_code == 201, created.text
    room_data = created.json()
    host_headers = {"Authorization": f"Bearer {room_data['access_token']}"}
    invite_token = parse_qs(urlparse(room_data["invitation_url"]).query)["join"][0]
    joined = client.post(
        f"/api/join/{invite_token}",
        json={"nickname": "Player", "language": "de"},
    )
    assert joined.status_code == 201, joined.text
    player_data = joined.json()
    player_headers = {"Authorization": f"Bearer {player_data['access_token']}"}
    approved = client.post(
        f"/api/rooms/{room_data['room_id']}/players/{player_data['player_id']}/approval",
        headers=host_headers,
        json={"decision": "approve"},
    )
    assert approved.status_code == 200, approved.text
    return room_data, host_headers, player_data | {"headers": player_headers}
