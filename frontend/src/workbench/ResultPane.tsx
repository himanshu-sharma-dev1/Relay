import { useLayoutEffect, useRef, type ReactNode } from "react";

/** Bring a user-requested result into the visible area once. */
export default function ResultPane({
  children,
  identity,
}: {
  children: ReactNode;
  identity: string | number;
}) {
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const panel = box.current;
    if (!panel) return;
    const frame = panel.closest(".workspace-page");
    if (!frame) return;
    const bounds = panel.getBoundingClientRect(),
      viewport = frame.getBoundingClientRect();
    if (bounds.top < viewport.top || bounds.top > viewport.bottom - 260) {
      panel.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [identity]);
  return (
    <section
      className="wb-stack result-pane"
      aria-label="Selected result"
      ref={box}
    >
      {children}
    </section>
  );
}
