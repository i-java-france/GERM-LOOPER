from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from .conftest import create_room_and_player
from app.db import SessionLocal
from app.models import GameRound


def test_speaker_cannot_fetch_checker_words_after_speaking_starts(client: TestClient) -> None:
    room, host_headers, player = create_room_and_player(client)
    room_id = room["room_id"]
    player_headers = player["headers"]

    created_round = client.post(
        f"/api/rooms/{room_id}/rounds",
        headers=host_headers,
        json={
            "speaker_player_id": player["player_id"],
            "checker_player_id": room["player_id"],
        },
    )
    assert created_round.status_code == 201, created_round.text
    round_id = created_round.json()["id"]

    study = client.get(
        f"/api/rooms/{room_id}/rounds/{round_id}/study-list",
        headers=player_headers,
    )
    assert study.status_code == 200
    assert len(study.json()["words"]) == 8
    assert len({word["german"] for word in study.json()["words"]}) == 8

    snapshot = client.get(f"/api/rooms/{room_id}", headers=player_headers)
    assert snapshot.status_code == 200
    active_round = snapshot.json()["active_round"]
    assert active_round is None or "words" not in active_round
    assert "vocabulary" not in snapshot.json()

    started = client.post(
        f"/api/rooms/{room_id}/rounds/{round_id}/start",
        headers=host_headers,
    )
    assert started.status_code == 200, started.text

    hidden_study = client.get(
        f"/api/rooms/{room_id}/rounds/{round_id}/study-list",
        headers=player_headers,
    )
    assert hidden_study.status_code == 409
    denied_checker_state = client.get(
        f"/api/rooms/{room_id}/rounds/{round_id}/checker-state",
        headers=player_headers,
    )
    assert denied_checker_state.status_code == 403

    checker_state = client.get(
        f"/api/rooms/{room_id}/rounds/{round_id}/checker-state",
        headers=host_headers,
    )
    assert checker_state.status_code == 200
    assert len(checker_state.json()["words"]) == 8


def test_checker_evaluations_score_and_turn_alternation(client: TestClient) -> None:
    room, host_headers, player = create_room_and_player(client)
    room_id = room["room_id"]
    player_headers = player["headers"]

    round_response = client.post(
        f"/api/rooms/{room_id}/rounds",
        headers=host_headers,
        json={
            "speaker_player_id": player["player_id"],
            "checker_player_id": room["player_id"],
        },
    )
    round_id = round_response.json()["id"]
    study = client.get(
        f"/api/rooms/{room_id}/rounds/{round_id}/study-list",
        headers=player_headers,
    ).json()
    started = client.post(
        f"/api/rooms/{room_id}/rounds/{round_id}/start",
        headers=host_headers,
    )
    assert started.status_code == 200

    evaluation_payload = {
        "evaluations": [
            {"round_vocabulary_id": study["words"][0]["id"], "status": "correct"},
            {"round_vocabulary_id": study["words"][1]["id"], "status": "incorrect"},
        ]
    }
    forbidden_update = client.put(
        f"/api/rooms/{room_id}/rounds/{round_id}/evaluations",
        headers=player_headers,
        json=evaluation_payload,
    )
    assert forbidden_update.status_code == 403

    evaluation = client.put(
        f"/api/rooms/{room_id}/rounds/{round_id}/evaluations",
        headers=host_headers,
        json=evaluation_payload,
    )
    assert evaluation.status_code == 200, evaluation.text
    results = client.post(
        f"/api/rooms/{room_id}/rounds/{round_id}/finish",
        headers=host_headers,
    )
    assert results.status_code == 200, results.text
    assert results.json()["correct_count"] == 1
    assert results.json()["incorrect_count"] == 1
    assert results.json()["not_used_count"] == 6
    assert len(results.json()["words"]) == 8

    same_speaker = client.post(
        f"/api/rooms/{room_id}/rounds",
        headers=host_headers,
        json={
            "speaker_player_id": player["player_id"],
            "checker_player_id": room["player_id"],
        },
    )
    assert same_speaker.status_code == 409
    alternating_speaker = client.post(
        f"/api/rooms/{room_id}/rounds",
        headers=host_headers,
        json={
            "speaker_player_id": room["player_id"],
            "checker_player_id": player["player_id"],
            "challenge_round_id": round_id,
        },
    )
    assert alternating_speaker.status_code == 201, alternating_speaker.text
    next_round_id = alternating_speaker.json()["id"]
    next_study = client.get(
        f"/api/rooms/{room_id}/rounds/{next_round_id}/study-list",
        headers=player_headers,
    )
    assert next_study.status_code == 200
    assert [word["german"] for word in next_study.json()["words"]] == [
        word["german"] for word in study["words"]
    ]
    assert client.post(
        f"/api/rooms/{room_id}/rounds/{next_round_id}/start",
        headers=host_headers,
    ).status_code == 200
    host_as_speaker = client.get(
        f"/api/rooms/{room_id}/rounds/{next_round_id}/checker-state",
        headers=host_headers,
    )
    assert host_as_speaker.status_code == 403
    next_checker = client.get(
        f"/api/rooms/{room_id}/rounds/{next_round_id}/checker-state",
        headers=player_headers,
    )
    assert next_checker.status_code == 200


def test_websocket_ticket_is_one_use_and_snapshot_has_no_words(client: TestClient) -> None:
    room, host_headers, _ = create_room_and_player(client)
    room_id = room["room_id"]
    ticket_response = client.post(f"/api/rooms/{room_id}/ws-ticket", headers=host_headers)
    assert ticket_response.status_code == 200
    ticket = ticket_response.json()["ticket"]

    with client.websocket_connect(f"/ws/rooms/{room_id}?ticket={ticket}") as websocket:
        snapshot = websocket.receive_json()
        assert snapshot["type"] == "room_snapshot"
        active_round = snapshot["payload"].get("active_round")
        assert active_round is None or "words" not in active_round
        assert next(
            participant for participant in snapshot["payload"]["players"]
            if participant["id"] == room["player_id"]
        )["online"]

    with pytest.raises(WebSocketDisconnect) as error:
        with client.websocket_connect(f"/ws/rooms/{room_id}?ticket={ticket}"):
            pass
    assert error.value.code == 4401


def test_expired_turn_cannot_accept_late_evaluations(client: TestClient) -> None:
    room, host_headers, player = create_room_and_player(client)
    room_id = room["room_id"]
    round_response = client.post(
        f"/api/rooms/{room_id}/rounds",
        headers=host_headers,
        json={
            "speaker_player_id": player["player_id"],
            "checker_player_id": room["player_id"],
        },
    )
    round_id = round_response.json()["id"]
    study = client.get(
        f"/api/rooms/{room_id}/rounds/{round_id}/study-list",
        headers=player["headers"],
    ).json()
    assert client.post(
        f"/api/rooms/{room_id}/rounds/{round_id}/start",
        headers=host_headers,
    ).status_code == 200

    with SessionLocal() as db:
        round_ = db.get(GameRound, round_id)
        round_.deadline_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        db.commit()

    too_late = client.put(
        f"/api/rooms/{room_id}/rounds/{round_id}/evaluations",
        headers=host_headers,
        json={
            "evaluations": [
                {"round_vocabulary_id": study["words"][0]["id"], "status": "correct"}
            ]
        },
    )
    assert too_late.status_code == 409
    results = client.get(
        f"/api/rooms/{room_id}/rounds/{round_id}/results",
        headers=player["headers"],
    )
    assert results.status_code == 200
    assert results.json()["correct_count"] == 0
    assert results.json()["not_used_count"] == 8
