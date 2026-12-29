import { useEffect, useRef, useState, type PointerEvent } from "react";

type Drag = { from: number; to: number; height: number };

export function useDoctorDrag(move: (from: number, to: number) => void) {
  const list = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const cancel = useRef<(() => void) | null>(null);

  useEffect(() => () => cancel.current?.(), []);

  function start(event: PointerEvent<HTMLElement>, from: number) {
    if (!event.isPrimary || event.button !== 0 || cancel.current || !list.current) return;
    const container = list.current;
    const handle = event.currentTarget;
    const pointer = event.pointerId;
    const row = container.children[from] as HTMLElement;
    const bounds = container.getBoundingClientRect();
    const startY = event.clientY;
    const scroll = container.scrollTop;
    const height = row.getBoundingClientRect().height;
    const centers = Array.from(container.children, (item) => {
      const rect = item.getBoundingClientRect();
      return rect.top + rect.height / 2;
    });
    let y = startY;
    let to = from;
    let frame = 0;

    // Only translate rows until drop so the handle never loses pointer capture.
    function update() {
      const delta = y - startY + container.scrollTop - scroll;
      row.style.setProperty("--drag-offset", delta + "px");
      const center = centers[from] + delta;
      const previous = to;
      // A row can wrap onto several lines. Swap when its leading edge
      // crosses the original midpoint of the next row, in either direction.
      to = from;
      if (delta > 0) {
        while (to < centers.length - 1 && center + height / 2 > centers[to + 1]) to++;
      } else {
        while (to > 0 && center - height / 2 < centers[to - 1]) to--;
      }
      if (to !== previous) setDrag({ from, to, height });
    }

    function tick() {
      const edge = 54;
      const bottom = Math.min(bounds.bottom, window.innerHeight);
      const top = Math.max(0, bounds.top);
      const speed = Math.max(0, y - bottom + edge) - Math.max(0, top + edge - y);
      const before = container.scrollTop;
      if (speed && y !== startY) container.scrollBy(0, Math.max(-14, Math.min(14, speed / 4)));
      update();
      frame = container.scrollTop === before ? 0 : requestAnimationFrame(tick);
    }

    function track(e: globalThis.PointerEvent) {
      if (e.pointerId !== pointer) return;
      y = e.clientY;
      if (!frame) frame = requestAnimationFrame(tick);
    }
    function finish(e: globalThis.PointerEvent) {
      if (e.pointerId !== pointer) return;
      y = e.clientY;
      update();
      stop();
      if (from !== to) move(from, to);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") stop();
    }
    function stop() {
      cancelAnimationFrame(frame);
      handle.removeEventListener("pointermove", track);
      handle.removeEventListener("pointerup", finish);
      handle.removeEventListener("pointercancel", stop);
      handle.removeEventListener("lostpointercapture", stop);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", stop);
      window.removeEventListener("resize", stop);
      if (handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer);
      row.style.removeProperty("--drag-offset");
      cancel.current = null;
      setDrag(null);
    }

    event.preventDefault();
    handle.setPointerCapture(pointer);
    handle.addEventListener("pointermove", track);
    handle.addEventListener("pointerup", finish);
    handle.addEventListener("pointercancel", stop);
    handle.addEventListener("lostpointercapture", stop);
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", stop);
    window.addEventListener("resize", stop);
    cancel.current = stop;
    setDrag({ from, to, height });
    frame = requestAnimationFrame(tick);
  }

  function offset(index: number) {
    if (!drag) return 0;
    if (index > drag.from && index <= drag.to) return -drag.height;
    if (index < drag.from && index >= drag.to) return drag.height;
    return 0;
  }

  return { list, drag, start, offset };
}
