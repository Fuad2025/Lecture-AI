# Lecture AI v2 — AI Integration handover

Files:
- `ai/ai_service.py`
- `ai/__init__.py`
- `tests/ai/test_ai_service.py`

## Model
Default: `gemini-3.1-flash-lite`. This is the model that succeeded in Tareq's earlier live Summary and Quiz tests. It should replace the inconsistent `gemini-2.5-flash` value in `.env.example` after Ashikur agrees. Do not put API keys in this package or commit `.env`.

## Environment
- `GEMINI_API_KEY` (required)
- `GEMINI_MODEL` (optional; defaults to `gemini-3.1-flash-lite`)
- `MAX_QUIZ_TEXT_CHARS` (optional; defaults to `100000`)
- `MAX_CHAT_TEXT_CHARS` (optional; defaults to `100000`)

## Functions
- `generate_summary(text)`
- `generate_quiz(text, num_questions=5, difficulty="medium")`
- `units_to_prompt_text(units, max_chars)`
- `generate_flashcards(units, num_cards)`
- `answer_question(units, history, question)`

`answer_question` returns `answer`, `found`, `sources`, `truncated`, and `covered_through`.
`generate_flashcards` returns `front`, `back`, and `source` for each card.

## Run tests
From the project root, with dependencies installed:

```powershell
python -m unittest discover -s tests/ai -v
```

These tests mock the Gemini call. They do not consume API quota.

## Important notes for reviewer
- Summary keeps its existing chunking/combine approach.
- Quiz keeps the same public signature and question structure; its maximum text size is now configurable.
- Provider errors are classified using numeric status attributes (`code` / `status_code`), not by searching exception message text.
- This implementation has not been tested against Ashikur's live backend extraction or a live Gemini API in this generated package.
