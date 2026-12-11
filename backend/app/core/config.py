import os
from dataclasses import dataclass

_DEFAULT_DATABASE_URL = "postgresql+psycopg://paynet:paynet@127.0.0.1:5432/paynet"


def _database_url() -> str:
    if "DATABASE_URL" not in os.environ:
        return _DEFAULT_DATABASE_URL
    url = os.environ["DATABASE_URL"].strip()
    if url == "":
        raise SystemExit("DATABASE_URL is empty")
    # Managed providers hand out plain postgres:// URLs; SQLAlchemy needs the driver.
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


def _cors_origins() -> tuple[str, ...]:
    raw = os.environ.get("CORS_ORIGINS", "")
    extra = tuple(item.strip().rstrip("/") for item in raw.split(",") if item.strip())
    return ("http://127.0.0.1:3000", "http://localhost:3000", *extra)


def _cors_origin_regex() -> str | None:
    value = os.environ.get("CORS_ORIGIN_REGEX", "").strip()
    return value or None


@dataclass(frozen=True)
class Settings:
    database_url: str
    seed: bool
    cors_origins: tuple[str, ...]
    cors_origin_regex: str | None
    cookie_name: str
    session_ttl_seconds: int


settings = Settings(
    database_url=_database_url(),
    seed=os.environ.get("PAYNET_SEED") == "1",
    cors_origins=_cors_origins(),
    cors_origin_regex=_cors_origin_regex(),
    cookie_name="paynet_session",
    session_ttl_seconds=604800,
)
