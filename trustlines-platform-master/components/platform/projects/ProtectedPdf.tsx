'use client';

import { useEffect, useRef, useState } from 'react';

// A PDF drawn page by page with pdf.js onto canvases — for view-only files (Design server): no
// browser PDF toolbar, so no Download / Print / Save button. Right-click and dragging are off.

export function ProtectedPdf({ src, onReady }: { src: string; onReady: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const ready = useRef(onReady);
  useEffect(() => { ready.current = onReady; }, [onReady]);

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let doc: any = null;
    setCount(0); setFailed(null);
    (async () => {
      try {
        const res = await fetch(src, { cache: 'no-store' });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`);
        const data = new Uint8Array(await res.arrayBuffer());
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
        doc = await pdfjs.getDocument({ data }).promise;
        if (cancelled) return;
        setCount(doc.numPages);
        await new Promise(r => requestAnimationFrame(r)); // canvases mounted
        ready.current();
        const width = Math.min(1400, Math.max(320, (box.current?.clientWidth ?? 900) - 48));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        for (let i = 1; i <= doc.numPages && !cancelled; i++) {
          const page = await doc.getPage(i);
          const scale = width / page.getViewport({ scale: 1 }).width;
          const vp = page.getViewport({ scale: scale * dpr });
          const c = canvases.current[i - 1];
          if (!c) continue;
          c.width = vp.width; c.height = vp.height;
          c.style.width = `${vp.width / dpr}px`;
          await page.render({ canvas: c, canvasContext: c.getContext('2d')!, viewport: vp }).promise;
        }
      } catch (e) {
        if (!cancelled) { setFailed(e instanceof Error ? e.message : 'Could not show the PDF'); ready.current(); }
      }
    })();
    return () => { cancelled = true; doc?.destroy?.(); };
  }, [src]);

  if (failed) return <p className="m-0 px-6 text-center text-[13px] text-white/80">{failed}</p>;
  return (
    <div ref={box} className="h-full w-full select-none overflow-auto py-6" onContextMenu={e => e.preventDefault()} onDragStart={e => e.preventDefault()}>
      <div className="flex flex-col items-center gap-4">
        {Array.from({ length: count }, (_, i) => (
          <canvas key={i} ref={el => { canvases.current[i] = el; }} className="max-w-full bg-white shadow-lg" aria-label={`Page ${i + 1}`} />
        ))}
      </div>
    </div>
  );
}
