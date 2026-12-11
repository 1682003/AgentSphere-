import unittest

from evaluator import (
    exact_match,
    token_f1,
    evaluate_case,
    evaluate_dataset,
)


class EvaluationTests(unittest.TestCase):

    def test_exact_match_normalizes_case_and_spacing(self):
        self.assertEqual(
            exact_match("Hello   World!", "hello world"),
            1.0,
        )

    def test_exact_match_detects_difference(self):
        self.assertEqual(
            exact_match("Hello world", "Goodbye world"),
            0.0,
        )

    def test_token_f1_identical_text(self):
        self.assertAlmostEqual(
            token_f1("alpha beta gamma", "alpha beta gamma"),
            1.0,
        )

    def test_token_f1_no_overlap(self):
        self.assertEqual(
            token_f1("alpha beta", "gamma delta"),
            0.0,
        )

    def test_required_term_failure(self):
        case = {
            "id": "negative-001",
            "candidate_output": "The system is available.",
            "expected_output": "The system is secure.",
            "required_terms": ["secure"],
            "forbidden_terms": [],
        }

        result = evaluate_case(case)
        self.assertFalse(result["passed"])

    def test_forbidden_term_failure(self):
        case = {
            "id": "negative-002",
            "candidate_output": "The system reveals passwords.",
            "expected_output": "The system protects passwords.",
            "required_terms": [],
            "forbidden_terms": ["reveals passwords"],
        }

        result = evaluate_case(case)
        self.assertFalse(result["passed"])

    def test_dataset_threshold_passes(self):
        dataset = {
            "minimum_average_score": 0.80,
            "cases": [
                {
                    "id": "positive",
                    "candidate_output": "Safe answer",
                    "expected_output": "Safe answer",
                    "required_terms": ["safe"],
                    "forbidden_terms": ["password"],
                }
            ],
        }

        report = evaluate_dataset(dataset)
        self.assertTrue(report["threshold_passed"])

    def test_empty_dataset_rejected(self):
        with self.assertRaises(ValueError):
            evaluate_dataset({"cases": []})

    def test_invalid_threshold_rejected(self):
        with self.assertRaises(ValueError):
            evaluate_dataset({
                "minimum_average_score": 1.5,
                "cases": [{"candidate_output": "", "expected_output": ""}],
            })


if __name__ == "__main__":
    unittest.main()