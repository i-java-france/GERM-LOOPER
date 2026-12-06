from functools import lru_cache
from typing import Literal

from pydantic import SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_env: Literal["development", "test", "production"] = "development"
    database_url: str = "sqlite:///./wort-duell.db"
    jwt_secret: SecretStr
    frontend_url: str = "http://localhost:8000"
    room_ttl_hours: int = 24
    session_ttl_hours: int = 12
    jwt_issuer: str = "wort-duell"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @field_validator("database_url")
    @classmethod
    def database_url_must_be_present(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("DATABASE_URL must not be empty")
        return value.strip()

    @field_validator("frontend_url")
    @classmethod
    def frontend_origins_must_be_present(cls, value: str) -> str:
        origins = [origin.strip().rstrip("/") for origin in value.split(",") if origin.strip()]
        if not origins or "*" in origins:
            raise ValueError("FRONTEND_URL must contain explicit comma-separated origins")
        return ",".join(origins)

    @model_validator(mode="after")
    def validate_secrets_and_expiry(self) -> "Settings":
        secret = self.jwt_secret.get_secret_value()
        if len(secret) < 32:
            raise ValueError("JWT_SECRET must contain at least 32 characters")
        if self.app_env == "production" and "replace-this" in secret:
            raise ValueError("Set a unique JWT_SECRET before production deployment")
        if self.room_ttl_hours < 1 or self.session_ttl_hours < 1:
            raise ValueError("Room and session TTL values must be positive")
        return self

    @property
    def cors_origins(self) -> list[str]:
        return [origin for origin in self.frontend_url.split(",") if origin]


@lru_cache
def get_settings() -> Settings:
    return Settings()
