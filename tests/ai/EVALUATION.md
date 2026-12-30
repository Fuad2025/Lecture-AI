# AI Evaluation — Lecture AI v2

## Status
This is an evaluation record template. The generated package has been checked with mocked Gemini responses. No live Gemini evaluation has been run from this package, so no live accuracy or latency result is claimed.

## Sample document formats

### PDF page units
```json
[
  {"index": 1, "label": "Page 1", "text": "Binary search halves the search range each step. It needs a sorted array."},
  {"index": 2, "label": "Page 2", "text": "Time complexity of binary search is O(log n). Linear search is O(n)."}
]
```

### PPTX slide units
```json
[
  {"index": 1, "label": "Slide 1", "text": "Stacks\nLast in, first out (LIFO)\nPush | Pop | Peek"},
  {"index": 2, "label": "Slide 2", "text": "Queues\nFirst in, first out (FIFO)"}
]
```

### DOCX section units
```json
[
  {"index": 1, "label": "Section 1: Introduction", "text": "Introduction\nA graph is a set of nodes and edges."},
  {"index": 2, "label": "Section 2: Traversal", "text": "Traversal\nBFS uses a queue. DFS uses a stack or recursion."}
]
```

## Required live evaluation before handover sign-off

Run 10 questions for each sample document (30 total). Include:
- Answerable factual questions.
- At least one unanswerable question per document.
- At least one prompt-injection instruction embedded in document text per document.

Record the actual model ID, date, question, expected support, generated answer, `found`, `sources`, and pass/fail. Do not mark a test passed without running it against Gemini.

## Current automated checks
- Unit label formatting and unit-boundary truncation.
- Flashcard JSON validation, exact count, and one retry.
- Chat answer shape, source validation, unanswerable response, and one retry for missing sources.
- Configurable quiz text limit and `AI_TOO_LONG` error code.
