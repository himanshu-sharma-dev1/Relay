import { useRef, useState } from "react";
import { ArrowUpRight, BookOpen, X } from "lucide-react";
import { apps, appUrl, type Kind } from "../examples/contract";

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
        "Open FD-356 and look for No refund commitment. Run routing graph. Billing is a suggestion, not permission to refund.",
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
} as const;

export function Guide() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [kind, select] = useState<Kind>("invoice");
  const item = lessons[kind];
  return (
    <>
      <button
        className="guide-open"
        onClick={() => dialog.current?.showModal()}
      >
        <BookOpen size={15} /> Guided demos
      </button>
      <dialog ref={dialog} className="demo-guide" aria-labelledby="lesson-name">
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
          {(Object.keys(lessons) as Kind[]).map((k) => (
            <button key={k} aria-pressed={kind === k} onClick={() => select(k)}>
              {apps[k].short}
            </button>
          ))}
        </nav>
        <h2 id="lesson-name">{item.title}</h2>
        <p>{item.intro}</p>
        <ol>
          {item.steps.map(([title, detail]) => (
            <li key={title}>
              <strong>{title}</strong>
              <p>{detail}</p>
            </li>
          ))}
        </ol>
        <footer>
          <small>Scripted AI · Local records persist between visits</small>
          <a href={appUrl(kind, item.id)} target="_blank" rel="noreferrer">
            Open {item.id} <ArrowUpRight />
          </a>
        </footer>
      </dialog>
    </>
  );
}
