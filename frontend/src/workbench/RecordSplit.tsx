import {
  Children,
  useEffect,
  useRef,
  type MouseEvent,
  type ReactNode,
} from "react";
import { ArrowUp } from "lucide-react";

/** A bounded picker next to the active record. Moving between records must
 * bring the new detail back into view without moving focus on polling. */
export default function RecordSplit({
  children,
  label,
  className = "",
  active,
}: {
  children: ReactNode;
  label: string;
  className?: string;
  active?: string | number;
}) {
  const root = useRef<HTMLDivElement>(null),
    pane = useRef<HTMLDivElement>(null);
  const [list, ...detail] = Children.toArray(children);
  // For direct links there is no initiating click. Bring the requested
  // record into view once, without moving the reader during live refresh.
  useEffect(() => {
    if (!active) return;
    const frame = requestAnimationFrame(() => {
      const target = pane.current;
      if (!target) return;
      const bounds = target.getBoundingClientRect();
      if (
        window.matchMedia("(max-width: 759px)").matches ||
        bounds.top > window.innerHeight * 0.55 ||
        bounds.top < 0
      ) {
        target.scrollIntoView({ block: "start", behavior: "instant" });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);
  function reveal(event: MouseEvent) {
    if (!(event.target instanceof Element)) return;
    const action = event.target.closest(
      "aside .wb-list > button, aside.wb-list > button, aside .ob-bars button, aside .wb-list > article button, aside button[data-open]",
    );
    if (!action || action.closest(".wb-layout") !== root.current) return;
    requestAnimationFrame(() => {
      const target = pane.current;
      if (!target) return;
      const section = target
        .closest(".workspace-page")
        ?.getBoundingClientRect();
      const y = target.getBoundingClientRect().top - (section?.top ?? 0);
      if (y < 0 || y > Math.max(185, window.innerHeight * 0.34)) {
        target.scrollIntoView({ block: "start", behavior: "instant" });
      }
      if (window.matchMedia("(max-width: 759px)").matches)
        target.focus({ preventScroll: true });
    });
  }
  function back() {
    const selected = root.current?.querySelector<HTMLButtonElement>(
      "aside .wb-list > button[aria-pressed=true],aside.wb-list > button[aria-pressed=true],aside button",
    );
    root.current?.scrollIntoView({ block: "start" });
    selected?.focus({ preventScroll: true });
  }
  return (
    <div
      className={"wb-layout record-split " + className}
      ref={root}
      onClick={reveal}
    >
      {list}
      <div
        className="split-detail"
        ref={pane}
        tabIndex={-1}
        role="region"
        aria-label={label + " details"}
      >
        <button className="split-back" onClick={back}>
          <ArrowUp />
          Back to {label}
        </button>
        {detail}
      </div>
    </div>
  );
}
