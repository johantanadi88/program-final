import { useEffect, useRef, useState } from "react";

const HOLD_MS = 280;

export function useTouchDrag({ onDrop, setOver }) {
  const [ghost, setGhost] = useState(null);
  const st = useRef(null);

  useEffect(() => {
    const block = (e) => { if (st.current?.active) e.preventDefault(); };
    window.addEventListener("touchmove", block, { passive: false });
    return () => window.removeEventListener("touchmove", block);
  }, []);

  const dateAt = (x, y) => document.elementFromPoint(x, y)?.closest("[data-cal-date]")?.getAttribute("data-cal-date") || null;

  const end = () => {
    clearTimeout(st.current?.timer);
    window.removeEventListener("pointermove", st.current?.move);
    window.removeEventListener("pointerup", st.current?.up);
    window.removeEventListener("pointercancel", st.current?.cancel);
    st.current = null;
    setGhost(null);
    setOver(null);
  };

  const start = (e, sale, label) => {
    if (e.pointerType === "mouse") return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    const s = { active: false };
    s.timer = setTimeout(() => {
      s.active = true;
      navigator.vibrate?.(15);
      setGhost({ x: x0, y: y0, label });
    }, HOLD_MS);
    s.move = (ev) => {
      if (!s.active) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) end();
        return;
      }
      setGhost({ x: ev.clientX, y: ev.clientY, label });
      setOver(dateAt(ev.clientX, ev.clientY));
    };
    s.up = (ev) => {
      const d = s.active ? dateAt(ev.clientX, ev.clientY) : null;
      end();
      if (d) onDrop(sale, d);
    };
    s.cancel = end;
    st.current = s;
    window.addEventListener("pointermove", s.move);
    window.addEventListener("pointerup", s.up);
    window.addEventListener("pointercancel", s.cancel);
  };

  const ghostEl = ghost && (
    <div className="pointer-events-none fixed z-[100] -translate-x-1/2 -translate-y-[130%] rounded-md border border-primary bg-primary px-3 py-1.5 text-sm font-semibold text-white shadow-xl"
      style={{ left: ghost.x, top: ghost.y }} data-testid="delivery-cal-touch-ghost">{ghost.label}</div>
  );
  return { start, ghostEl };
}
