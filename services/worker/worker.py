import asyncio
import json
import logging
import os
import signal
from datetime import datetime, timezone
from typing import Any, Callable

import redis.asyncio as redis

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO"),
    format="%(asctime)s %(levelname)s %(message)s",
)

logger = logging.getLogger("agentsphere-worker")

REDIS_URL = os.getenv("REDIS_URL", "redis://redis:6379/0")

QUEUE_NAME = os.getenv("WORKER_QUEUE", "agentsphere:jobs")
COMPLETED_QUEUE = os.getenv(
    "WORKER_COMPLETED_QUEUE",
    "agentsphere:jobs:completed",
)
FAILED_QUEUE = os.getenv(
    "WORKER_FAILED_QUEUE",
    "agentsphere:jobs:failed",
)

MAX_JOB_ATTEMPTS = max(1, int(os.getenv("WORKER_MAX_ATTEMPTS", "3")))
RETRY_BASE_DELAY = max(0.0, float(os.getenv("WORKER_RETRY_BASE_DELAY", "1")))


def process_job(job: dict[str, Any]) -> dict[str, Any]:
    """Validate and process supported infrastructure jobs."""

    if not isinstance(job, dict):
        raise ValueError("Job must be a JSON object")

    job_id = job.get("id")
    job_type = job.get("type")

    if not isinstance(job_id, str) or not job_id.strip():
        raise ValueError("Job id is required")

    if job_type != "ping":
        raise ValueError(f"Unsupported job type: {job_type}")

    return {
        "id": job_id,
        "status": "completed",
        "result": {
            "message": "Background worker processed the job successfully"
        },
        "completedAt": datetime.now(timezone.utc).isoformat(),
    }


async def process_with_retry(
    job: dict[str, Any],
    processor: Callable[[dict[str, Any]], dict[str, Any]] = process_job,
    max_attempts: int = MAX_JOB_ATTEMPTS,
    retry_delay: float = RETRY_BASE_DELAY,
) -> dict[str, Any]:
    """Retry unexpected processing failures with exponential backoff.

    Invalid jobs are permanent failures and are never retried.
    """

    if max_attempts < 1:
        raise ValueError("max_attempts must be at least 1")

    for attempt in range(1, max_attempts + 1):
        try:
            return processor(job)

        except (ValueError, TypeError):
            raise

        except Exception:
            if attempt >= max_attempts:
                raise

            delay = retry_delay * (2 ** (attempt - 1))

            logger.warning(
                "Job processing attempt %s/%s failed; retrying in %.2fs",
                attempt,
                max_attempts,
                delay,
                exc_info=True,
            )

            await asyncio.sleep(delay)

    raise RuntimeError("Job retry loop exited unexpectedly")


async def run_worker() -> None:
    client = redis.from_url(
        REDIS_URL,
        decode_responses=True,
        socket_connect_timeout=5,
        socket_timeout=10,
        health_check_interval=30,
    )

    await client.ping()

    logger.info("Worker connected to Redis")
    logger.info("Listening on queue: %s", QUEUE_NAME)

    stopping = asyncio.Event()
    loop = asyncio.get_running_loop()

    for sig in (signal.SIGTERM, signal.SIGINT):
        try:
            loop.add_signal_handler(sig, stopping.set)
        except (NotImplementedError, RuntimeError):
            pass

    try:
        while not stopping.is_set():
            try:
                item = await client.brpop(QUEUE_NAME, timeout=3)

                if item is None:
                    continue

                _, raw_job = item

                try:
                    job = json.loads(raw_job)

                    if not isinstance(job, dict):
                        raise ValueError("Job must be a JSON object")

                    result = await process_with_retry(job)

                    await client.rpush(
                        COMPLETED_QUEUE,
                        json.dumps(result),
                    )

                    logger.info("Completed job id=%s", result["id"])

                except Exception as exc:
                    failure = {
                        "error": str(exc),
                        "payload": raw_job[:4000],
                        "failedAt": datetime.now(timezone.utc).isoformat(),
                        "attempts": MAX_JOB_ATTEMPTS,
                    }

                    await client.rpush(
                        FAILED_QUEUE,
                        json.dumps(failure),
                    )

                    logger.warning("Job moved to failed queue: %s", exc)

            except redis.RedisError:
                logger.exception("Redis operation failed")
                await asyncio.sleep(3)

    finally:
        await client.aclose()
        logger.info("Worker stopped")


if __name__ == "__main__":
    asyncio.run(run_worker())
