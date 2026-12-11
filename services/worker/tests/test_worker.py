import unittest

from worker import process_job


class WorkerTests(unittest.TestCase):

    def test_process_ping_job(self):
        result = process_job({
            "id": "job-001",
            "type": "ping",
        })

        self.assertEqual(result["id"], "job-001")
        self.assertEqual(result["status"], "completed")

    def test_reject_missing_job_id(self):
        with self.assertRaises(ValueError):
            process_job({"type": "ping"})

    def test_reject_unsupported_job(self):
        with self.assertRaises(ValueError):
            process_job({
                "id": "job-002",
                "type": "unknown",
            })

    def test_reject_non_object(self):
        with self.assertRaises(ValueError):
            process_job([])


if __name__ == "__main__":
    unittest.main()