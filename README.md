# Lecture AI – Smart Academic Intelligence

An AI-powered study assistant that helps university students learn from their own course materials. Students organise their lecture files into courses, then study each file with AI-generated summaries, practice quizzes, flashcards and a chat that answers from the document and shows where the answer came from.

**Course:** CSE 4104 – Software Development III
**Section:** 7A
**Team:** CSE4104-7A-T04
**Institution:** Northern University of Business & Technology Khulna

---

## Table of Contents

1. [Project Description](#1-project-description)
2. [Project Objectives](#2-project-objectives)
3. [Features](#3-features)
4. [Technology Stack](#4-technology-stack)
5. [System Architecture](#5-system-architecture)
6. [Project Structure](#6-project-structure)
7. [Getting Started](#7-getting-started)
8. [API Overview](#8-api-overview)
9. [Team](#9-team)
10. [Development Status](#10-development-status)
11. [Future Enhancements](#11-future-enhancements)

---

## 1. Project Description

University students often have to revise from many long lecture files, and preparing for examinations from them is time-consuming.

**Lecture AI** is a web application built around the course. A student creates a course, uploads the lecture files for that course, and uses AI to understand them faster. The system extracts the text of each file, then offers a summary, quizzes, flashcards and a document-grounded chat. Quiz scores are saved and shown as performance figures for each document, each course and overall. The goal is a simple, organised platform that supports efficient and interactive learning.

## 2. Project Objectives

- Help students understand lengthy academic documents more efficiently.
- Keep lecture files organised by course instead of in one flat list.
- Generate summaries, multiple-choice quizzes and flashcards from uploaded materials.
- Let students ask questions about a document and see the page or slide each answer came from.
- Evaluate quizzes automatically and track performance over time.
- Provide a clean, responsive interface with a Light and a Dark theme.

## 3. Features

| Area | Feature |
|---|---|
| Authentication | Register, log in, log out, forgot password and reset password (emailed link that works once and expires after 30 minutes) |
| Account settings | Change display name, theme (Light or Dark, saved to the account) and password |
| Courses | Create, edit and delete courses with a name, optional code, semester, section and description. Search courses and switch between grid and list view |
| Materials | Upload several files into a course (PDF, DOCX, PPTX or TXT, up to 16 MB each) with an upload queue. Files with no extractable text, such as scanned PDFs, are rejected with a clear message |
| AI summary | Summary generated from the extracted text and saved for reuse |
| AI quiz | Multiple-choice questions with a chosen number (1–20) and difficulty (easy, medium, hard) |
| Quiz taking | Answer, submit, and see the score, correct answers and explanations. Retake a quiz or make a new one |
| Flashcards | Generate 5–30 flashcards from a document and flip through them |
| Chat with document | Ask questions about a document. Answers show source chips with the file name and page or slide. The chat says so when the answer is not in the document |
| History | Every quiz attempt is saved and listed per document |
| Performance | Average, best and latest score per document, per course and overall, plus recent attempts |
| Interface | Responsive layout, keyboard shortcuts, accessible forms and Light/Dark theme |

Live lecture recording, audio transcription, voice features and advanced revision scheduling are not part of the core scope. See [Future Enhancements](#11-future-enhancements).

## 4. Technology Stack

| Component | Technology |
|---|---|
| Frontend | HTML, CSS, Bootstrap 5, JavaScript (fetch), Jinja2 templates |
| Backend | Python, Flask |
| Authentication | Flask-Login (sessions), Werkzeug password hashing |
| Database | SQLite (configurable via `DATABASE_URL`, PostgreSQL/Supabase planned) |
| ORM | SQLAlchemy via Flask-SQLAlchemy |
| AI | Google Gemini API (`google-genai`) |
| Text extraction | PyMuPDF for PDF, plus text extraction for DOCX, PPTX and TXT |
| Deployment (planned) | Render for the application, Supabase for the database and file storage |
| Version control | Git and GitHub |
| Testing | Postman |
| Development environment | Visual Studio Code, Windows, Python virtual environment |

## 5. System Architecture

The application follows a client-server architecture.

- **Frontend:** HTML templates and JavaScript served by Flask. JavaScript talks to the backend with same-origin `fetch()` requests.
- **Backend:** Flask handles authentication, courses, file processing, database access and calls the AI service.
- **AI service:** `ai/ai_service.py` is the only module that talks to Gemini. The backend calls it for summaries, quizzes, flashcards and chat answers.
- **Database:** Stores users, courses, documents (with extracted text and summary), quizzes, quiz attempts, flashcards and chat messages.

### Basic workflow

1. A student registers or logs in and lands on the dashboard.
2. The student creates a course, or opens an existing one.
3. The student uploads files into the course and the backend extracts their text.
4. The student opens a document and chooses a tool: summary, quiz, flashcards or chat.
5. The backend sends the extracted text to the AI service and saves the result.
6. For a quiz, the student submits answers and the backend calculates the score and saves the attempt.
7. Scores update the performance figures on the course page and the dashboard.

## 6. Project Structure

```text
Lecture-AI/
├── backend/
│   ├── __init__.py
│   ├── app.py            # Flask app setup, config, login manager
│   ├── models.py         # Database models
│   ├── routes.py         # Page routes and API endpoints
│   └── pdf_service.py    # Text extraction from uploaded files
├── ai/
│   ├── __init__.py
│   └── ai_service.py     # Gemini integration
├── frontend/
│   ├── templates/        # base, login, register, forgot/reset password,
│   │                     # dashboard, course, study
│   └── static/
│       ├── css/
│       ├── js/           # api.js, shell.js, theme.js, auth.js, dashboard.js,
│       │                 # course.js, study.js, chat.js, flashcards.js,
│       │                 # performance.js
│       └── images/
├── database/             # Schema and database notes
├── documentation/        # SRS, system design, UI design, development plan
├── design/               # Screenshots, wireframes and design exports
├── instance/             # SQLite database (not committed)
├── requirements.txt
├── .env.example
├── .gitignore
└── README.md
```

> `frontend/static/js/mock-api.js` is a temporary file that lets the frontend run with sample data (add `?mock=1` to the URL). It is removed before release.

## 7. Getting Started

These steps are for Windows (PowerShell) with Python 3 installed.

### 1. Clone the repository

```
git clone https://github.com/Fuad2025/Lecture-AI.git
cd Lecture-AI
```

### 2. Create and activate a virtual environment

```
python -m venv venv
venv\Scripts\activate
```

### 3. Install dependencies

```
pip install -r requirements.txt
```

### 4. Configure environment variables

Copy the example file and fill in your own values:

```
copy .env.example .env
```

| Variable | Description |
|---|---|
| `SECRET_KEY` | Random secret used to sign session cookies |
| `GEMINI_API_KEY` | Google Gemini API key |
| `GEMINI_MODEL` | Gemini model name used by the AI service |
| `DATABASE_URL` | Database connection string (default `sqlite:///lecture_ai.db`) |

Generate a secret key with:

```
python -c "import secrets; print(secrets.token_hex(32))"
```

The `.env` file is listed in `.gitignore`. Never commit real keys.

### 5. Run the application

Always run from the project root with the virtual environment active:

```
python -m backend.app
```

Open `http://127.0.0.1:5000` in your browser. The database file is created automatically in `instance/` on first run.

If you change a database model during development, stop the server and delete `instance/lecture_ai.db` so it is recreated.

## 8. API Overview

All responses are JSON and contain `"success": true` or `false`. Errors look like `{"success": false, "error": "Readable message"}`. Every endpoint except register, login, forgot password and reset password requires a logged-in user and returns JSON `401` otherwise. Users can only access their own data.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Create an account (and log in) |
| POST | `/api/auth/login` | Log in |
| POST | `/api/auth/logout` | Log out |
| GET | `/api/auth/me` | Get the current user |
| POST | `/api/auth/forgot-password` | Send a password reset link |
| POST | `/api/auth/reset-password` | Set a new password with a reset token |
| PATCH | `/api/account` | Update display name or theme |
| POST | `/api/account/change-password` | Change password |
| GET, POST | `/api/courses` | List courses, create a course |
| GET, PATCH, DELETE | `/api/courses/<course_id>` | Get, edit or delete a course |
| POST | `/api/documents/upload` | Upload a file into a course (multipart) |
| GET | `/api/documents?course_id=<id>` | List the documents of a course |
| GET, DELETE | `/api/documents/<document_id>` | Get or delete a document |
| POST | `/api/summaries/generate` | Generate or fetch a document summary |
| POST | `/api/quizzes/generate` | Generate a quiz from a document |
| POST | `/api/quizzes/<quiz_id>/submit` | Submit answers, get score and results |
| POST | `/api/flashcards/generate` | Generate flashcards from a document |
| GET | `/api/documents/<document_id>/flashcards` | Get saved flashcards |
| POST | `/api/chat` | Ask a question about a document |
| GET | `/api/chat/<document_id>` | Get the saved chat for a document |
| GET | `/api/performance/overview` | Overall performance and recent attempts |
| GET | `/api/performance/courses/<course_id>` | Performance of one course |
| GET | `/api/performance/documents/<document_id>` | Performance of one document |

HTTP codes: `400` bad input, `401` not logged in, `404` not found, `500` server error, `502` AI service failed.

### Pages

| Route | Page |
|---|---|
| `/` | Redirects to `/dashboard` if logged in, otherwise `/login` |
| `/login`, `/register` | Authentication pages |
| `/forgot-password`, `/reset-password` | Password recovery pages |
| `/dashboard` | Course cards, search, overall performance |
| `/courses/<course_id>` | Course page: upload files, document list, course performance |
| `/study/<document_id>` | Summary, quiz, flashcards, chat and history for one document |

## 9. Team

**Team:** CSE4104-7A-T04 | **Section:** 7A

| Name | Student ID | Role |
|---|---|---|
| Md. Ashikur Reza | 11230321219 | Team Leader & Backend Developer |
| Md. Tareq Imroj | 11230321233 | AI Integration & Testing |
| Imtiaj Ahmed Sami | 11230321217 | QA & Documentation |
| Peter Pranto Sarkar | 11240121668 | Frontend Development |

## 10. Development Status

**Current phase:** Frontend complete; backend and AI features being built and connected.

- [x] Project planning, SRS and system design
- [x] UI/UX design and frontend pages (running on sample data)
- [x] Authentication (register, login, logout)
- [ ] Password reset and account settings endpoints
- [ ] Courses and multi-file upload with text extraction
- [ ] AI summary, quiz, flashcards and chat
- [ ] Quiz submission, scoring, history and performance endpoints
- [ ] Frontend and backend integration
- [ ] Testing and deployment

## 11. Future Enhancements

- Weak-topic tracker and "explain it differently" (simpler, with an example, in Bangla).
- OCR support for scanned PDFs.
- Audio lecture upload and transcription.
- Personalised study recommendations and revision scheduling.
- Switching the database to Supabase PostgreSQL.

---

**Lecture AI – Smart Academic Intelligence**
CSE 4104 – Software Development III | CSE4104-7A-T04 | Section 7A

Repository: https://github.com/Fuad2025/Lecture-AI

