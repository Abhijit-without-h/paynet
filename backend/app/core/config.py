import os
from dataclasses import dataclass

_DEFAULT_DATABASE_URL = "postgresql+psycopg://paynet:paynet@127.0.0.1:5432/paynet"


def _database_url() -> str:
    if "DATABASE_URL" not in os.environ:
        return _DEFAULT_DATABASE_URL
    url = os.environ["DATABASE_URL"]
    if url.strip() == "":
        raise SystemExit("DATABASE_URL is empty")
    return url


@dataclass(frozen=True)
class Settings:
    database_url: str
    seed: bool
    cors_origins: tuple[str, ...]
    cookie_name: str
    session_ttl_seconds: int


settings = Settings(
    database_url=_database_url(),
    seed=os.environ.get("PAYNET_SEED") == "1",
    cors_origins=("http://127.0.0.1:3000", "http://localhost:3000"),
    cookie_name="paynet_session",
    session_ttl_seconds=604800,
)
