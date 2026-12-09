"use client";
/**
 * «Tirar hacia abajo para actualizar» en la app del iPhone (pantalla de inicio, a pantalla completa),
 * donde Safari no lo trae. En el navegador normal no se activa: ya tiene el suyo.
 */
import { useEffect, useRef } from "react";

const LIMIT = 72; // px que hay que tirar (ya con resistencia) para actualizar

function standalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** ¿El dedo empezó dentro de algo con su propio scroll vertical que no está arriba del todo, o en un campo de texto? */
function blocked(el: EventTarget | null) {
  for (let n = el as HTMLElement | null; n && n !== document.body; n = n.parentElement) {
    if (n.matches?.("input, textarea, select, [contenteditable]")) return true;
    if (n.scrollTop > 0 && n.scrollHeight > n.clientHeight) return true;
  }
  return false;
}

export function PullToRefresh() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!standalone()) return;
    const ui = box.current!;
    let start = -1, pull = 0, busy = false;
    const paint = (d: number) => {
      ui.style.transform = `translate(-50%, ${Math.min(d, LIMIT + 24) - 56}px)`;
      ui.style.opacity = String(Math.min(1, d / 40));
      ui.dataset.ready = d >= LIMIT ? "1" : "0";
      (ui.firstElementChild as HTMLElement).style.transform = `rotate(${d >= LIMIT ? 180 : (d / LIMIT) * 180}deg)`;
    };
    const reset = () => { ui.style.transition = "transform .2s, opacity .2s"; paint(0); setTimeout(() => { ui.style.transition = ""; }, 220); };
    const down = (e: TouchEvent) => {
      start = !busy && e.touches.length === 1 && window.scrollY <= 0 && !blocked(e.target) ? e.touches[0].clientY : -1;
      pull = 0;
    };
    const move = (e: TouchEvent) => {
      if (start < 0) return;
      const dy = e.touches[0].clientY - start;
      if (dy <= 0 || window.scrollY > 0) { if (pull) reset(); pull = 0; return; }
      pull = dy * 0.5; // resistencia, como en las apps nativas
      paint(pull);
    };
    const up = () => {
      if (start < 0) return;
      start = -1;
      if (pull >= LIMIT) {
        busy = true; ui.dataset.busy = "1";
        ui.style.transition = "transform .2s"; ui.style.transform = `translate(-50%, ${LIMIT - 40}px)`;
        window.location.reload();
      } else if (pull > 0) reset();
      pull = 0;
    };
    document.addEventListener("touchstart", down, { passive: true });
    document.addEventListener("touchmove", move, { passive: true });
    document.addEventListener("touchend", up, { passive: true });
    document.addEventListener("touchcancel", reset, { passive: true });
    return () => {
      document.removeEventListener("touchstart", down);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", up);
      document.removeEventListener("touchcancel", reset);
    };
  }, []);
  return <div ref={box} className="ptr" aria-hidden="true"><span className="ptr-ico">↓</span></div>;
}
