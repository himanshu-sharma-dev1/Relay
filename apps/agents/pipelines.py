"""Read stored GitHub metadata without downloading logs or making requests."""

from apps.builds.views import summary

from .evidence import result

BAD = {"failure", "timed_out", "startup_failure", "action_required"}


def build_link(b):
    return {
        "kind": "build",
        "id": b.pk,
        "watch": b.watch_id,
        "key": f"#{b.number}.{b.attempt} · {b.workflow}",
        "detail": b.conclusion or b.state,
    }


def absent():
    return result(
        "Build evidence",
        "No matching attempt. Connect or sync GitHub Actions in Build monitor and select a run.",
        0,
    )


def read_build(ctx):
    """Read the selected GitHub workflow attempt and its local review status."""
    b = ctx.build
    if not b:
        return absent()
    return result(
        "Workflow attempt",
        f"{b.workflow} #{b.number}.{b.attempt} on {b.branch} reported {b.conclusion or b.state}.",
        1,
        [build_link(b)],
        [
            ("SHA", b.sha[:8]),
            (
                "Runtime",
                str(summary(b)["duration"]) + "s"
                if b.state == "completed" and b.started
                else "Pending",
            ),
            ("Review", b.review),
        ],
        {"failure": b.conclusion in BAD, "hasJobs": bool(b.inspected)},
    )


def read_failures(ctx):
    """List recent failures and local reviews from saved GitHub Actions data."""
    if not ctx.watch:
        return absent()
    rows = ctx.watch.builds.filter(conclusion__in=BAD).order_by("-updated", "-attempt")
    count = rows.count()
    pending = rows.filter(review="new").count()
    return result(
        "Build failures",
        f"{count} recorded attempts failed in {ctx.watch.repo}. {pending} remain unreviewed.",
        count,
        [build_link(b) for b in rows[:6]],
        [("Unreviewed", pending), ("Recorded failures", count)],
        {"unreviewed": pending},
    )


def inspect_jobs(ctx):
    """Locate the first observed failing job and step in a recorded breakdown."""
    b = ctx.build
    if not b:
        return absent()
    broken = [job for job in b.jobs if job["conclusion"] in BAD]
    if broken:
        j = broken[0]
        step = next((s["name"] for s in j["steps"] if s["conclusion"] in BAD), None)
        problem = j["name"] + (" → " + step if step else "")
        text = f"First observed failure in #{b.number}.{b.attempt} · {problem}. Open the GitHub log to confirm why it failed."
    elif not b.inspected:
        text = f"Open #{b.number}.{b.attempt} in Build monitor and select Read jobs. There is no saved step evidence yet."
    else:
        text = f"None of the {len(b.jobs)} saved jobs for #{b.number}.{b.attempt} reports failure."
    return result("Step inspection", text, len(b.jobs), [build_link(b)])


def build_totals(ctx):
    """Measure completion, pass rate and active runs."""
    if not ctx.watch:
        return absent()
    builds = ctx.watch.builds
    total = builds.count()
    completed = builds.filter(state="completed").count()
    passed = builds.filter(conclusion="success").count()
    return result(
        "Build health",
        f"{passed} of {completed} completed attempts passed. {total - completed} were still active at last sync.",
        total,
        metrics=[("Completed", completed), ("Passed", passed), ("Active", total - completed)],
    )


def compare_runs(ctx):
    """Compare a recorded attempt with a recent successful run on the same branch."""
    b = ctx.build
    if not b:
        return absent()
    previous = (
        b.watch.builds.filter(branch=b.branch, workflow=b.workflow, conclusion="success")
        .exclude(pk=b.pk)
        .order_by("-updated")
        .first()
    )
    if not previous:
        return result(
            "Runtime comparison",
            "No other successful attempt of this workflow on the same branch is saved.",
            1,
            [build_link(b)],
        )
    a = summary(b)["duration"]
    z = summary(previous)["duration"]
    text = "Runtime is unavailable while a run is in progress."
    if a is not None and z is not None:
        text = f"#{b.number}.{b.attempt} took {a}s. Successful #{previous.number}.{previous.attempt} took {z}s on {previous.branch}. Different inputs may affect duration."
    return result("Runtime comparison", text, 2, [build_link(b), build_link(previous)])
