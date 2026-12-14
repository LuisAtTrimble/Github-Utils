import unittest
from threading import Barrier
from unittest.mock import Mock

from native.actions_jobs import LookupError, read_active_jobs


REQUEST = {"repository": "example-owner/example-repository", "login": "Example_User"}
ACTIONS = f"repos/{REQUEST['repository']}/actions"
RUNS = f"{ACTIONS}/runs?status=in_progress&per_page=20"
JOBS = f"{ACTIONS}/runs/201/jobs?filter=latest&per_page=100&page="


class ActiveJobsTest(unittest.TestCase):
    def test_find_only_in_progress_jobs_across_all_job_pages(self):
        complete = [{"id": job_id, "status": "completed"} for job_id in range(1, 101)]
        active = {"id": 301, "run_id": 201, "status": "in_progress",
                  "runner_name": "example-runner", "runner_id": 101, "labels": ["self-hosted"]}
        api = Mock(side_effect={
            "user": {"login": "example_user"},
            RUNS: {"total_count": 1, "workflow_runs": [{"id": 201}]},
            JOBS + "1": {"total_count": 101, "jobs": complete},
            JOBS + "2": {"total_count": 101, "jobs": [active]},
        }.__getitem__)
        self.assertEqual(read_active_jobs(REQUEST, api), [
            {"runnerId": "101", "runnerName": "example-runner", "runId": "201", "jobId": "301",
             "selfHosted": True}
        ])

    def test_skip_api_reads_on_account_mismatch_or_invalid_repository(self):
        api = Mock(return_value={"login": "another-user"})
        with self.assertRaisesRegex(LookupError, "different GitHub accounts"):
            read_active_jobs(REQUEST, api)
        api.assert_called_once_with("user")
        api.reset_mock()
        with self.assertRaisesRegex(LookupError, "Invalid GitHub repository"):
            read_active_jobs({**REQUEST, "repository": "example-owner/.."}, api)
        api.assert_not_called()

    def test_reads_different_runs_concurrently(self):
        both_started = Barrier(2, timeout=3)

        def api(endpoint):
            if endpoint == "user":
                return {"login": "example_user"}
            if endpoint == RUNS:
                return {"total_count": 2, "workflow_runs": [{"id": 201}, {"id": 202}]}
            run_id = int(endpoint.split("/runs/")[1].split("/")[0])
            both_started.wait()
            return {"total_count": 1, "jobs": [
                {"id": run_id + 100, "run_id": run_id, "status": "in_progress",
                 "runner_id": run_id - 100, "runner_name": "example-runner", "labels": ["self-hosted"]}
            ]}

        self.assertEqual({job["runId"] for job in read_active_jobs(REQUEST, api)}, {"201", "202"})

    def test_reject_incomplete_job_snapshot(self):
        api = Mock(side_effect={
            "user": {"login": "example_user"},
            RUNS: {"total_count": 1, "workflow_runs": [{"id": 201}]},
            JOBS + "1": {"total_count": 1, "jobs": []},
        }.__getitem__)
        with self.assertRaisesRegex(LookupError, "incomplete workflow job list"):
            read_active_jobs(REQUEST, api)
