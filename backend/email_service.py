import logging
import os

logger = logging.getLogger(__name__)


def send_email(to, subject, body):
    backend = os.getenv("EMAIL_BACKEND", "console")

    if backend == "console":
        # Development only: print the email so you can copy the reset link
        if os.getenv("APP_ENV") == "production":
            logger.warning("EMAIL_BACKEND=console in production, email not sent")
            return
        print(f"\n--- EMAIL to {to} ---\nSubject: {subject}\n\n{body}\n--- END EMAIL ---\n", flush=True)
        return

    # "brevo" will be added here later
    raise RuntimeError(f"Unsupported EMAIL_BACKEND: {backend}")


def send_password_reset_email(to, link):
    send_email(
        to,
        "Reset your Lecture AI password",
        f"Use this link to reset your password (valid for 30 minutes, works once):\n\n{link}\n\n"
        "If you did not ask for this, you can ignore this email.",
    )