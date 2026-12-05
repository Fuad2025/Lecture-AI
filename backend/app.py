import os

from dotenv import load_dotenv
from flask import Flask, redirect, request, url_for
from flask_login import LoginManager
from flask_migrate import Migrate
from flask_wtf.csrf import CSRFError

from backend.auth import auth
from backend.courses import courses
from backend.documents import documents
from backend.extensions import csrf, limiter
from backend.models import User, db
from backend.performance import performance
from backend.routes import main
from backend.study_tools import study_tools
from backend.utils import api_error

# Project root = the Lecture-AI/ folder (one level above backend/)
BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

# Read the .env file in the project root
load_dotenv(os.path.join(BASE_DIR, ".env"))

login_manager = LoginManager()
migrate = Migrate(render_as_batch=True)


@login_manager.user_loader
def load_user(user_id):
    # Flask-Login calls this on every request to get the User from the session
    return db.session.get(User, int(user_id))


@login_manager.unauthorized_handler
def unauthorized():
    # /api requests get JSON 401, page requests get sent to the login page
    if request.path.startswith("/api/"):
        return api_error("Please log in first", 401, "UNAUTHORIZED")
    return redirect(url_for("main.login_page"))


def create_app():
    app = Flask(
        __name__,
        template_folder=os.path.join(BASE_DIR, "frontend", "templates"),
        static_folder=os.path.join(BASE_DIR, "frontend", "static"),
        instance_path=os.path.join(BASE_DIR, "instance"),
    )

    app_env = os.getenv("APP_ENV", "development")
    secret_key = os.getenv("SECRET_KEY")
    if not secret_key:
        if app_env == "production":
            raise RuntimeError("SECRET_KEY must be set in production")
        secret_key = "dev-only-secret"

    app.config["SECRET_KEY"] = secret_key
    app.config["SESSION_COOKIE_HTTPONLY"] = True
    app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
    app.config["SESSION_COOKIE_SECURE"] = app_env == "production"
    app.config["WTF_CSRF_TIME_LIMIT"] = None  # token lasts as long as the session
    app.config["SQLALCHEMY_DATABASE_URI"] = os.getenv(
        "DATABASE_URL", "sqlite:///lecture_ai.db"
    )
    app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024  # 16 MB upload limit

    # Make sure Lecture-AI/instance exists
    os.makedirs(app.instance_path, exist_ok=True)

    db.init_app(app)
    migrate.init_app(app, db)
    login_manager.init_app(app)
    csrf.init_app(app)
    limiter.init_app(app)
    app.register_blueprint(main)
    app.register_blueprint(auth)
    app.register_blueprint(courses)
    app.register_blueprint(documents)
    app.register_blueprint(performance)
    app.register_blueprint(study_tools)

    def wants_json():
        return request.path.startswith("/api/")

    @app.errorhandler(CSRFError)
    def csrf_error(error):
        return api_error(
            "Your session expired. Refresh the page and try again.", 400, "VALIDATION"
        )

    @app.errorhandler(400)
    def bad_request(error):
        if wants_json():
            return api_error("Bad request", 400, "VALIDATION")
        return error

    @app.errorhandler(404)
    def not_found(error):
        if wants_json():
            return api_error("Not found", 404, "NOT_FOUND")
        return error

    @app.errorhandler(413)
    def file_too_large(error):
        return api_error(
            "File is too large (maximum 16 MB)", 413, "FILE_TOO_LARGE"
        )

    @app.errorhandler(429)
    def rate_limited(error):
        return api_error(
            "Too many requests. Please wait a moment and try again.", 429, "RATE_LIMITED"
        )

    @app.errorhandler(500)
    def server_error(error):
        if wants_json():
            return api_error("Something went wrong on the server", 500, "SERVER_ERROR")
        return error

    return app


app = create_app()

if __name__ == "__main__":
    app.run(debug=os.getenv("APP_ENV") != "production")