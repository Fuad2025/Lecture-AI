from datetime import datetime, timezone

from flask_login import UserMixin
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import event
from sqlalchemy.engine import Engine
from werkzeug.security import check_password_hash, generate_password_hash

db = SQLAlchemy()


def utcnow():
    # Stored as UTC; the API turns it into an ISO string ending in Z (D11)
    return datetime.now(timezone.utc).replace(tzinfo=None)


@event.listens_for(Engine, "connect")
def enable_sqlite_foreign_keys(dbapi_connection, connection_record):
    # SQLite ignores ON DELETE CASCADE unless this is switched on
    if dbapi_connection.__class__.__module__.startswith("sqlite3"):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


class User(UserMixin, db.Model):
    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(255), unique=True, nullable=False)
    display_name = db.Column(db.String(80), nullable=True)
    password_hash = db.Column(db.String(255), nullable=False)
    theme = db.Column(db.String(10), nullable=False, default="light")
    created_at = db.Column(db.DateTime, default=utcnow)

    def set_password(self, password):
        self.password_hash = generate_password_hash(password)

    def check_password(self, password):
        return check_password_hash(self.password_hash, password)


class PasswordResetToken(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    token_hash = db.Column(db.String(64), unique=True, nullable=False)  # SHA-256 hex
    expires_at = db.Column(db.DateTime, nullable=False)
    used_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow)


class Course(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    name = db.Column(db.String(120), nullable=False)
    course_code = db.Column(db.String(30), nullable=True)
    semester = db.Column(db.String(30), nullable=True)
    section = db.Column(db.String(30), nullable=True)
    description = db.Column(db.String(500), nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow)
    updated_at = db.Column(db.DateTime, default=utcnow, onupdate=utcnow)

    documents = db.relationship(
        "Document", backref="course",
        cascade="all, delete-orphan", passive_deletes=True,
    )


class Document(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    course_id = db.Column(
        db.Integer, db.ForeignKey("course.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    filename = db.Column(db.String(255), nullable=False)
    file_type = db.Column(db.String(10), nullable=False)    # pdf | docx | pptx | txt
    size_bytes = db.Column(db.Integer, nullable=False)
    unit_kind = db.Column(db.String(10), nullable=False)    # page | slide | section | part
    unit_count = db.Column(db.Integer, nullable=False)
    extracted_text = db.Column(db.Text, nullable=False)
    units_json = db.Column(db.Text, nullable=False)         # [{index, label, text}]
    summary = db.Column(db.Text, nullable=True)
    uploaded_at = db.Column(db.DateTime, default=utcnow)

    file = db.relationship(
        "DocumentFile", backref="document", uselist=False,
        cascade="all, delete-orphan", passive_deletes=True,
    )
    quizzes = db.relationship(
        "Quiz", backref="document",
        cascade="all, delete-orphan", passive_deletes=True,
    )
    flashcard_sets = db.relationship(
        "FlashcardSet", backref="document",
        cascade="all, delete-orphan", passive_deletes=True,
    )
    chat_messages = db.relationship(
        "ChatMessage", backref="document",
        cascade="all, delete-orphan", passive_deletes=True,
    )


class DocumentFile(db.Model):
    # Original file bytes live here so list queries on Document stay light (D8)
    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(
        db.Integer, db.ForeignKey("document.id", ondelete="CASCADE"),
        unique=True, nullable=False,
    )
    data = db.Column(db.LargeBinary, nullable=False)
    mime_type = db.Column(db.String(100), nullable=False)


class Quiz(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(
        db.Integer, db.ForeignKey("document.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    questions_json = db.Column(db.Text, nullable=False)
    difficulty = db.Column(db.String(10), nullable=False)
    created_at = db.Column(db.DateTime, default=utcnow)

    attempts = db.relationship(
        "QuizAttempt", backref="quiz",
        cascade="all, delete-orphan", passive_deletes=True,
    )


class QuizAttempt(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    quiz_id = db.Column(
        db.Integer, db.ForeignKey("quiz.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    user_id = db.Column(
        db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    score = db.Column(db.Integer, nullable=False)
    total = db.Column(db.Integer, nullable=False)
    taken_at = db.Column(db.DateTime, default=utcnow)


class FlashcardSet(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(
        db.Integer, db.ForeignKey("document.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    cards_json = db.Column(db.Text, nullable=False)  # [{front, back, source}]
    created_at = db.Column(db.DateTime, default=utcnow)


class ChatMessage(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(
        db.Integer, db.ForeignKey("document.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    user_id = db.Column(
        db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    role = db.Column(db.String(10), nullable=False)  # user | assistant
    content = db.Column(db.Text, nullable=False)
    sources_json = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow)