import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { GripVertical } from 'lucide-react';

interface ResizableSplitProps {
  left: React.ReactNode;
  right: React.ReactNode;
  initialLeftPercent?: number;
  rightVisible?: boolean;
}

const HANDLE_WIDTH = 16;
const MIN_LEFT_WIDTH = 240;
const MIN_RIGHT_WIDTH = 320;

function bounds(width: number): [number, number] {
  const available = width - HANDLE_WIDTH;
  if (available < MIN_LEFT_WIDTH + MIN_RIGHT_WIDTH) return [25, 75];
  return [MIN_LEFT_WIDTH / available * 100, (1 - MIN_RIGHT_WIDTH / available) * 100];
}

function clamp(value: number, width: number) {
  const [minimum, maximum] = bounds(width);
  return Math.min(maximum, Math.max(minimum, value));
}

export default function ResizableSplit({ left, right, initialLeftPercent = 44, rightVisible = true }: ResizableSplitProps) {
  const [leftPercent, setLeftPercent] = useState(initialLeftPercent);
  const [width, setWidth] = useState(0);
  const [dragging, setDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; percent: number; target: HTMLDivElement } | null>(null);
  const bodyRef = useRef<{ element: HTMLElement; cursor: string; userSelect: string } | null>(null);
  const id = useId();

  const stopDrag = useCallback(() => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.target.hasPointerCapture?.(drag.pointerId)) drag.target.releasePointerCapture(drag.pointerId);
    if (bodyRef.current) {
      bodyRef.current.element.style.cursor = bodyRef.current.cursor;
      bodyRef.current.element.style.userSelect = bodyRef.current.userSelect;
      bodyRef.current = null;
    }
    setDragging(false);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const nextWidth = container.getBoundingClientRect().width;
      if (nextWidth <= 0) return;
      setWidth(nextWidth);
      if (nextWidth >= MIN_LEFT_WIDTH + MIN_RIGHT_WIDTH + HANDLE_WIDTH) {
        setLeftPercent((previous) => clamp(previous, nextWidth));
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') window.addEventListener('blur', stopDrag);
    return () => {
      if (typeof window !== 'undefined') window.removeEventListener('blur', stopDrag);
      stopDrag();
    };
  }, [stopDrag]);

  useEffect(() => {
    if (!rightVisible) stopDrag();
  }, [rightVisible, stopDrag]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.isPrimary === false || dragRef.current) return;
    const containerWidth = containerRef.current?.getBoundingClientRect().width || 0;
    if (containerWidth <= HANDLE_WIDTH) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, percent: leftPercent, target: event.currentTarget };
    setWidth(containerWidth);
    setDragging(true);
    if (typeof document !== 'undefined') {
      bodyRef.current = { element: document.body, cursor: document.body.style.cursor, userSelect: document.body.style.userSelect };
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const containerWidth = containerRef.current?.getBoundingClientRect().width || 0;
    if (containerWidth <= HANDLE_WIDTH) return;
    setLeftPercent(clamp(drag.percent + (event.clientX - drag.startX) / (containerWidth - HANDLE_WIDTH) * 100, containerWidth));
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const containerWidth = containerRef.current?.getBoundingClientRect().width || width;
    const [minimum, maximum] = bounds(containerWidth);
    setWidth(containerWidth);
    setLeftPercent((previous) => event.key === 'Home' ? minimum : event.key === 'End' ? maximum
      : clamp(previous + (event.key === 'ArrowRight' ? 2 : -2), containerWidth));
  };

  const [minimum, maximum] = bounds(width);

  return (
    <div
      ref={containerRef}
      className={`grid w-full grid-cols-1 lg:h-full lg:min-h-0 ${rightVisible ? 'gap-4 lg:gap-0 lg:grid-cols-[minmax(0,var(--split-left))_16px_minmax(0,var(--split-right))]' : 'gap-0'}`}
      style={{ '--split-left': `${leftPercent}fr`, '--split-right': `${100 - leftPercent}fr` } as React.CSSProperties}
    >
      <div id={`${id}-left`} className="flex min-h-0 min-w-0 flex-col [&>*]:flex-1">{left}</div>
      {rightVisible && <div
        role="separator"
        aria-label="调整工具列表和 AI 对话宽度"
        aria-orientation="vertical"
        aria-controls={`${id}-left ${id}-right`}
        aria-valuemin={Math.round(minimum)}
        aria-valuemax={Math.round(maximum)}
        aria-valuenow={Math.round(leftPercent)}
        aria-valuetext={`工具列表 ${Math.round(leftPercent)}%，AI 对话 ${Math.round(100 - leftPercent)}%`}
        tabIndex={0}
        title="左右拖动调整宽度，双击恢复默认"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(event) => { if (dragRef.current?.pointerId === event.pointerId) stopDrag(); }}
        onPointerCancel={(event) => { if (dragRef.current?.pointerId === event.pointerId) stopDrag(); }}
        onLostPointerCapture={stopDrag}
        onKeyDown={handleKeyDown}
        onDoubleClick={() => { stopDrag(); setLeftPercent(clamp(initialLeftPercent, containerRef.current?.getBoundingClientRect().width || width)); }}
        className={`group relative hidden touch-none select-none items-center justify-center rounded-lg outline-none focus-visible:bg-indigo-50 focus-visible:ring-2 focus-visible:ring-indigo-300 lg:flex ${dragging ? 'cursor-col-resize bg-indigo-50' : 'cursor-col-resize hover:bg-slate-100'}`}
      >
        <span className="pointer-events-none absolute inset-y-3 left-1/2 w-px bg-slate-200 group-hover:bg-indigo-300" />
        <span className="pointer-events-none relative flex h-9 w-4 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-400 group-hover:border-indigo-300 group-hover:text-indigo-500"><GripVertical className="h-4 w-4" /></span>
      </div>}
      <div id={`${id}-right`} hidden={!rightVisible} inert={!rightVisible} className={`${rightVisible ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-col [&>*]:flex-1`}>{right}</div>
    </div>
  );
}
