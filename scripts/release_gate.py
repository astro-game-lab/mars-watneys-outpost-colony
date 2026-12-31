"""Read only GitHub metadata. Never download qualification artifacts."""
import json
import os
import re
import subprocess


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def verify(env, get):
    repo, sha = env["GITHUB_REPOSITORY"], env["GITHUB_SHA"]
    identity = int(env["GITHUB_REPOSITORY_ID"])
    require(repo == "astro-game-lab/mars-watneys-outpost-colony" and identity == 1515925111, "wrong repository")
    require(env["GITHUB_REF"] == "refs/heads/main" and env["GITHUB_EVENT_NAME"] == "workflow_dispatch", "manual main only")
    require(re.fullmatch("[0-9a-f]{40}", sha) and sha == env["EXPECTED_SHA"], "wrong SHA")
    metadata = get("")
    require(metadata["id"] == identity and metadata["full_name"] == repo
            and metadata["visibility"] == "public" and metadata["private"] is False
            and metadata["fork"] is False, "expected original public repository")
    for file, events, job in [("check.yml", ("push", "workflow_dispatch"), "check"),
                              ("qualify.yml", ("workflow_dispatch",), "qualification")]:
        path = "actions/workflows/" + file
        workflow = get(path)
        require(workflow["state"] == "active" and workflow["path"] == ".github/workflows/" + file, "wrong workflow")
        for event in events:
            runs = get(f"{path}/runs?branch=main&event={event}&head_sha={sha}&per_page=1")["workflow_runs"]
            if not runs or runs[0]["conclusion"] != "success":
                continue
            run = runs[0]
            require(run["workflow_id"] == workflow["id"] and run["event"] == event
                    and run["repository"]["id"] == run["head_repository"]["id"] == identity
                    and run["head_sha"] == sha and run["head_branch"] == "main"
                    and run["status"] == "completed" and run["conclusion"] == "success", "invalid run")
            jobs = get(f"actions/runs/{run['id']}/attempts/{run['run_attempt']}/jobs")
            expected = {job: "success"}
            if file == "check.yml":
                expected["public-vp-browser"] = "skipped"  # PR-only; full browser checks run in qualify.yml
            require(jobs["total_count"] == len(jobs["jobs"]) == len(expected), "unexpected jobs")
            require({j["name"]: j["conclusion"] for j in jobs["jobs"]} == expected, "unexpected job outcomes")
            require(all(j["head_sha"] == sha for j in jobs["jobs"]), "wrong job SHA")
            result = next(j for j in jobs["jobs"] if j["name"] == job)
            if result["conclusion"] != "success":
                continue
            require(result["name"] == job and result["head_sha"] == sha, "wrong job")
            print(file, event, run["id"], run["run_attempt"], sha)
            break
        else:
            raise ValueError("no passing main run for " + file)
    require(get("git/ref/heads/main")["object"]["sha"] == sha, "main moved")


if __name__ == "__main__":
    def api(path):
        endpoint = "repos/" + os.environ["GITHUB_REPOSITORY"] + ("/" + path if path else "")
        return json.loads(subprocess.check_output(["gh", "api", endpoint]))
    verify(os.environ, api)
