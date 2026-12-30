import { CaptureReview } from "./CaptureReview";
import { useRef, useState } from "react";
import { ArrowUpRight, BookOpen, Film, X } from "lucide-react";
import {
  lessons,
  label,
  destination,
  video,
  canReview,
  type Lesson,
} from "./lessons";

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
            <button
              key={k}
              aria-pressed={kind === k}
              onClick={() => {
                if (!canReview(k)) review(false);
                select(k);
              }}
            >
              {label(k)}
            </button>
          ))}
        </nav>
        <div className="guide-heading">
          <h2 id="lesson-name">{item.title}</h2>
          {canReview(kind) && (
            <button onClick={() => review(!reviewing)}>
              {reviewing ? "Back to steps" : "Recheck Gemini runs"}
            </button>
          )}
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
            href={video(kind)}
            target="_blank"
            rel="noreferrer"
            aria-label={"Download " + label(kind) + " video"}
          >
            <Film size={15} /> Video
          </a>
          <a href={destination(kind)} target="_blank" rel="noreferrer">
            Open {item.id} <ArrowUpRight />
          </a>
        </footer>
      </dialog>
    </>
  );
}
