import os

from dotenv import load_dotenv
from flask import Flask, jsonify, redirect, request, url_for
from flask_login import LoginManager
from flask_migrate import Migrate

from backend.models import db, User
from backend.routes import main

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
        return jsonify({"success": False, "error": "Please log in first"}), 401
    return redirect(url_for("main.login_page"))


def create_app():
    app = Flask(
        __name__,
        template_folder=os.path.join(BASE_DIR, "frontend", "templates"),
        static_folder=os.path.join(BASE_DIR, "frontend", "static"),
        instance_path=os.path.join(BASE_DIR, "instance"),
    )

    app.config["SECRET_KEY"] = os.getenv("SECRET_KEY", "dev-only-secret")
    app.config["SQLALCHEMY_DATABASE_URI"] = os.getenv(
        "DATABASE_URL", "sqlite:///lecture_ai.db"
    )
    app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024  # 16 MB upload limit

    # Make sure Lecture-AI/instance exists
    os.makedirs(app.instance_path, exist_ok=True)

    db.init_app(app)
    migrate.init_app(app, db)
    login_manager.init_app(app)
    app.register_blueprint(main)

    @app.errorhandler(413)
    def file_too_large(error):
        return jsonify({"success": False, "error": "File is too large (maximum 16 MB)"}), 413

    return app


app = create_app()

if __name__ == "__main__":
    app.run(debug=True)