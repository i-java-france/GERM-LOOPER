# Multiplayer architecture

## Trust boundaries

- The static frontend talks to FastAPI over HTTPS and WebSockets. The API URL is public configuration; database credentials and signing secrets are backend-only.
- A room invitation is a random bearer capability used only to request entry. Joining creates a pending participant and a short-lived participant session; it does not grant host or checker authority.
- A participant session is a signed, short-lived JWT with a revocable database session ID. Every protected request rechecks the room membership and current approval state in PostgreSQL.
- Host authority is stored on the room membership. Checker authority is the `checker_player_id` assigned to the active round and is checked afresh for every checker operation. A host may also check while not speaking; the active speaker is denied the private checker endpoint even when they are the host.
- Ordinary room snapshots and WebSocket events never include generated vocabulary or evaluations. The checker/host vocabulary endpoint returns them only after a current role check. Results are available only after the host finishes the round.
- WebSocket tickets are one-use, short-lived credentials. WebSockets carry notifications only; state-changing commands use authenticated REST endpoints.

## Relational model

`rooms` owns setup and expiry. `room_players` owns membership, approval, role, and per-player language. `player_sessions` owns revocable sessions. `vocabulary_words` is the canonical seeded catalog. `game_rounds` owns each speaking turn, the shared challenge root, checker assignment, phase, and authoritative timer deadline. Each turn has its own `round_vocabulary` rows, copied from the challenge root when the next speaker reuses that challenge. `word_evaluations` stores per-turn checker decisions, keeping each player's progress independent. `game_scores` stores finalized per-player totals. `game_events` is an append-only audit trail for room actions and checker transfers. `websocket_tickets` supports browser WebSocket authentication without putting a reusable player JWT in the URL.

The database migration is [backend/migrations/001_initial_schema.sql](./backend/migrations/001_initial_schema.sql). Vocabulary seed data is shared from [backend/data/vocabulary.json](./backend/data/vocabulary.json), exported from the existing static catalog.

## REST contract

| Method and path | Authority | Purpose |
| --- | --- | --- |
| `POST /api/rooms` | Public, rate-limited | Create a room and host session |
| `POST /api/join/{invite_token}` | Invitation, rate-limited | Request pending membership |
| `GET /api/rooms/{room_id}` | Room member | Get a secret-free lobby/game snapshot |
| `PUT /api/rooms/{room_id}/language` | Room member | Store the participant's interface language |
| `POST /api/rooms/{room_id}/players/{player_id}/approval` | Host | Approve or reject a pending player |
| `DELETE /api/rooms/{room_id}/players/{player_id}` | Host | Remove a player and revoke sessions |
| `POST /api/rooms/{room_id}/rounds` | Host | Create a study turn and generate or reuse its shared words |
| `GET /api/rooms/{room_id}/rounds/{round_id}/study-list` | Approved room member, during study | Read the shared list before the speaker turn |
| `POST /api/rooms/{room_id}/rounds/{round_id}/start` | Host | Hide the shared study list and start the timer |
| `POST /api/rooms/{room_id}/rounds/{round_id}/checker` | Host | Transfer checker authority |
| `GET /api/rooms/{room_id}/rounds/{round_id}/checker-state` | Current checker or host | Fetch secret vocabulary and evaluations |
| `PUT /api/rooms/{room_id}/rounds/{round_id}/evaluations` | Current checker | Submit CORRECT, INCORRECT, or NOT_USED decisions |
| `POST /api/rooms/{room_id}/rounds/{round_id}/timer` | Host | Pause or resume the authoritative timer |
| `POST /api/rooms/{room_id}/rounds/{round_id}/finish` | Host | Finalize evaluations and score |
| `GET /api/rooms/{room_id}/rounds/{round_id}/results` | Room member, after finish | Read finalized results |
| `POST /api/rooms/{room_id}/ws-ticket` | Room member | Mint a one-use WebSocket ticket |
| `POST /api/rooms/{room_id}/close` | Host | Close the room and revoke all sessions |
| `WS /ws/rooms/{room_id}?ticket=...` | One-use ticket | Receive room notifications |

## Incremental delivery

1. Phases 2–6: architecture, FastAPI models/endpoints, room lifecycle, permissions, evaluations, server-owned timer, and WebSocket notifications.
2. Phases 7–8: English, German, and Arabic online interfaces plus a separate online room flow; the local game remains available.
3. Phase 9: focused integration and authorization tests, including proof that speaker responses contain no secret vocabulary.
4. Phase 10: deployment and operations instructions in [DEPLOYMENT.md](./DEPLOYMENT.md).

The WebSocket connection registry and rate limiter use in-process memory and therefore assume one backend instance for this MVP. For multiple backend instances, move both pub/sub and rate-limit storage to shared infrastructure (for example Redis) before scaling horizontally.
