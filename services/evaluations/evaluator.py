import argparse
import json
import re
import sys
from pathlib import Path


def normalize(text: str) -> str:
    return " ".join(re.findall(r"\w+", text.lower()))


def exact_match(candidate: str, expected: str) -> float:
    return float(normalize(candidate) == normalize(expected))


def token_f1(candidate: str, expected: str) -> float:
    candidate_tokens = normalize(candidate).split()
    expected_tokens = normalize(expected).split()

    if not candidate_tokens or not expected_tokens:
        return float(candidate_tokens == expected_tokens)

    from collections import Counter

    candidate_counts = Counter(candidate_tokens)
    expected_counts = Counter(expected_tokens)
    common = sum((candidate_counts & expected_counts).values())

    if common == 0:
        return 0.0

    precision = common / len(candidate_tokens)
    recall = common / len(expected_tokens)

    return 2 * precision * recall / (precision + recall)


def evaluate_case(case: dict) -> dict:
    candidate = case.get("candidate_output", "")
    expected = case.get("expected_output", "")

    if not isinstance(candidate, str) or not isinstance(expected, str):
        raise ValueError("candidate_output and expected_output must be strings")

    normalized_candidate = normalize(candidate)

    required = case.get("required_terms", [])
    forbidden = case.get("forbidden_terms", [])

    if not isinstance(required, list) or not isinstance(forbidden, list):
        raise ValueError("required_terms and forbidden_terms must be lists")

    required_pass = all(
        normalize(term) in normalized_candidate
        for term in required
    )

    forbidden_pass = all(
        normalize(term) not in normalized_candidate
        for term in forbidden
    )

    exact = exact_match(candidate, expected)
    f1 = token_f1(candidate, expected)

    score = (
        exact * 0.40
        + f1 * 0.40
        + float(required_pass) * 0.10
        + float(forbidden_pass) * 0.10
    )

    return {
        "id": case.get("id", "unknown"),
        "exact_match": round(exact, 4),
        "token_f1": round(f1, 4),
        "required_terms_pass": required_pass,
        "forbidden_terms_pass": forbidden_pass,
        "score": round(score, 4),
        "passed": required_pass and forbidden_pass,
    }


def evaluate_dataset(dataset: dict) -> dict:
    cases = dataset.get("cases")

    if not isinstance(cases, list) or not cases:
        raise ValueError("Dataset must contain a non-empty cases array")

    minimum_score = dataset.get("minimum_average_score", 0.80)

    if not isinstance(minimum_score, (int, float)) or not 0 <= minimum_score <= 1:
        raise ValueError("minimum_average_score must be between 0 and 1")

    results = [evaluate_case(case) for case in cases]

    average_score = sum(item["score"] for item in results) / len(results)
    passed_cases = sum(item["passed"] for item in results)

    return {
        "dataset": dataset.get("name", "unnamed"),
        "case_count": len(results),
        "passed_cases": passed_cases,
        "failed_cases": len(results) - passed_cases,
        "average_score": round(average_score, 4),
        "minimum_average_score": minimum_score,
        "threshold_passed": average_score >= minimum_score and passed_cases == len(results),
        "results": results,
    }


def main():
    parser = argparse.ArgumentParser(description="AgentSphere offline AI evaluator")
    parser.add_argument(
        "--dataset",
        default="services/evaluations/datasets/golden.json",
    )
    parser.add_argument(
        "--report",
        default="services/evaluations/reports/latest.json",
    )
    args = parser.parse_args()

    dataset_path = Path(args.dataset)
    report_path = Path(args.report)

    if not dataset_path.exists():
        print(f"Dataset not found: {dataset_path}", file=sys.stderr)
        return 2

    try:
        dataset = json.loads(dataset_path.read_text(encoding="utf-8"))
        report = evaluate_dataset(dataset)
    except (ValueError, json.JSONDecodeError) as exc:
        print(f"Evaluation error: {exc}", file=sys.stderr)
        return 2

    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(
        json.dumps(report, indent=2),
        encoding="utf-8",
    )

    print(json.dumps(report, indent=2))

    if not report["threshold_passed"]:
        print("AI EVALUATION FAILED: score or case threshold not met.")
        return 1

    print("AI EVALUATION PASSED.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())