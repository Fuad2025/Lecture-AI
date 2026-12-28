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
9. [Security](#9-security)
10. [Testing](#10-testing)
11. [Team](#11-team)
12. [Development Status](#12-development-status)
13. [Future Enhancements](#13-future-enhancements)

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
| Chat with document | Ask questions about a document. Answers show source chips with the file name and page or slide. The chat says so when the answer is not in the document. Saved chats can be cleared |
| History | Every quiz attempt is saved and listed per document |
| Performance | Average, best and latest score per document, per course and overall, plus recent attempts |
| Interface | Responsive layout, keyboard shortcuts, accessible forms, loading, empty and error states, confirmation dialogs, and Light/Dark theme |
| Security | Session login, hashed passwords, CSRF protection, rate-limited sign-in endpoints, and per-user data access |

Live lecture recording, audio transcription, voice features and advanced revision scheduling are not part of the core scope. See [Future Enhancements](#13-future-enhancements).

## 4. Technology Stack

| Component | Technology |
|---|---|
| Frontend | HTML, CSS, Bootstrap 5, JavaScript (fetch), Jinja2 templates |
| Backend | Python, Flask |
| Authentication | Flask-Login (sessions), Werkzeug password hashing |
| Database | SQLite (configurable via `DATABASE_URL`, PostgreSQL/Supabase planned) |
| ORM and migrations | SQLAlchemy via Flask-SQLAlchemy, Flask-Migrate (Alembic) |
| AI | Google Gemini API (`google-genai`) |
| Text extraction | PyMuPDF for PDF, plus text extraction for DOCX, PPTX and TXT |
| Deployment (planned) | Render for the application, Supabase for the database |
| Version control | Git and GitHub |
| Testing | Postman |
| Development environment | Visual Studio Code, Windows, Python virtual environment |

## 5. System Architecture

The application follows a client-server architecture.

- **Frontend:** HTML templates and JavaScript served by Flask. JavaScript talks to the backend with same-origin `fetch()` requests through a shared `api.js` module that adds the CSRF token, handles errors and redirects to the login page when the session ends.
- **Backend:** Flask handles authentication, courses, file processing, database access and calls the AI service. The code is split into modules by area (authentication, courses, documents, study tools, performance).
- **AI service:** `ai/ai_service.py` is the only module that talks to Gemini. The backend calls it for summaries, quizzes, flashcards and chat answers.
- **Database:** Stores users, courses, documents (with extracted text, summary and the original file), quizzes, quiz attempts, flashcards, chat messages and password reset tokens. Schema changes are tracked with migrations.

### Basic workflow

1. A student registers or logs in and lands on the dashboard.
2. The student creates a course, or opens an existing one.
3. The student uploads files into the course and the backend extracts their text.
4. The student opens a document and chooses a tool: summary, quiz, flashcards or chat.
5. The backend sends the extracted text to the AI service and saves the result.
6. For a quiz, the student submits answers and the backend calculates the score and saves the attempt.
7. Scores update the performance figures on the course page and the dashboard.

### Database tables

| Table | Purpose |
|---|---|
| `user` | Accounts: email, display name, password hash, theme |
| `course` | Courses owned by a user |
| `document` | Uploaded files per course, with extracted text, per-page or per-slide data and summary |
| `document_file` | The original uploaded file |
| `chat_message` | Saved chat per document, with source references |
| `flashcard_set` | Generated flashcards per document |
| `quiz` | Generated quizzes per document |
| `quiz_attempt` | Saved quiz scores |
| `password_reset_token` | One-time password reset tokens (stored hashed) |

All ownership links use foreign keys with cascade delete, so removing a course also removes its documents, quizzes, flashcards and chats.

## 6. Project Structure

```text
Lecture-AI/
├── backend/
│   ├── __init__.py
│   ├── app.py                  # Flask app setup, config, login manager
│   ├── extensions.py           # Shared extensions (database, login, rate limiter)
│   ├── models.py               # Database models
│   ├── auth.py                 # Authentication and account endpoints
│   ├── courses.py              # Course endpoints
│   ├── documents.py            # Upload and document endpoints
│   ├── extraction.py           # Text extraction from uploaded files
│   ├── storage.py              # Storage of uploaded files
│   ├── study_tools.py          # Flashcard and chat endpoints
│   ├── routes.py               # Page routes, summary and quiz endpoints
│   ├── performance.py          # Performance endpoints
│   ├── performance_service.py  # Performance calculations
│   ├── email_service.py        # Password reset emails
│   ├── helpers.py
│   └── utils.py
├── ai/
│   ├── __init__.py
│   └── ai_service.py           # Gemini integration
├── frontend/
│   ├── templates/              # base, login, register, forgot/reset password,
│   │                           # dashboard, course, study
│   └── static/
│       ├── css/
│       ├── js/                 # api.js, shell.js, theme.js, auth.js, dashboard.js,
│       │                       # course.js, study.js, chat.js, flashcards.js,
│       │                       # performance.js
│       └── images/
├── migrations/                 # Database migration history (Flask-Migrate)
├── postman/                    # Exported Postman API collection
├── database/                   # Schema and database notes
├── documentation/              # SRS, system design, UI design, progress reports
├── screenshots/                # UI and testing screenshots
├── design/                     # Wireframes and design exports
├── instance/                   # SQLite database (not committed)
├── requirements.txt
├── .env.example
├── .gitignore
└── README.md
```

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

### 5. Create the database

Apply the migrations to create all tables:

```
flask --app backend.app db upgrade
```

The database file is created in `instance/`.

### 6. Run the application

Always run from the project root with the virtual environment active:

```
python -m backend.app
```

Open `http://127.0.0.1:5000` in your browser.

In development, password reset emails are printed in the terminal where the server is running. A real email provider is planned for deployment.

### Changing the database models

After changing a model, create and apply a migration instead of deleting the database:

```
flask --app backend.app db migrate -m "Describe the change"
flask --app backend.app db upgrade
```

## 8. API Overview

All responses are JSON and contain `"success": true` or `false`. Errors look like `{"success": false, "error": "Readable message", "error_code": "VALIDATION"}`. Every endpoint except register, login, forgot password and reset password requires a logged-in user and returns JSON `401` otherwise. Requests that change data must include the CSRF token in the `X-CSRFToken` header (the pages read it from the `csrf-token` meta tag). Users can only access their own data.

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
| GET | `/api/documents/<document_id>/file` | Get the original uploaded file |
| POST | `/api/summaries/generate` | Generate or fetch a document summary |
| POST | `/api/quizzes/generate` | Generate a quiz from a document |
| POST | `/api/quizzes/<quiz_id>/submit` | Submit answers, get score and results |
| GET | `/api/quizzes/history` | Quiz attempt history |
| POST | `/api/flashcards/generate` | Generate flashcards from a document |
| GET | `/api/documents/<document_id>/flashcards` | Get saved flashcards |
| POST | `/api/chat` | Ask a question about a document |
| GET, DELETE | `/api/chat/<document_id>` | Get or clear the saved chat for a document |
| GET | `/api/performance/overview` | Overall performance and recent attempts |
| GET | `/api/performance/courses/<course_id>` | Performance of one course |
| GET | `/api/performance/documents/<document_id>` | Performance of one document |

HTTP codes: `400` bad input, `401` not logged in, `404` not found, `413` file too large, `429` too many requests, `500` server error, `502` AI service failed.

### Pages

| Route | Page |
|---|---|
| `/` | Redirects to `/dashboard` if logged in, otherwise `/login` |
| `/login`, `/register` | Authentication pages |
| `/forgot-password`, `/reset-password` | Password recovery pages |
| `/dashboard` | Course cards, search, overall performance |
| `/courses/<course_id>` | Course page: upload files, document list, course performance |
| `/study/<document_id>` | Summary, quiz, flashcards, chat and history for one document |

## 9. Security

- Passwords are stored only as salted hashes (Werkzeug).
- Sessions use a signed cookie, and every request that changes data needs a valid CSRF token.
- Sign-in, registration and password reset endpoints are rate limited.
- Password reset tokens are stored hashed, can be used once and expire after 30 minutes.
- Every course, document, quiz and chat query is filtered by the logged-in user, so users cannot read each other's data.
- Uploads are limited by file type and size (16 MB), and text from users, files and the AI is shown in the pages as plain text.
- Secrets are kept in `.env`, which is not committed.

## 10. Testing

- **API testing:** all main endpoints were tested with Postman. The exported collection is in `postman/` and can be imported into Postman. Start the app, log in first, and send the CSRF token in the `X-CSRFToken` header for requests that change data.
- **AI module:** the AI service has its own tests and a live evaluation against Gemini (29 of 30 checks passed in the latest run).
- **Interface:** pages were checked on desktop, tablet and mobile screen sizes using the browser developer tools.

## 11. Team

**Team:** CSE4104-7A-T04 | **Section:** 7A

| Name | Student ID | Role |
|---|---|---|
| Md. Ashikur Reza | 11230321219 | Team Leader & Backend Developer |
| Md. Tareq Imroj | 11230321233 | AI Integration & Testing |
| Imtiaj Ahmed Sami | 11230321217 | QA & Documentation |
| Peter Pranto Sarkar | 11240121668 | Frontend Development |

## 12. Development Status

**Current phase:** Backend, AI features and frontend are built and connected; final polish, testing and deployment remain.

- [x] Project planning, SRS and system design
- [x] UI/UX design and frontend pages
- [x] Authentication (register, login, logout)
- [x] Password reset and account settings endpoints
- [x] Courses and multi-file upload with text extraction
- [x] AI summary, quiz, flashcards and chat
- [x] Quiz submission, scoring, history and performance endpoints
- [x] Frontend and backend integration
- [ ] Visual polish and final testing
- [ ] Deployment

## 13. Future Enhancements

- Weak-topic tracker and "explain it differently" (simpler, with an example, in Bangla).
- OCR support for scanned PDFs.
- Audio lecture upload and transcription.
- Personalised study recommendations and revision scheduling.
- Switching the database to Supabase PostgreSQL.

---

**Lecture AI – Smart Academic Intelligence**
CSE 4104 – Software Development III | CSE4104-7A-T04 | Section 7A

Repository: https://github.com/Fuad2025/Lecture-AI
