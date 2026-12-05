import json
import logging

from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required

from ai.ai_service import (
    AIServiceError,
    MAX_CHAT_TEXT_CHARS,
    answer_question,
    generate_flashcards,
    units_to_prompt_text,
)
from backend.extensions import limiter
from backend.helpers import ai_error_response, get_owned_document_or_404
from backend.models import ChatMessage, Document, FlashcardSet, db
from backend.utils import api_error, iso_utc

logger = logging.getLogger(__name__)

study_tools = Blueprint("study_tools", __name__)

MAX_MESSAGE_CHARS = 1000   # same as the counter in chat.js
HISTORY_LIMIT = 10         # last messages sent to the AI for follow-up questions


def valid_id(value):
    return isinstance(value, int) and not isinstance(value, bool)


def load_units(document):
    try:
        units = json.loads(document.units_json)
    except (TypeError, ValueError):
        return []
    return units if isinstance(units, list) else []


def coverage(units):
    """(truncated, covered_through) for the chat notice, without calling the AI."""
    _, truncated, covered_through = units_to_prompt_text(units, MAX_CHAT_TEXT_CHARS)
    return truncated, (covered_through if truncated else None)


def set_to_dict(flashcard_set):
    return {
        "set_id": flashcard_set.id,
        "cards": json.loads(flashcard_set.cards_json),
        "created_at": iso_utc(flashcard_set.created_at),
    }


def message_to_dict(message):
    return {
        "message_id": message.id,
        "role": message.role,
        "content": message.content,
        "sources": json.loads(message.sources_json) if message.sources_json else [],
        "created_at": iso_utc(message.created_at),
    }


# ---------- Flashcards ----------

@study_tools.route("/api/flashcards/generate", methods=["POST"])
@login_required
@limiter.limit("10 per minute")
def flashcards_generate():
    data = request.get_json(silent=True) or {}
    document_id = data.get("document_id")
    num_cards = data.get("num_cards", 10)

    if not valid_id(document_id):
        return api_error("document_id is required", 400, "VALIDATION")
    if not valid_id(num_cards) or not 5 <= num_cards <= 30:
        return api_error("num_cards must be a number from 5 to 30", 400, "VALIDATION")

    document = get_owned_document_or_404(document_id)

    try:
        cards = generate_flashcards(load_units(document), num_cards)
    except AIServiceError as e:
        return ai_error_response(e)

    flashcard_set = FlashcardSet(
        document_id=document.id,
        cards_json=json.dumps(cards, ensure_ascii=False),
    )
    db.session.add(flashcard_set)
    db.session.commit()
    return jsonify({"success": True, **set_to_dict(flashcard_set)})


@study_tools.route("/api/documents/<int:document_id>/flashcards", methods=["GET"])
@login_required
def flashcards_latest(document_id):
    document = get_owned_document_or_404(document_id)
    latest = (
        FlashcardSet.query.filter_by(document_id=document.id)
        .order_by(FlashcardSet.id.desc())
        .first()
    )
    if latest is None:
        return jsonify({"success": True, "set_id": None, "cards": [], "created_at": None})
    return jsonify({"success": True, **set_to_dict(latest)})


# ---------- Chat ----------

@study_tools.route("/api/chat", methods=["POST"])
@login_required
@limiter.limit("20 per minute")
def chat_send():
    data = request.get_json(silent=True) or {}
    document_id = data.get("document_id")
    message = data.get("message")

    if not valid_id(document_id):
        return api_error("document_id is required", 400, "VALIDATION")
    if not isinstance(message, str) or not message.strip():
        return api_error("Write a question first", 400, "VALIDATION")
    message = message.strip()
    if len(message) > MAX_MESSAGE_CHARS:
        return api_error(f"Questions can be up to {MAX_MESSAGE_CHARS} characters", 400, "VALIDATION")

    document = get_owned_document_or_404(document_id)

    previous = (
        ChatMessage.query.filter_by(document_id=document.id, user_id=current_user.id)
        .order_by(ChatMessage.id.desc())
        .limit(HISTORY_LIMIT)
        .all()
    )
    history = [{"role": m.role, "content": m.content} for m in reversed(previous)]

    try:
        result = answer_question(load_units(document), history, message)
    except AIServiceError as e:
        return ai_error_response(e)

    # Saved only after the AI succeeds, so a failed try leaves no lonely question
    user_msg = ChatMessage(
        document_id=document.id, user_id=current_user.id, role="user", content=message
    )
    assistant_msg = ChatMessage(
        document_id=document.id,
        user_id=current_user.id,
        role="assistant",
        content=result["answer"],
        sources_json=json.dumps(result["sources"], ensure_ascii=False),
    )
    db.session.add_all([user_msg, assistant_msg])
    db.session.commit()

    return jsonify({
        "success": True,
        "message": message_to_dict(assistant_msg),
        "found": result["found"],
        "truncated": result["truncated"],
        "covered_through": result["covered_through"],
    })


@study_tools.route("/api/chat/<int:document_id>", methods=["GET"])
@login_required
def chat_history(document_id):
    document = get_owned_document_or_404(document_id)
    rows = (
        ChatMessage.query.filter_by(document_id=document.id, user_id=current_user.id)
        .order_by(ChatMessage.id.asc())
        .all()
    )
    truncated, covered_through = coverage(load_units(document))
    return jsonify({
        "success": True,
        "messages": [message_to_dict(m) for m in rows],
        "truncated": truncated,
        "covered_through": covered_through,
    })


@study_tools.route("/api/chat/<int:document_id>", methods=["DELETE"])
@login_required
def chat_clear(document_id):
    document = get_owned_document_or_404(document_id)
    ChatMessage.query.filter_by(document_id=document.id, user_id=current_user.id).delete()
    db.session.commit()
    return jsonify({"success": True})