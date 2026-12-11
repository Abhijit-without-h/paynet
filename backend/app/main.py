import importlib
import logging
import re
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from app.core.config import settings
from app.core.errors import APIError, error_body
from app.core.limit import limiter
from app.db.session import check_db

log = logging.getLogger("paynet")
_SNAKE = re.compile(r"^[a-z][a-z0-9_]*$")
_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
_MAX_BODY = 16_384


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    if settings.seed:
        try:
            import app.identity.seed as seed
        except ModuleNotFoundError:
            pass
        else:
            seed.run()
    yield


app = FastAPI(title="PayNet", lifespan=_lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.cors_origins),
    allow_origin_regex=settings.cors_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _safe_request_id(incoming: str | None) -> str:
    if incoming and _REQUEST_ID.fullmatch(incoming):
        return incoming
    return str(uuid.uuid4())


def _shield(response: JSONResponse | object, request_id: str):
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Cache-Control"] = "no-store"
    return response


@app.middleware("http")
async def request_context(request: Request, call_next):
    request_id = _safe_request_id(request.headers.get("x-request-id"))
    request.state.request_id = request_id
    length = request.headers.get("content-length")
    # A huge digit string is refused before int() parses it.
    if length is not None and (len(length) > 8 or (length.isdigit() and int(length) > _MAX_BODY)):
        response = JSONResponse(
            status_code=413,
            content=error_body("body_too_large", "Request is too large.", request_id),
        )
        return _shield(response, request_id)
    wait = limiter.retry_after(request)
    if wait is not None:
        response = JSONResponse(
            status_code=429,
            content=error_body("rate_limited", "Too many requests. Wait and try again.", request_id),
        )
        response.headers["Retry-After"] = str(max(1, int(wait + 0.999)))
        log.info("%s %s %s 429", request_id, request.method, request.url.path)
        return _shield(response, request_id)
    response = await call_next(request)
    log.info("%s %s %s %s", request_id, request.method, request.url.path, response.status_code)
    return _shield(response, request_id)


def _request_id(request: Request) -> str:
    return getattr(request.state, "request_id", "")


@app.exception_handler(APIError)
async def api_error_handler(request: Request, exc: APIError):
    return JSONResponse(
        status_code=exc.status_code,
        content=error_body(exc.code, exc.message, _request_id(request), exc.details),
    )


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content=error_body(
            "validation_error",
            "invalid request",
            _request_id(request),
            {"errors": jsonable_encoder(exc.errors())},
        ),
    )


def _http_parts(detail: object) -> tuple[str, str]:
    if isinstance(detail, str) and _SNAKE.fullmatch(detail):
        return detail, detail
    if isinstance(detail, str) and detail and len(detail) <= 160:
        return "http_error", detail
    return "http_error", "http error"


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    code, message = _http_parts(exc.detail)
    return JSONResponse(
        status_code=exc.status_code,
        content=error_body(code, message, _request_id(request)),
    )


@app.exception_handler(Exception)
async def unhandled_handler(request: Request, _exc: Exception):
    return JSONResponse(
        status_code=500,
        content=error_body("internal_error", "internal error", _request_id(request)),
    )


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/ready")
def ready(request: Request):
    if check_db():
        return {"status": "ready"}
    return JSONResponse(
        status_code=503,
        content=error_body("not_ready", "database unavailable", _request_id(request)),
    )


def _mount(dotted: str) -> bool:
    try:
        module = importlib.import_module(dotted)
    except ModuleNotFoundError as exc:
        missing = exc.name or ""
        if missing == dotted or dotted.startswith(missing + "."):
            return False
        raise
    app.include_router(module.router)
    return True


# ponytail: identity and desk both serve sign-in and accounts, so only one mounts.
# Desk keeps deposits, friends, and two tab sign-ins until the payment router exists.
if _mount("app.payments.router"):
    _mount("app.identity.router")
else:
    _mount("app.desk")
_mount("app.admin.router")
