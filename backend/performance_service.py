from collections import defaultdict

from sqlalchemy import func

from backend.models import Course, Document, Quiz, QuizAttempt, db
from backend.utils import iso_utc


def round1(value):
    return None if value is None else round(value, 1)


def mean(values):
    return sum(values) / len(values)


def later(a, b):
    if a is None:
        return b
    if b is None:
        return a
    return max(a, b)


def attempt_rows(user_id, course_id=None, document_id=None):
    """All of the user's saved attempts, newest first, each as a plain dict."""
    query = (
        db.session.query(
            QuizAttempt.id.label("attempt_id"),
            QuizAttempt.quiz_id,
            QuizAttempt.score,
            QuizAttempt.total,
            QuizAttempt.taken_at,
            Quiz.difficulty,
            Document.id.label("document_id"),
            Document.filename,
            Course.id.label("course_id"),
            Course.name.label("course_name"),
        )
        .select_from(QuizAttempt)
        .join(Quiz, QuizAttempt.quiz_id == Quiz.id)
        .join(Document, Quiz.document_id == Document.id)
        .join(Course, Document.course_id == Course.id)
        .filter(QuizAttempt.user_id == user_id, Document.user_id == user_id)
    )
    if course_id is not None:
        query = query.filter(Course.id == course_id)
    if document_id is not None:
        query = query.filter(Document.id == document_id)
    query = query.order_by(QuizAttempt.taken_at.desc(), QuizAttempt.id.desc())

    rows = []
    for r in query.all():
        row = r._asdict()
        # Unrounded percent, used for all maths (B9: round once, at the end)
        row["raw"] = row["score"] / row["total"] * 100 if row["total"] > 0 else None
        rows.append(row)
    return rows


def attempt_to_dict(row):
    return {
        "attempt_id": row["attempt_id"],
        "quiz_id": row["quiz_id"],
        "document_id": row["document_id"],
        "course_id": row["course_id"],
        "filename": row["filename"],
        "course_name": row["course_name"],
        "difficulty": row["difficulty"],
        "score": row["score"],
        "total": row["total"],
        "percent": round1(row["raw"]),
        "taken_at": iso_utc(row["taken_at"]),
    }


def document_stats(rows):
    """rows = attempts of ONE document, newest first."""
    percents = [r["raw"] for r in rows if r["raw"] is not None]
    if not percents:
        return {"average_percent": None, "best_percent": None,
                "latest_percent": None, "attempts": len(rows)}
    return {
        "average_percent": round1(mean(percents)),
        "best_percent": round1(max(percents)),
        "latest_percent": round1(percents[0]),
        "attempts": len(rows),
    }


def _course_stats(rows):
    """rows = attempts of ONE course. Course average = mean of document averages."""
    by_document = defaultdict(list)
    for r in rows:
        if r["raw"] is not None:
            by_document[r["document_id"]].append(r["raw"])
    document_averages = [mean(p) for p in by_document.values()]
    return {
        "average": mean(document_averages) if document_averages else None,
        "documents_attempted": len(document_averages),
    }


def course_summaries(user_id, course_id=None):
    query = Course.query.filter_by(user_id=user_id)
    if course_id is not None:
        query = query.filter_by(id=course_id)
    courses = query.all()

    summaries = {
        c.id: {
            "document_count": 0,
            "quizzes_completed": 0,
            "average_percent": None,
            "raw_average": None,
            "documents_attempted": 0,
            "last_activity_at": c.created_at,
        }
        for c in courses
    }
    if not summaries:
        return summaries
    ids = list(summaries)

    doc_rows = (
        db.session.query(Document.course_id, func.count(Document.id), func.max(Document.uploaded_at))
        .filter(Document.course_id.in_(ids))
        .group_by(Document.course_id)
        .all()
    )
    for cid, count, last_upload in doc_rows:
        summaries[cid]["document_count"] = count
        summaries[cid]["last_activity_at"] = later(summaries[cid]["last_activity_at"], last_upload)

    by_course = defaultdict(list)
    for r in attempt_rows(user_id, course_id=course_id):
        by_course[r["course_id"]].append(r)

    for cid in ids:
        rows = by_course[cid]
        stats = _course_stats(rows)
        s = summaries[cid]
        s["quizzes_completed"] = len(rows)
        s["raw_average"] = stats["average"]
        s["average_percent"] = round1(stats["average"])
        s["documents_attempted"] = stats["documents_attempted"]
        for r in rows:
            s["last_activity_at"] = later(s["last_activity_at"], r["taken_at"])

    return summaries


def overview(user_id):
    summaries = course_summaries(user_id)
    courses = Course.query.filter_by(user_id=user_id).order_by(Course.created_at.desc()).all()

    with_data = [c for c in courses if summaries[c.id]["raw_average"] is not None]
    overall = mean([summaries[c.id]["raw_average"] for c in with_data]) if with_data else None

    course_list = []
    for c in courses:
        s = summaries[c.id]
        course_list.append({
            "course_id": c.id,
            "name": c.name,
            "average_percent": s["average_percent"],
            "quizzes_completed": s["quizzes_completed"],
            "documents_attempted": s["documents_attempted"],
            "documents_total": s["document_count"],
        })

    best_course = None
    weakest_course = None
    if len(with_data) >= 2:
        best = max(with_data, key=lambda c: summaries[c.id]["raw_average"])
        weakest = min(with_data, key=lambda c: summaries[c.id]["raw_average"])
        if summaries[best.id]["raw_average"] != summaries[weakest.id]["raw_average"]:
            best_course = {"course_id": best.id, "name": best.name,
                           "average_percent": summaries[best.id]["average_percent"]}
            weakest_course = {"course_id": weakest.id, "name": weakest.name,
                              "average_percent": summaries[weakest.id]["average_percent"]}

    return {
        "overall": {
            "average_percent": round1(overall),
            "quizzes_completed": sum(s["quizzes_completed"] for s in summaries.values()),
            "courses_with_data": len(with_data),
            "courses_total": len(courses),
        },
        "courses": course_list,
        "recent_attempts": [attempt_to_dict(r) for r in attempt_rows(user_id)[:10]],
        "best_course": best_course,
        "weakest_course": weakest_course,
    }


def course_performance(user_id, course):
    rows = attempt_rows(user_id, course_id=course.id)
    summary = course_summaries(user_id, course.id)[course.id]

    by_document = defaultdict(list)
    for r in rows:
        by_document[r["document_id"]].append(r)

    documents = (
        db.session.query(Document.id, Document.filename)
        .filter(Document.course_id == course.id, Document.user_id == user_id)
        .order_by(Document.uploaded_at.desc())
        .all()
    )
    document_list = []
    for document_id, filename in documents:
        stats = document_stats(by_document[document_id])
        document_list.append({
            "document_id": document_id,
            "filename": filename,
            "average_percent": stats["average_percent"],
            "best_percent": stats["best_percent"],
            "latest_percent": stats["latest_percent"],
            "attempts": stats["attempts"],
        })

    return {
        "course": {"course_id": course.id, "name": course.name},
        "average_percent": summary["average_percent"],
        "quizzes_completed": summary["quizzes_completed"],
        "documents": document_list,
        "attempts": [attempt_to_dict(r) for r in rows],
    }


def document_performance(user_id, document):
    rows = attempt_rows(user_id, document_id=document.id)
    stats = document_stats(rows)
    return {
        "document": {
            "document_id": document.id,
            "filename": document.filename,
            "course_id": document.course_id,
        },
        "average_percent": stats["average_percent"],
        "best_percent": stats["best_percent"],
        "latest_percent": stats["latest_percent"],
        "attempts_count": stats["attempts"],
        "attempts": [attempt_to_dict(r) for r in rows],
    }