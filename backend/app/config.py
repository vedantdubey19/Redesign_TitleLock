from typing import Literal
from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

    database_url: SecretStr = Field(min_length=1)
    db_pool_size: int = Field(default=5, ge=1, le=100)
    auth_origin: str = "http://localhost:3000"
    otp_provider: Literal["disabled", "mock", "verify_now"] = "disabled"
    otp_secret: SecretStr | None = Field(default=None, min_length=32)

    verify_now_auth_token: SecretStr | None = Field(default=None, min_length=1)
