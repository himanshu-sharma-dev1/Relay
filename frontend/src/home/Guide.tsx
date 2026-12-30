import { CaptureReview } from "./CaptureReview";
import { useRef, useState } from "react";
import { ArrowUpRight, BookOpen, X } from "lucide-react";
import { apps, appUrl } from "../examples/contract";

const lessons = {
  invoice: {
    title: "Would you pay $275?",
    id: "IV-275",
    intro:
      "A perfect extraction can preserve a mistake. Compare the numbers before approving the draft.",
    steps: [
      [
        "Find the $50 gap",
        "Open IV-275. Expand Judge 5. The source says $215 plus $10 tax, but the printed total says $275.",
      ],
      [
        "Fix the fictional source",
        "Choose Revise. Change only Total 275.00 to Total 225.00. Save revision and extract fields again.",
      ],
      [
        "Approve version 2",
        "Choose Review in Relay, inspect the current source, add a note and approve the return.",
      ],
      [
        "Prove delivery",
        "Back in the ledger, refresh from Relay and collect the approved draft. Recheck the destination. Only version 2 should have a receipt.",
      ],
    ],
  },
  support: {
    title: "Can a bot promise a refund?",
    id: "FD-356",
    intro:
      "Fix a risky answer on the same ticket before you trust a new prompt.",
    steps: [
      [
        "Read the failed rule",
        "Open FD-356 and look for No refund commitment. Run routing graph. Billing can review the request. The draft stays held.",
      ],
      [
        "Compare one change",
        "Choose Compare a prompt fix, Use example fix, Inspect comparison and Run candidate. Check the corrected rule.",
      ],
      [
        "Keep the original",
        "The candidate is a separate test. Return to the app. The original ticket should still be held.",
      ],
      [
        "Verify a different reply",
        "Select FD-418 and draft a reply. Review in Relay, inspect the source, add a note and approve. Refresh and collect in the app. Nothing is emailed.",
      ],
    ],
  },
  devops: {
    title: "Did a rerun fix the cause?",
    id: "demo-86081-1",
    intro: "Separate an observed failure from a guess about why it happened.",
    steps: [
      [
        "Compare attempts",
        "Open build 81 and compare attempt 2. The commit stayed the same. The result changed.",
      ],
      [
        "Look for missing evidence",
        "Open 82. The missing job evidence keeps the report on hold.",
      ],
      [
        "Review a complete run",
        "Select 83, analyze the build and choose Review in Relay. Inspect the source, add a note and approve the report.",
      ],
      [
        "Read it back",
        "Refresh from Relay and collect the report. Recheck the destination. This archives a diagnosis without rerunning any jobs.",
      ],
    ],
  },
  connect: {
    id: "Developer hub",
    title: "Connect a new app",
    intro:
      "Practice uses scripted replies. For real model calls, repeat these steps in the private workspace with hosted Gemini configured.",
    steps: [
      [
        "Choose an agent",
        "Publish a text agent in Agent studio or use the published Parcel support agent in Practice.",
      ],
      [
        "Register the caller",
        "Open Developer hub and register Parcel Desk in the test environment. Get the Python or Node starter kit.",
      ],
      [
        "Keep the key on the server",
        "Create an invocation key for the published version. Use RELAY_CLIENT_KEY in your local client. Never paste a Gemini key into this client.",
      ],
      [
        "Run once and read back",
        "Open Integration guide and download the n8n workflow. Configure Header Auth on both nodes. Run manually and inspect Client requests for a receipt read.",
      ],
    ],
  },
} as const;
type Lesson = keyof typeof lessons;

export function Guide() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [kind, select] = useState<Lesson>("invoice");
  const item = lessons[kind];
  const [reviewing, review] = useState(false);
  return (
    <>
      <button
        className="guide-open"
        onClick={() => dialog.current?.showModal()}
      >
        <BookOpen size={15} /> Guided demos
      </button>
      <dialog
        ref={dialog}
        className={reviewing ? "demo-guide reviewing" : "demo-guide"}
        onClose={() => review(false)}
        aria-labelledby="lesson-name"
      >
        <header>
          <b>Relay / Practice</b>
          <button
            aria-label="Close guide"
            onClick={() => dialog.current?.close()}
          >
            <X size={17} />
          </button>
        </header>
        <nav aria-label="Choose an example">
          {(Object.keys(lessons) as Lesson[]).map((k) => (
            <button key={k} aria-pressed={kind === k} onClick={() => select(k)}>
              {k === "connect" ? "Connect" : apps[k].short}
            </button>
          ))}
        </nav>
        <div className="guide-heading">
          <h2 id="lesson-name">{item.title}</h2>
          <button onClick={() => review(!reviewing)}>
            {reviewing ? "Back to steps" : "Recheck Gemini runs"}
          </button>
        </div>
        {reviewing ? (
          <CaptureReview lesson={kind} key={kind} />
        ) : (
          <>
            <p>{item.intro}</p>
            {kind === "invoice" && (
              <a
                className="invoice-review-link"
                href="/examples/invoice-review"
                target="_blank"
                rel="noreferrer"
              >
                Try 20 invoice cases <ArrowUpRight size={15} />
              </a>
            )}
            <ol>
              {item.steps.map(([title, detail]) => (
                <li key={title}>
                  <strong>{title}</strong>
                  <p>{detail}</p>
                </li>
              ))}
            </ol>
          </>
        )}
        <footer>
          <small>
            {location.port === "11655"
              ? "Temporary data · Cleared on exit"
              : "Local data · Persists between visits"}
          </small>
          <a
            href={
              kind === "connect" ? "/?view=developer" : appUrl(kind, item.id)
            }
            target="_blank"
            rel="noreferrer"
          >
            Open {item.id} <ArrowUpRight />
          </a>
        </footer>
      </dialog>
    </>
  );
}
