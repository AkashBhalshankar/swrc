"use client";

import { useEffect, useRef, useState } from "react";
import { useDataChannel } from "@livekit/components-react";

type Point = { x: number; y: number };
type Stroke = { color: string; points: Point[] };
type BoardMessage = { type: "stroke"; stroke: Stroke } | { type: "clear" };

export default function Whiteboard({ canClear }: { canClear: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef<Stroke | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [color, setColor] = useState("#f2e3b3");
  const [version, setVersion] = useState(0);
  const { send } = useDataChannel("whiteboard", (message) => {
    try {
      const data = JSON.parse(new TextDecoder().decode(message.payload)) as BoardMessage;
      if (data.type === "clear") setStrokes([]);
      if (data.type === "stroke") setStrokes((current) => [...current.slice(-499), data.stroke]);
    } catch {
      // Ignore malformed collaboration messages.
    }
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const scale = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.floor(rect.width * scale));
      canvas.height = Math.max(1, Math.floor(rect.height * scale));
      const context = canvas.getContext("2d");
      if (!context) return;
      context.scale(scale, scale);
      context.fillStyle = "#fafaf8";
      context.fillRect(0, 0, rect.width, rect.height);
      context.lineCap = "round";
      context.lineJoin = "round";
      context.lineWidth = 3;
      for (const stroke of [...strokes, ...(drawingRef.current ? [drawingRef.current] : [])]) {
        if (stroke.points.length < 2) continue;
        context.strokeStyle = stroke.color;
        context.beginPath();
        context.moveTo(stroke.points[0].x * rect.width, stroke.points[0].y * rect.height);
        for (const point of stroke.points.slice(1)) context.lineTo(point.x * rect.width, point.y * rect.height);
        context.stroke();
      }
    };
    render();
    const observer = new ResizeObserver(render);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [strokes, version]);

  function point(event: React.PointerEvent<HTMLCanvasElement>): Point {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  }

  function start(event: React.PointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = { color, points: [point(event)] };
  }

  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    drawingRef.current.points.push(point(event));
    setVersion((value) => value + 1);
  }

  function finish() {
    const stroke = drawingRef.current;
    drawingRef.current = null;
    if (!stroke || stroke.points.length < 2) return;
    setStrokes((current) => [...current.slice(-499), stroke]);
    send(new TextEncoder().encode(JSON.stringify({ type: "stroke", stroke } satisfies BoardMessage)), { reliable: true });
  }

  function clear() {
    setStrokes([]);
    send(new TextEncoder().encode(JSON.stringify({ type: "clear" } satisfies BoardMessage)), { reliable: true });
  }

  return (
    <div className="flex h-full min-h-[24rem] flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-neutral-300">Pen</span>
        {["#f2e3b3", "#7fc4a0", "#ffffff", "#f09595", "#7ab8ff"].map((value) => <button key={value} type="button" aria-label={`Use ${value}`} onClick={() => setColor(value)} className={`h-8 w-8 rounded-full border-2 ${color === value ? "border-white" : "border-transparent"}`} style={{ background: value }} />)}
        {canClear && <button type="button" onClick={clear} className="ml-auto rounded-lg border border-white/25 px-3 py-1.5 text-sm font-semibold text-white hover:bg-white/10">Clear board</button>}
      </div>
      <canvas ref={canvasRef} onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} className="min-h-0 flex-1 touch-none rounded-xl border border-white/15 bg-[#fafaf8] shadow-inner" aria-label="Collaborative whiteboard" />
    </div>
  );
}
