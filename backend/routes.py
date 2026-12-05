import json

from flask import Blueprint, jsonify, redirect, render_template, request, url_for
from flask_login import current_user, login_required

from ai.ai_service import AIServiceError, generate_quiz, generate_summary
from backend.extensions import limiter
from backend.helpers import (
    ai_error_response,
    get_owned_course_or_404,
    get_owned_document_or_404,
)
from backend.models import Document, Quiz, QuizAttempt, db
from backend.performance_service import attempt_rows, attempt_to_dict
from backend.utils import api_error

main = Blueprint("main", __name__)


def valid_id(value):
    return isinstance(value, int) and not isinstance(value, bool)


def int_arg(name):
    """Optional integer query parameter. Returns (value, error_message)."""
    raw = request.args.get(name)
    if raw in (None, ""):
        return None, None
    try:
        return int(raw), None
    except ValueError:
        return None, f"{name} must be a number"


# ---------- Page routes ----------

@main.route("/")
def index():
    if current_user.is_authenticated:
        return redirect(url_for("main.dashboard_page"))
    return redirect(url_for("main.login_page"))


@main.route("/login")
def login_page():
    return render_template("login.html")


@main.route("/register")
def register_page():
    return render_template("register.html")


@main.route("/forgot-password")
def forgot_password_page():
    return render_template("forgot_password.html")


@main.route("/reset-password/<token>")
def reset_password_page(token):
    return render_template("reset_password.html", token=token)


@main.route("/dashboard")
@login_required
def dashboard_page():
    return render_template(
        "dashboard.html",
        username=current_user.display_name or current_user.email,
    )


@main.route("/courses/<int:course_id>")
@login_required
def course_page(course_id):
    course = get_owned_course_or_404(course_id)
    return render_template("course.html", course_id=course.id, course_name=course.name)


@main.route("/study/<int:document_id>")
@login_required
def study_page(document_id):
    document = get_owned_document_or_404(document_id)
    return render_template(
        "study.html",
        document_id=document.id,
        filename=document.filename,
        course_id=document.course_id,
        course_name=document.course.name,
    )


# ---------- Summary API ----------

@main.route("/api/summaries/generate", methods=["POST"])
@login_required
@limiter.limit("10 per minute")
def summary_endpoint():
    data = request.get_json(silent=True) or {}
    document_id = data.get("document_id")
    if not valid_id(document_id):
        return api_error("document_id is required", 400, "VALIDATION")

    document = get_owned_document_or_404(document_id)

    if document.summary:  # already generated: reuse it
        return jsonify({"success": True, "summary": document.summary})

    try:
        summary = generate_summary(document.extracted_text)
    except AIServiceError as e:
        return ai_error_response(e)

    document.summary = summary
    db.session.commit()
    return jsonify({"success": True, "summary": summary})


# ---------- Quiz API ----------

@main.route("/api/quizzes/generate", methods=["POST"])
@login_required
@limiter.limit("10 per minute")
def quiz_generate_endpoint():
    data = request.get_json(silent=True) or {}
    document_id = data.get("document_id")
    num_questions = data.get("num_questions", 5)
    difficulty = data.get("difficulty", "medium")

    if not valid_id(document_id):
        return api_error("document_id is required", 400, "VALIDATION")
    if not valid_id(num_questions) or not 1 <= num_questions <= 20:
        return api_error("num_questions must be a number from 1 to 20", 400, "VALIDATION")
    if difficulty not in ("easy", "medium", "hard"):
        return api_error("difficulty must be easy, medium or hard", 400, "VALIDATION")

    document = get_owned_document_or_404(document_id)

    try:
        questions = generate_quiz(document.extracted_text, num_questions, difficulty)
    except AIServiceError as e:
        return ai_error_response(e)

    quiz = Quiz(
        document_id=document.id,
        questions_json=json.dumps(questions),  # full questions, answers included
        difficulty=difficulty,
    )
    db.session.add(quiz)
    db.session.commit()

    # D13: the browser gets only the question and options, never the answers
    public_questions = [
        {"question": q["question"], "options": q["options"]} for q in questions
    ]
    return jsonify({"success": True, "quiz_id": quiz.id, "questions": public_questions})


@main.route("/api/quizzes/<int:quiz_id>/submit", methods=["POST"])
@login_required
def quiz_submit_endpoint(quiz_id):
    data = request.get_json(silent=True) or {}
    answers = data.get("answers")

    if not isinstance(answers, list):
        return api_error("answers must be a list", 400, "VALIDATION")
    if any(a is not None and not isinstance(a, str) for a in answers):
        return api_error("Each answer must be the option text or null", 400, "VALIDATION")

    quiz = (
        Quiz.query.join(Document, Quiz.document_id == Document.id)
        .filter(Quiz.id == quiz_id, Document.user_id == current_user.id)
        .first()
    )
    if quiz is None:
        return api_error("Quiz not found", 404, "NOT_FOUND")

    questions = json.loads(quiz.questions_json)

    if len(answers) != len(questions):
        return api_error(f"Expected {len(questions)} answers, got {len(answers)}", 400, "VALIDATION")
    if all(a is None for a in answers):  # B9: at least one answer
        return api_error("Answer at least one question before submitting", 400, "VALIDATION")

    score = 0
    results = []
    for question, selected in zip(questions, answers):
        is_correct = selected == question["correct_answer"]
        if is_correct:
            score += 1
        results.append({
            "question": question["question"],
            "selected": selected,
            "correct_answer": question["correct_answer"],
            "is_correct": is_correct,
            "explanation": question["explanation"],
        })

    attempt = QuizAttempt(
        quiz_id=quiz.id,
        user_id=current_user.id,
        score=score,
        total=len(questions),
    )
    db.session.add(attempt)
    db.session.commit()

    return jsonify({
        "success": True,
        "attempt_id": attempt.id,
        "score": score,
        "total": len(questions),
        "results": results,
    })


@main.route("/api/quizzes/history", methods=["GET"])
@login_required
def quiz_history_endpoint():
    course_id, error = int_arg("course_id")
    if error:
        return api_error(error, 400, "VALIDATION")
    document_id, error = int_arg("document_id")
    if error:
        return api_error(error, 400, "VALIDATION")

    if course_id is not None:
        get_owned_course_or_404(course_id)
    if document_id is not None:
        get_owned_document_or_404(document_id)

    rows = attempt_rows(current_user.id, course_id=course_id, document_id=document_id)
    return jsonify({"success": True, "attempts": [attempt_to_dict(r) for r in rows]})