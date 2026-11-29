"use client";
/** Reparte las tarjetas en filas equilibradas: nunca deja huecos ni una tarjeta suelta. */
import { useEffect } from "react";

export function Balance() {
  useEffect(() => {
    const run = () => document.querySelectorAll<HTMLElement>("[data-balance]").forEach(box => {
      const min = Number(box.dataset.balance) || 240, gap = 12;
      const kids = [...box.children] as HTMLElement[], n = kids.length, w = box.clientWidth;
      if (!n || !w) return;
      const maxCols = Math.max(1, Math.floor((w + gap) / (min + gap)));
      const rows = Math.ceil(n / Math.min(maxCols, n)), cols = Math.ceil(n / rows);
      kids.forEach(k => { k.style.flex = `1 1 calc((100% - ${(cols - 1) * gap}px) / ${cols})`; k.style.maxWidth = "none"; });
    });
    run();
    const ro = new ResizeObserver(run); ro.observe(document.body);
    return () => ro.disconnect();
  }, []);
  return null;
}
