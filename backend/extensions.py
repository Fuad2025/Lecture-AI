from flask import request
from flask_login import current_user
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from flask_wtf.csrf import CSRFProtect

csrf = CSRFProtect()


def user_or_ip():
    # Per-user limit for logged-in requests, per-IP otherwise
    if current_user.is_authenticated:
        return f"user:{current_user.id}"
    return get_remote_address()


limiter = Limiter(key_func=user_or_ip, storage_uri="memory://")