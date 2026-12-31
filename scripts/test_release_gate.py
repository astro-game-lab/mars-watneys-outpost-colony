import unittest
from release_gate import verify

SHA = "a" * 40
ID = 1515925111
ENV = dict(GITHUB_REPOSITORY="astro-game-lab/mars-watneys-outpost-colony",
           GITHUB_REPOSITORY_ID=str(ID), GITHUB_SHA=SHA, EXPECTED_SHA=SHA,
           GITHUB_REF="refs/heads/main", GITHUB_EVENT_NAME="workflow_dispatch")


def check(change=None, focused="push", **env):
    def get(path):
        if not path:
            return dict(id=ID, full_name=ENV["GITHUB_REPOSITORY"], visibility="public", private=False, fork=False)
        if path.startswith("git/"):
            return {"object": {"sha": SHA}}
        if path.startswith("actions/runs/"):
            name = "check" if "/1/attempts/" in path else "qualification"
            jobs = [dict(name=name, conclusion="success", head_sha=SHA)]
            if name == "check":
                jobs.append(dict(name="public-vp-browser", conclusion="skipped", head_sha=SHA))
            return dict(total_count=len(jobs), jobs=jobs)
        file = path.split("/")[2]
        num = 1 if file == "check.yml" else 2
        if "?" not in path:
            return dict(state="active", path=".github/workflows/" + file, id=num)
        event = focused if num == 1 else "workflow_dispatch"
        if f"&event={event}&" not in path:
            return dict(workflow_runs=[])
        return dict(workflow_runs=[dict(workflow_id=num, id=num, event=event, repository=dict(id=ID),
            head_repository=dict(id=ID), head_sha=SHA, head_branch="main", status="completed",
            conclusion="success", run_attempt=1)])
    def api(path):
        result = get(path)
        if change:
            change(path, result)
        return result
    verify(ENV | env, api)


class Gate(unittest.TestCase):
    def test_valid(self):
        check()

    def test_manual_focused(self):
        check(focused="workflow_dispatch")

    def test_skipped_private_push_then_manual(self):
        check(lambda p,d: "event=push" in p and d.update(workflow_runs=[dict(conclusion="skipped")]),
              focused="workflow_dispatch")

    def test_public_identity(self):
        for field, value in dict(private=True, visibility="private", fork=True, id=1, full_name="other").items():
            with self.subTest(field=field), self.assertRaises(ValueError):
                check(lambda p,d: not p and d.update({field:value}))

    def test_manual_fork_and_missing_qualification(self):
        for key in ["head_repository", "repository"]:
            with self.assertRaises(ValueError):
                check(lambda p,d: "check.yml/runs" in p and d["workflow_runs"] and d["workflow_runs"][0].update({key:dict(id=0)}),
                      focused="workflow_dispatch")
        with self.assertRaises(ValueError):
            check(lambda p,d: "qualify.yml/runs" in p and d.update(workflow_runs=[]), focused="workflow_dispatch")

    def test_context(self):
        for key in ENV:
            with self.subTest(key=key), self.assertRaises(ValueError):
                check(**{key: "0"})

    def test_evidence(self):
        for file in ["check.yml", "qualify.yml"]:
            for field, value in dict(workflow_id=42, event="pull_request", head_repository=dict(id=0),
                                     head_sha="b"*40, head_branch="other", status="queued", conclusion="failure").items():
                with self.subTest(file=file, field=field), self.assertRaises(ValueError):
                    check(lambda p, d: file in p and "?" in p and d["workflow_runs"] and d["workflow_runs"][0].update({field:value}))
        for change in [
            lambda p,d: "object" in d and d["object"].update(sha="b"*40),
            lambda p,d: "jobs" in d and d["jobs"][0].update(conclusion="skipped"),
            lambda p,d: "jobs" in d and d["jobs"][0].update(name="other"),
            lambda p,d: "?" in p and d.update(workflow_runs=[]),
            lambda p,d: "state" in d and d.update(state="disabled_manually"),
        ]:
            with self.assertRaises(ValueError):
                check(change)


if __name__ == "__main__":
    unittest.main()
