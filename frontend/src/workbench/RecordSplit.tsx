import { Children, useRef, type MouseEvent, type ReactNode } from "react";
import { ArrowUp } from "lucide-react";

/** A bounded picker next to the active record. Moving between records must
 * bring the new detail back into view without moving focus on polling. */
export default function RecordSplit({
  children,
  label,
  className = "",
}: {
  children: ReactNode;
  label: string;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null),
    pane = useRef<HTMLDivElement>(null);
  const [list, ...detail] = Children.toArray(children);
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
