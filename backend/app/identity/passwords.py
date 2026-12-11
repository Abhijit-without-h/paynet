import hashlib
import hmac
import os

_N = 2**14
_R = 8
_P = 1
_DKLEN = 32


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P, dklen=_DKLEN)
    return f"scrypt${_N}${_R}${_P}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        kind, n_s, r_s, p_s, salt_hex, digest_hex = stored.split("$")
        n_i, r_i, p_i = int(n_s), int(r_s), int(p_s)
        expected = bytes.fromhex(digest_hex)
        if kind != "scrypt" or (n_i, r_i, p_i, len(expected)) != (_N, _R, _P, _DKLEN):
            return False
        digest = hashlib.scrypt(
            password.encode(), salt=bytes.fromhex(salt_hex), n=n_i, r=r_i, p=p_i, dklen=_DKLEN
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(digest, expected)


DUMMY_HASH = hash_password("paynet-invalid-login")
