from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


Level = Literal["A1", "A2", "B1", "B2"]
Language = Literal["en", "ar", "de"]
EvaluationStatus = Literal["correct", "incorrect", "not_used"]
Topic = Literal[
    "Alltag",
    "Freundschaft",
    "Arbeit",
    "Liebe",
    "Reisen",
    "Familie",
    "Essen",
    "Freizeit",
    "Zufälliges Thema",
]


class RoomCreateRequest(BaseModel):
    nickname: str = Field(min_length=1, max_length=40)
    display_name: str | None = Field(default=None, max_length=80)
    language: Language = "en"
    level: Level
    topic: Topic
    word_count: Literal[8, 10, 12, 14]
    duration_minutes: Literal[1, 2, 3, 5]

    @field_validator("nickname")
    @classmethod
    def nickname_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Nickname must not be blank")
        return value

    @field_validator("display_name")
    @classmethod
    def normalize_display_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None


class JoinRequest(BaseModel):
    nickname: str = Field(min_length=1, max_length=40)
    display_name: str | None = Field(default=None, max_length=80)
    language: Language = "en"

    @field_validator("nickname")
    @classmethod
    def nickname_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Nickname must not be blank")
        return value

    @field_validator("display_name")
    @classmethod
    def normalize_display_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None


class LanguageUpdateRequest(BaseModel):
    language: Language


class RoomCreatedResponse(BaseModel):
    room_id: str
    player_id: str
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    invitation_url: str


class JoinResponse(BaseModel):
    room_id: str
    player_id: str
    approval_status: Literal["pending"]
    access_token: str
    token_type: Literal["bearer"] = "bearer"


class PlayerView(BaseModel):
    id: str
    nickname: str
    display_name: str | None
    language: Language
    role: Literal["admin", "player"]
    approval_status: Literal["pending", "approved", "rejected", "removed"]
    online: bool


class RoundView(BaseModel):
    id: str
    challenge_round_id: str
    sequence: int
    status: Literal["study", "active", "paused", "completed", "cancelled"]
    active_speaker_id: str
    checker_player_id: str
    topic: Topic
    prompt: str
    duration_seconds: int
    preparation_remaining_seconds: int
    remaining_seconds: int
    word_count: int
    evaluated_count: int


class ScoreView(BaseModel):
    player_id: str
    correct_count: int
    total_words: int
    turns_completed: int
    completion_percent: int


class StudyWordView(BaseModel):
    id: str
    position: int
    german: str
    english: str
    example: str


class RoomSnapshot(BaseModel):
    id: str
    status: Literal["waiting", "active", "closed", "expired"]
    level: Level
    topic: Topic
    word_count: int
    speaking_seconds: int
    players: list[PlayerView]
    active_round: RoundView | None
    scores: list[ScoreView]


class ApprovalRequest(BaseModel):
    decision: Literal["approve", "reject"]


class StartRoundRequest(BaseModel):
    speaker_player_id: str
    checker_player_id: str
    challenge_round_id: str | None = None


class CheckerTransferRequest(BaseModel):
    checker_player_id: str


class EvaluationUpdate(BaseModel):
    round_vocabulary_id: str
    status: EvaluationStatus
    comment: str | None = Field(default=None, max_length=500)


class EvaluationBatch(BaseModel):
    evaluations: list[EvaluationUpdate] = Field(min_length=1, max_length=14)

    @field_validator("evaluations")
    @classmethod
    def evaluation_ids_must_be_unique(cls, values: list[EvaluationUpdate]) -> list[EvaluationUpdate]:
        ids = [value.round_vocabulary_id for value in values]
        if len(ids) != len(set(ids)):
            raise ValueError("Each vocabulary item may appear only once per update")
        return values


class TimerActionRequest(BaseModel):
    action: Literal["pause", "resume"]


class CheckerWordView(BaseModel):
    id: str
    position: int
    german: str
    english: str
    example: str
    status: EvaluationStatus
    comment: str | None


class CheckerStateResponse(BaseModel):
    round_id: str
    status: Literal["active", "paused", "completed", "cancelled"]
    words: list[CheckerWordView]


class RoundResultsResponse(BaseModel):
    round_id: str
    sequence: int
    speaker_player_id: str
    speaker_nickname: str
    correct_count: int
    incorrect_count: int
    not_used_count: int
    completion_percent: int
    words: list[CheckerWordView]


class StudyListResponse(BaseModel):
    round_id: str
    topic: Topic
    prompt: str
    preparation_seconds: int
    words: list[StudyWordView]


class WebSocketTicketResponse(BaseModel):
    ticket: str
    expires_in_seconds: Literal[60] = 60


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
