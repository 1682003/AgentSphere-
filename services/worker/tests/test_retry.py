import asyncio

import pytest

from worker import process_job, process_with_retry


def test_successful_job_does_not_need_retry():
    result = process_job({"id": "job-1", "type": "ping"})

    assert result["id"] == "job-1"
    assert result["status"] == "completed"


def test_invalid_job_is_not_retried():
    calls = 0

    def processor(job):
        nonlocal calls
        calls += 1
        raise ValueError("Invalid job")

    with pytest.raises(ValueError):
        asyncio.run(
            process_with_retry(
                {"id": "job-1"},
                processor=processor,
                max_attempts=3,
                retry_delay=0,
            )
        )

    assert calls == 1


def test_transient_failure_is_retried_and_succeeds():
    calls = 0

    def processor(job):
        nonlocal calls
        calls += 1

        if calls < 3:
            raise RuntimeError("Temporary failure")

        return {"id": job["id"], "status": "completed"}

    result = asyncio.run(
        process_with_retry(
            {"id": "job-2"},
            processor=processor,
            max_attempts=3,
            retry_delay=0,
        )
    )

    assert calls == 3
    assert result["status"] == "completed"


def test_retry_stops_after_maximum_attempts():
    calls = 0

    def processor(job):
        nonlocal calls
        calls += 1
        raise RuntimeError("Permanent processing failure")

    with pytest.raises(RuntimeError):
        asyncio.run(
            process_with_retry(
                {"id": "job-3"},
                processor=processor,
                max_attempts=3,
                retry_delay=0,
            )
        )

    assert calls == 3


def test_retry_rejects_zero_attempts():
    with pytest.raises(ValueError):
        asyncio.run(
            process_with_retry(
                {"id": "job-4"},
                max_attempts=0,
            )
        )
