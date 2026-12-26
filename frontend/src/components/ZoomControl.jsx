import React, { useRef, useState } from 'react';

export default function ZoomControl({
  zoom,
  onZoomChange,
  defaultZoom = 0.8,
  bg = 'var(--e-surface, #ffffff)',
  border = 'var(--e-rule, #e2e8f0)',
  color = 'var(--e-ink, #0f172a)',
}) {
  const [pos, setPos] = useState({ x: null, y: null });
  const dragRef = useRef(null);

  const handlePointerDown = (e) => {
    if (e.target.closest('button')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    dragRef.current = {
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current) return;
    const x = Math.max(8, Math.min(window.innerWidth - 110, e.clientX - dragRef.current.offsetX));
    const y = Math.max(8, Math.min(window.innerHeight - 44, e.clientY - dragRef.current.offsetY));
    setPos({ x, y });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const posStyle =
    pos.x !== null && pos.y !== null
      ? { left: `${pos.x}px`, top: `${pos.y}px` }
      : { right: '12px', bottom: '12px' };

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="fixed z-40 flex cursor-grab touch-none select-none items-center gap-1 rounded-full border px-2 py-1 text-[11px] shadow-md backdrop-blur active:cursor-grabbing"
      style={{ ...posStyle, background: bg, borderColor: border, color }}
      title="Drag to move"
    >
      <span className="px-0.5 text-[10px] opacity-50" aria-hidden="true">⋮⋮</span>
      <button
        type="button"
        onClick={() => onZoomChange(Math.max(0.7, Number((zoom - 0.1).toFixed(2))))}
        aria-label="Minimize view"
        className="px-1.5 font-bold"
      >
        −
      </button>
      <button type="button" onClick={() => onZoomChange(defaultZoom)} className="px-1 font-medium">
        {Math.round(zoom * 100)}%
      </button>
      <button
        type="button"
        onClick={() => onZoomChange(Math.min(1.2, Number((zoom + 0.1).toFixed(2))))}
        aria-label="Maximize view"
        className="px-1.5 font-bold"
      >
        +
      </button>
    </div>
  );
}
