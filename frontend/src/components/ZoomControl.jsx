import React, { useRef, useState } from 'react';
import { ZoomIn, X } from 'lucide-react';

export default function ZoomControl({
  zoom,
  onZoomChange,
  defaultZoom = 0.8,
  bg = 'var(--e-surface, #ffffff)',
  border = 'var(--e-rule, #e2e8f0)',
  color = 'var(--e-ink, #0f172a)',
}) {
  const [expanded, setExpanded] = useState(false);
  const [pos, setPos] = useState({ x: null, y: null });
  const dragRef = useRef(null);

  const startDrag = (clientX, clientY, target, currentTarget, pointerId) => {
    if (target.closest('button')) return;
    const rect = currentTarget.getBoundingClientRect();
    dragRef.current = {
      width: rect.width,
      offsetX: clientX - rect.left,
      offsetY: clientY - rect.top,
    };
    if (pointerId !== undefined) {
      currentTarget.setPointerCapture?.(pointerId);
    }
  };

  const moveDrag = (clientX, clientY) => {
    if (!dragRef.current) return;
    const x = Math.max(8, Math.min(window.innerWidth - (dragRef.current.width || 150), clientX - dragRef.current.offsetX));
    const y = Math.max(8, Math.min(window.innerHeight - 44, clientY - dragRef.current.offsetY));
    setPos({ x, y });
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const posStyle =
    pos.x !== null && pos.y !== null
      ? { left: `${pos.x}px`, top: `${pos.y}px` }
      : { right: '12px', bottom: 'var(--zoom-bottom, 12px)' };

  return (
    <div
      onPointerDown={(e) => startDrag(e.clientX, e.clientY, e.target, e.currentTarget, e.pointerId)}
      onPointerMove={(e) => moveDrag(e.clientX, e.clientY)}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onTouchStart={(e) => {
        const t = e.touches[0];
        if (t) startDrag(t.clientX, t.clientY, e.target, e.currentTarget);
      }}
      onTouchMove={(e) => {
        const t = e.touches[0];
        if (t) moveDrag(t.clientX, t.clientY);
      }}
      onTouchEnd={endDrag}
      className="portal-zoom fixed z-40 flex cursor-grab touch-none select-none items-center gap-1 rounded-full border px-2.5 py-1.5 text-[11px] shadow-md backdrop-blur active:cursor-grabbing"
      style={{ ...posStyle, background: bg, borderColor: border, color }}
      title="Drag to move"
      data-open={expanded}
      onKeyDown={event => { if (event.key === 'Escape') setExpanded(false); }}
    >
      <button type="button" className="zoom-toggle lg:hidden" aria-label={expanded ? 'Close zoom controls' : 'Open zoom controls'}
        aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
        {expanded ? <X size={18}/> : <ZoomIn size={18}/>}
      </button>
      <span className="px-1 text-xs opacity-60" aria-hidden="true">⋮⋮</span>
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
