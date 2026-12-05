import hashlib
import logging
import os
import secrets
from datetime import timedelta

from email_validator import EmailNotValidError, validate_email
from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required, login_user, logout_user

from backend.email_service import send_password_reset_email
from backend.extensions import limiter
from backend.models import PasswordResetToken, User, db, utcnow
from backend.utils import api_error

logger = logging.getLogger(__name__)

auth = Blueprint("auth", __name__)

MIN_PASSWORD = 8
MAX_PASSWORD = 128
RESET_MINUTES = 30
GENERIC_RESET_MESSAGE = "If an account exists for that email, a reset link has been sent."


def user_to_dict(user):
    return {
        "id": user.id,
        "email": user.email,
        "display_name": user.display_name,
        "theme": user.theme,
    }


def hash_token(raw_token):
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def clean_display_name(value):
    name = str(value).strip()
    return name or None


def password_problem(password):
    if len(password) < MIN_PASSWORD:
        return f"Password must be at least {MIN_PASSWORD} characters"
    if len(password) > MAX_PASSWORD:
        return f"Password must be at most {MAX_PASSWORD} characters"
    return None


# ---------- Register / login / logout / me ----------

@auth.route("/api/auth/register", methods=["POST"])
@limiter.limit("10 per minute")
def register():
    data = request.get_json(silent=True) or {}
    raw_email = str(data.get("email", "")).strip()
    password = str(data.get("password", ""))
    display_name = clean_display_name(data.get("display_name", ""))

    try:
        email = validate_email(raw_email, check_deliverability=False).normalized.lower()
    except EmailNotValidError:
        return api_error("Please enter a valid email address", 400, "VALIDATION")

    problem = password_problem(password)
    if problem:
        return api_error(problem, 400, "VALIDATION")
    if display_name and len(display_name) > 80:
        return api_error("Display name must be at most 80 characters", 400, "VALIDATION")
    if User.query.filter_by(email=email).first():
        return api_error("An account with this email already exists", 400, "VALIDATION")

    user = User(email=email, display_name=display_name)
    user.set_password(password)
    db.session.add(user)
    db.session.commit()

    login_user(user)
    return jsonify({"success": True, "user": user_to_dict(user)}), 201


@auth.route("/api/auth/login", methods=["POST"])
@limiter.limit("10 per minute")
def login():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))

    user = User.query.filter_by(email=email).first() if email else None
    if user is None or not user.check_password(password):
        # Same message whether the email exists or not (D4)
        return api_error("Invalid email or password", 401, "UNAUTHORIZED")

    login_user(user)
    return jsonify({"success": True, "user": user_to_dict(user)})


@auth.route("/api/auth/logout", methods=["POST"])
@login_required
def logout():
    logout_user()
    return jsonify({"success": True})


@auth.route("/api/auth/me", methods=["GET"])
@login_required
def me():
    return jsonify({"success": True, "user": user_to_dict(current_user)})


# ---------- Account ----------

@auth.route("/api/account", methods=["PATCH"])
@login_required
def update_account():
    data = request.get_json(silent=True) or {}

    if "display_name" in data:
        name = clean_display_name(data["display_name"] if data["display_name"] is not None else "")
        if name and len(name) > 80:
            return api_error("Display name must be at most 80 characters", 400, "VALIDATION")
        current_user.display_name = name

    if "theme" in data:
        if data["theme"] not in ("light", "dark"):
            return api_error("theme must be light or dark", 400, "VALIDATION")
        current_user.theme = data["theme"]

    db.session.commit()
    return jsonify({"success": True, "user": user_to_dict(current_user)})


@auth.route("/api/account/change-password", methods=["POST"])
@login_required
@limiter.limit("10 per minute")
def change_password():
    data = request.get_json(silent=True) or {}
    current_password = str(data.get("current_password", ""))
    new_password = str(data.get("new_password", ""))

    if not current_user.check_password(current_password):
        return api_error("Current password is incorrect", 400, "VALIDATION")
    problem = password_problem(new_password)
    if problem:
        return api_error(problem, 400, "VALIDATION")

    current_user.set_password(new_password)
    db.session.commit()
    return jsonify({"success": True, "message": "Password changed"})


# ---------- Password reset ----------

@auth.route("/api/auth/forgot-password", methods=["POST"])
@limiter.limit("5 per minute")
def forgot_password():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()

    user = User.query.filter_by(email=email).first() if email else None
    if user:
        now = utcnow()
        # A new request invalidates older unused tokens (D5)
        PasswordResetToken.query.filter_by(user_id=user.id, used_at=None).update(
            {"used_at": now}
        )
        raw_token = secrets.token_urlsafe(32)
        db.session.add(PasswordResetToken(
            user_id=user.id,
            token_hash=hash_token(raw_token),
            expires_at=now + timedelta(minutes=RESET_MINUTES),
        ))
        db.session.commit()

        base_url = os.getenv("APP_BASE_URL", "http://127.0.0.1:5000").rstrip("/")
        try:
            send_password_reset_email(user.email, f"{base_url}/reset-password/{raw_token}")
        except Exception:
            # Never tell the caller, or the response would reveal the email exists
            logger.exception("Could not send password reset email")

    return jsonify({"success": True, "message": GENERIC_RESET_MESSAGE})


@auth.route("/api/auth/reset-password", methods=["POST"])
@limiter.limit("10 per minute")
def reset_password():
    data = request.get_json(silent=True) or {}
    token = str(data.get("token", ""))
    new_password = str(data.get("new_password", ""))

    problem = password_problem(new_password)
    if problem:
        return api_error(problem, 400, "VALIDATION")

    now = utcnow()
    record = PasswordResetToken.query.filter_by(token_hash=hash_token(token)).first()
    if record is None or record.used_at is not None or record.expires_at < now:
        return api_error("This reset link is invalid or has expired", 400, "VALIDATION")

    user = db.session.get(User, record.user_id)
    user.set_password(new_password)
    # Marks this token and any other unused ones as used
    PasswordResetToken.query.filter_by(user_id=user.id, used_at=None).update({"used_at": now})
    db.session.commit()

    # The user logs in again with the new password (D5)
    return jsonify({"success": True, "message": "Password updated. Please log in."})