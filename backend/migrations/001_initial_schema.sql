CREATE TABLE IF NOT EXISTS rooms (
    id VARCHAR(36) PRIMARY KEY,
    invitation_hash VARCHAR(64) NOT NULL UNIQUE,
    status VARCHAR(16) NOT NULL DEFAULT 'waiting'
        CHECK (status IN ('waiting', 'active', 'closed', 'expired')),
    level VARCHAR(2) NOT NULL CHECK (level IN ('A1', 'A2', 'B1', 'B2')),
    topic VARCHAR(32) NOT NULL
        CHECK (topic IN ('Alltag', 'Freundschaft', 'Arbeit', 'Liebe', 'Reisen', 'Familie', 'Essen', 'Freizeit', 'Zufälliges Thema')),
    word_count INTEGER NOT NULL CHECK (word_count IN (8, 10, 12, 14)),
    speaking_seconds INTEGER NOT NULL CHECK (speaking_seconds IN (60, 120, 180, 300)),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_rooms_status_expires ON rooms (status, expires_at);

CREATE TABLE IF NOT EXISTS room_players (
    id VARCHAR(36) PRIMARY KEY,
    room_id VARCHAR(36) NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    nickname VARCHAR(40) NOT NULL,
    normalized_nickname VARCHAR(80) NOT NULL,
    display_name VARCHAR(80),
    language VARCHAR(2) NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'ar', 'de')),
    role VARCHAR(16) NOT NULL DEFAULT 'player' CHECK (role IN ('admin', 'player')),
    approval_status VARCHAR(16) NOT NULL DEFAULT 'pending'
        CHECK (approval_status IN ('pending', 'approved', 'rejected', 'removed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_room_players_nickname UNIQUE (room_id, normalized_nickname)
);
CREATE INDEX IF NOT EXISTS ix_room_players_room_approval ON room_players (room_id, approval_status);

CREATE TABLE IF NOT EXISTS player_sessions (
    id VARCHAR(36) PRIMARY KEY,
    room_id VARCHAR(36) NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    player_id VARCHAR(36) NOT NULL REFERENCES room_players(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_player_sessions_player_revoked ON player_sessions (player_id, revoked_at);

CREATE TABLE IF NOT EXISTS vocabulary_words (
    id VARCHAR(100) PRIMARY KEY,
    level VARCHAR(2) NOT NULL CHECK (level IN ('A1', 'A2', 'B1', 'B2')),
    topic VARCHAR(32) NOT NULL,
    german VARCHAR(160) NOT NULL,
    english VARCHAR(160) NOT NULL,
    example VARCHAR(320) NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_vocabulary_level_topic ON vocabulary_words (level, topic);

CREATE TABLE IF NOT EXISTS game_rounds (
    id VARCHAR(36) PRIMARY KEY,
    room_id VARCHAR(36) NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    challenge_round_id VARCHAR(36) REFERENCES game_rounds(id),
    sequence INTEGER NOT NULL,
    active_speaker_id VARCHAR(36) NOT NULL REFERENCES room_players(id),
    checker_player_id VARCHAR(36) NOT NULL REFERENCES room_players(id),
    topic VARCHAR(32) NOT NULL,
    prompt VARCHAR(240) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'study'
        CHECK (status IN ('study', 'active', 'paused', 'completed', 'cancelled')),
    duration_seconds INTEGER NOT NULL CHECK (duration_seconds IN (60, 120, 180, 300)),
    started_at TIMESTAMPTZ,
    preparation_deadline_at TIMESTAMPTZ,
    deadline_at TIMESTAMPTZ,
    paused_remaining_seconds INTEGER,
    paused_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_game_rounds_room_sequence UNIQUE (room_id, sequence)
);
CREATE INDEX IF NOT EXISTS ix_game_rounds_room_status ON game_rounds (room_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS uq_game_rounds_one_open_per_room
    ON game_rounds (room_id)
    WHERE status IN ('study', 'active', 'paused');

CREATE TABLE IF NOT EXISTS round_vocabulary (
    id VARCHAR(36) PRIMARY KEY,
    round_id VARCHAR(36) NOT NULL REFERENCES game_rounds(id) ON DELETE CASCADE,
    word_id VARCHAR(100) NOT NULL REFERENCES vocabulary_words(id),
    position INTEGER NOT NULL,
    CONSTRAINT uq_round_vocabulary_word UNIQUE (round_id, word_id),
    CONSTRAINT uq_round_vocabulary_position UNIQUE (round_id, position)
);
CREATE INDEX IF NOT EXISTS ix_round_vocabulary_round ON round_vocabulary (round_id);

CREATE TABLE IF NOT EXISTS word_evaluations (
    id VARCHAR(36) PRIMARY KEY,
    round_vocabulary_id VARCHAR(36) NOT NULL REFERENCES round_vocabulary(id) ON DELETE CASCADE,
    checker_player_id VARCHAR(36) NOT NULL REFERENCES room_players(id),
    status VARCHAR(16) NOT NULL DEFAULT 'not_used'
        CHECK (status IN ('correct', 'incorrect', 'not_used')),
    comment VARCHAR(500),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_word_evaluations_round_word UNIQUE (round_vocabulary_id)
);
CREATE INDEX IF NOT EXISTS ix_word_evaluations_checker ON word_evaluations (checker_player_id);

CREATE TABLE IF NOT EXISTS game_scores (
    id VARCHAR(36) PRIMARY KEY,
    room_id VARCHAR(36) NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    round_id VARCHAR(36) NOT NULL REFERENCES game_rounds(id) ON DELETE CASCADE,
    player_id VARCHAR(36) NOT NULL REFERENCES room_players(id),
    correct_count INTEGER NOT NULL DEFAULT 0,
    incorrect_count INTEGER NOT NULL DEFAULT 0,
    not_used_count INTEGER NOT NULL DEFAULT 0,
    finalized_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_game_scores_round_player UNIQUE (round_id, player_id)
);
CREATE INDEX IF NOT EXISTS ix_game_scores_room_player ON game_scores (room_id, player_id);

CREATE TABLE IF NOT EXISTS game_events (
    id SERIAL PRIMARY KEY,
    room_id VARCHAR(36) NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    actor_player_id VARCHAR(36) REFERENCES room_players(id) ON DELETE SET NULL,
    event_type VARCHAR(48) NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_game_events_room_created ON game_events (room_id, created_at);
CREATE INDEX IF NOT EXISTS ix_game_events_actor ON game_events (actor_player_id);

CREATE TABLE IF NOT EXISTS websocket_tickets (
    id VARCHAR(36) PRIMARY KEY,
    room_id VARCHAR(36) NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    player_session_id VARCHAR(36) NOT NULL REFERENCES player_sessions(id) ON DELETE CASCADE,
    ticket_hash VARCHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_websocket_tickets_expiry ON websocket_tickets (expires_at, consumed_at);
