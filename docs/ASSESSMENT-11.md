# Assessment 11 — AI CI/CD and Evaluations

## Implemented

- GitHub Actions quality workflow.
- Node.js typecheck, test and production build jobs.
- Python document pipeline test job.
- Python inference test job.
- Python worker test job.
- Offline AI golden evaluation framework.
- Evaluation unit tests.
- JSON evaluation report generation.
- CI artifact upload for evaluation reports.

## Evaluation metrics

The evaluator calculates:

- Exact match.
- Token-level F1.
- Required-term checks.
- Forbidden-term checks.
- Weighted case score.
- Dataset average score.
- Configurable minimum average threshold.

## Current evaluation dataset

The initial golden dataset contains five deterministic fixture cases:
knowledge, retrieval, safety, API and governance.

Important limitation:
The fixture candidate outputs are predetermined expected outputs.
They validate evaluator execution and scoring behavior, not live model
quality, retrieval relevance, or production safety.

## CI limitations

- GitHub Actions execution requires pushing the repository to a configured remote.
- Branch protection is not verified.
- The evaluation is offline and does not call paid external AI providers.
- Lexical safety checks are not a complete safety classifier.
- The Node CI job generates Prisma Client with a placeholder DATABASE_URL.
  It does not provision a PostgreSQL database.

## Verification

Local test and build results must be recorded after execution.
Do not treat this assessment as complete solely because the evaluator
fixture dataset passes.
