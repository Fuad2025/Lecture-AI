import json
import unittest
from unittest.mock import MagicMock, patch

from ai.ai_service import (
    AIServiceError,
    answer_question,
    generate_flashcards,
    generate_quiz,
    units_to_prompt_text,
)


SAMPLE_UNITS = [
    {"index": 1, "label": "Page 1", "text": "Binary search halves the search range each step. It needs a sorted array."},
    {"index": 2, "label": "Page 2", "text": "Time complexity of binary search is O(log n). Linear search is O(n)."},
]


def response_with(data):
    response = MagicMock()
    response.text = json.dumps(data)
    return response


class UnitPromptTests(unittest.TestCase):
    def test_formats_labels_and_text(self):
        text, truncated, covered = units_to_prompt_text(SAMPLE_UNITS, 1000)
        self.assertIn("=== [Page 1] ===", text)
        self.assertIn("=== [Page 2] ===", text)
        self.assertFalse(truncated)
        self.assertEqual(covered, "Page 2")

    def test_stops_at_unit_boundary(self):
        text, truncated, covered = units_to_prompt_text(SAMPLE_UNITS, 100)
        self.assertIn("=== [Page 1] ===", text)
        self.assertNotIn("=== [Page 2] ===", text)
        self.assertTrue(truncated)
        self.assertEqual(covered, "Page 1")


class FlashcardTests(unittest.TestCase):
    @patch("ai.ai_service._generate_json")
    def test_generates_flashcards(self, mock_generate):
        mock_generate.return_value = {
            "flashcards": [
                {"front": "What does binary search require?", "back": "A sorted array.", "source": "Page 1"},
                {"front": "What is its time complexity?", "back": "O(log n).", "source": "Page 2"},
            ]
        }
        result = generate_flashcards(SAMPLE_UNITS, 2)
        self.assertEqual(len(result), 2)
        self.assertEqual(result[0]["source"], "Page 1")

    @patch("ai.ai_service._generate_json")
    def test_retries_invalid_json_shape(self, mock_generate):
        mock_generate.side_effect = [
            {"wrong": []},
            {"flashcards": [
                {"front": "A", "back": "B", "source": "Page 1"}
            ]}
        ]
        result = generate_flashcards(SAMPLE_UNITS, 1)
        self.assertEqual(len(result), 1)
        self.assertEqual(mock_generate.call_count, 2)


class ChatTests(unittest.TestCase):
    @patch("ai.ai_service._generate_json")
    def test_answer_includes_coverage(self, mock_generate):
        mock_generate.return_value = {
            "answer": "It requires a sorted array.",
            "found": True,
            "sources": ["Page 1"]
        }
        result = answer_question(SAMPLE_UNITS, [], "What does binary search require?")
        self.assertTrue(result["found"])
        self.assertEqual(result["sources"], ["Page 1"])
        self.assertFalse(result["truncated"])
        self.assertEqual(result["covered_through"], "Page 2")

    @patch("ai.ai_service._generate_json")
    def test_retries_when_found_answer_has_no_source(self, mock_generate):
        mock_generate.side_effect = [
            {"answer": "It is O(log n).", "found": True, "sources": []},
            {"answer": "It is O(log n).", "found": True, "sources": ["Page 2"]},
        ]
        result = answer_question(SAMPLE_UNITS, [], "What is the time complexity?")
        self.assertEqual(result["sources"], ["Page 2"])
        self.assertEqual(mock_generate.call_count, 2)

    @patch("ai.ai_service._generate_json")
    def test_unanswerable_has_no_sources(self, mock_generate):
        mock_generate.return_value = {
            "answer": "The document does not provide that information.",
            "found": False,
            "sources": ["Page 1"]
        }
        result = answer_question(SAMPLE_UNITS, [], "Who invented binary search?")
        self.assertFalse(result["found"])
        self.assertEqual(result["sources"], [])


class ExistingQuizTests(unittest.TestCase):
    def test_quiz_text_limit_has_error_code(self):
        with patch("ai.ai_service.MAX_QUIZ_TEXT_CHARS", 3):
            with self.assertRaises(AIServiceError) as caught:
                generate_quiz("four")
        self.assertEqual(caught.exception.code, "AI_TOO_LONG")


class FormatSampleTests(unittest.TestCase):
    def test_pdf_pptx_docx_labels_are_preserved(self):
        samples = [
            [{"index": 1, "label": "Page 1", "text": "Binary search uses a sorted array."}],
            [{"index": 1, "label": "Slide 1", "text": "Stacks use LIFO."}],
            [{"index": 1, "label": "Section 1: Introduction", "text": "A graph has nodes and edges."}],
        ]
        expected_labels = ["Page 1", "Slide 1", "Section 1: Introduction"]
        for units, label in zip(samples, expected_labels):
            prompt_text, truncated, covered = units_to_prompt_text(units, 500)
            self.assertIn(f"=== [{label}] ===", prompt_text)
            self.assertEqual(covered, label)
            self.assertFalse(truncated)


if __name__ == "__main__":
    unittest.main()
