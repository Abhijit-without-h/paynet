class APIError(Exception):
    def __init__(self, status_code: int, code: str, message: str, details: dict | None = None):
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details or {}
        super().__init__(message)


def error_body(code, message, request_id, details=None) -> dict:
    return {
        "code": code,
        "message": message,
        "request_id": request_id,
        "details": details or {},
    }
