import { useRef } from "react";

/** On narrow windows, take the operator straight to the selected step. */
export function useInspector<T extends HTMLElement>(
  pick: (id: string) => void,
) {
  const pane = useRef<T>(null);
  const canvas = useRef<HTMLDivElement>(null);
  function inspect(id: string) {
    pick(id);
    requestAnimationFrame(() => {
      const panel = pane.current;
      if (!panel) return;
      panel.scrollTop = 0;
      if (
        matchMedia("(max-width:759px)").matches ||
        panel.getBoundingClientRect().top > innerHeight * 0.55
      ) {
        panel.scrollIntoView({ block: "start" });
        panel.focus({ preventScroll: true });
      }
    });
  }
  function back() {
    canvas.current?.scrollIntoView({ block: "start" });
    canvas.current
      ?.querySelector<HTMLElement>(
        "[aria-pressed=true],.react-flow__node.selected,button",
      )
      ?.focus({ preventScroll: true });
  }
  return { pane, canvas, inspect, back };
}
