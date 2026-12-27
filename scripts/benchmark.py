"""Time local HTTP reads using one newly seeded synthetic workspace."""

import argparse
import statistics
import time

import httpx


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8765")
    parser.add_argument("--runs", type=int, default=100)
    args = parser.parse_args()
    if args.runs < 20:
        parser.error("Use at least 20 requests")
    with httpx.Client(base_url=args.url, trust_env=False) as c:
        c.get("/").raise_for_status()
        c.post(
            "/api/v1/demo/runs", headers={"X-CSRFToken": c.cookies["csrftoken"]}
        ).raise_for_status()
        timings = []
        for i in range(args.runs + 5):
            start = time.perf_counter()
            data = c.get("/api/v1/outcomes").raise_for_status().json()
            if len(data["rows"]) != 15:
                raise RuntimeError("Unexpected fixture count")
            if i >= 5:
                timings.append(1000 * (time.perf_counter() - start))
        print(
            f"{len(timings)} inbox requests · median {statistics.median(timings):.2f} ms · p95 {statistics.quantiles(timings, n=100, method='inclusive')[94]:.2f} ms"
        )


if __name__ == "__main__":
    main()
