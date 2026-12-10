import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

interface BubbleState {
  x: number;
  y: number;
  viewportW?: number;
  docked: 'left' | 'right' | null;
}

const STORAGE_KEY = 'onestopmealprep:copilotBubbleState';
const MOBILE_BUBBLE_SIZE = 48;
const DESKTOP_BUBBLE_SIZE = 56;
const EDGE_SNAP_PX = 24;

function getBubbleSize(viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280): number {
  return viewportWidth >= 768 ? DESKTOP_BUBBLE_SIZE : MOBILE_BUBBLE_SIZE;
}

export function CopilotHatIcon({ className = 'w-12 h-12 md:w-14 md:h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path
        d="M12 29c-4.5 0-8-3.4-8-7.8 0-3.8 2.7-7 6.3-7.6C11.6 8.6 17.2 5 24 5s12.4 3.6 13.7 8.6c3.6.6 6.3 3.8 6.3 7.6 0 4.4-3.5 7.8-8 7.8H12z"
        fill="var(--bg-surface)"
        stroke="var(--accent-primary)"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <rect
        x="12"
        y="29"
        width="24"
        height="11"
        rx="3"
        fill="var(--accent-soft)"
        stroke="var(--accent-primary)"
        strokeWidth="2.4"
      />
      <path
        d="M19 34.5h10M18 16v7M24 14v9M30 16v7"
        stroke="var(--accent-primary)"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function getDefaultBubbleState(): BubbleState {
  if (typeof window === 'undefined') {
    return { x: 300, y: 500, viewportW: 1280, docked: null };
  }
  const size = getBubbleSize(window.innerWidth);
  return {
    x: Math.max(16, window.innerWidth - size - 20),
    y: Math.max(72, window.innerHeight - size - 88),
    viewportW: window.innerWidth,
    docked: null,
  };
}

function adaptBubbleToViewport(saved: Partial<BubbleState>, w: number, h: number): BubbleState {
  const size = getBubbleSize(w);
  const fallbackX = Math.max(16, w - size - 20);
  const fallbackY = Math.max(72, h - size - 88);
  const rawX = typeof saved.x === 'number' && Number.isFinite(saved.x) ? saved.x : fallbackX;
  const rawY = typeof saved.y === 'number' && Number.isFinite(saved.y) ? saved.y : fallbackY;
  const docked = saved.docked === 'left' || saved.docked === 'right' ? saved.docked : null;
  const prevW = typeof saved.viewportW === 'number' && saved.viewportW > 0 ? saved.viewportW : w;

  // If viewport width changed significantly (e.g. mobile 390 -> desktop 1280), keep right/left side anchoring
  let nextX = rawX;
  if (!docked && Math.abs(prevW - w) > 120) {
    const wasRightHalf = rawX + size / 2 >= prevW / 2;
    nextX = wasRightHalf ? Math.max(16, w - size - 20) : 20;
  }

  return {
    x: Math.min(Math.max(8, nextX), Math.max(8, w - size - 8)),
    y: Math.min(Math.max(64, rawY), Math.max(64, h - size - 88)),
    viewportW: w,
    docked,
  };
}

function loadBubbleState(): BubbleState {
  const fallback = getDefaultBubbleState();
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<BubbleState>;
    return adaptBubbleToViewport(parsed, window.innerWidth, window.innerHeight);
  } catch {
    return fallback;
  }
}

interface FloatingCopilotBubbleProps {
  open: boolean;
  onOpen: () => void;
}

export function FloatingCopilotBubble({ open, onOpen }: FloatingCopilotBubbleProps) {
  const [state, setState] = useState<BubbleState>(() => loadBubbleState());
  const [dragging, setDragging] = useState(false);

  const dragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
    wasDocked: 'left' | 'right' | null;
  } | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage error
    }
  }, [state]);

  useEffect(() => {
    function handleResize() {
      setState((prev) => adaptBubbleToViewport(prev, window.innerWidth, window.innerHeight));
    }
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  if (open) return null;

  function handlePointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const size = getBubbleSize(window.innerWidth);
    const originX =
      state.docked === 'left'
        ? 0
        : state.docked === 'right'
          ? window.innerWidth - size
          : state.x;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX,
      originY: state.y,
      moved: false,
      wasDocked: state.docked,
    };
    setDragging(true);
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) >= 6) {
      drag.moved = true;
    }
    if (!drag.moved) return;

    const size = getBubbleSize(window.innerWidth);
    const maxX = Math.max(0, window.innerWidth - size);
    const maxY = Math.max(64, window.innerHeight - size - 16);
    const nextX = Math.min(Math.max(0, drag.originX + dx), maxX);
    const nextY = Math.min(Math.max(64, drag.originY + dy), maxY);

    setState({
      x: nextX,
      y: nextY,
      viewportW: window.innerWidth,
      docked: null,
    });
  }

  function handlePointerUp(e: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    dragRef.current = null;
    setDragging(false);
    if (!drag) return;

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if not captured
    }

    if (!drag.moved) {
      if (drag.wasDocked === 'left') {
        setState((prev) => ({ ...prev, x: 20, docked: null }));
        return;
      }
      if (drag.wasDocked === 'right') {
        const size = getBubbleSize(window.innerWidth);
        setState((prev) => ({
          ...prev,
          x: Math.max(16, window.innerWidth - size - 20),
          docked: null,
        }));
        return;
      }
      onOpen();
      return;
    }

    // Snap to side edge line if dragged near left or right edge
    const size = getBubbleSize(window.innerWidth);
    const maxX = Math.max(0, window.innerWidth - size);
    setState((prev) => {
      if (prev.x <= EDGE_SNAP_PX) {
        return { ...prev, x: 0, docked: 'left' };
      }
      if (prev.x >= maxX - EDGE_SNAP_PX) {
        return { ...prev, x: maxX, docked: 'right' };
      }
      return { ...prev, docked: null };
    });
  }

  if (state.docked) {
    const isLeft = state.docked === 'left';
    return (
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onLostPointerCapture={handlePointerUp}
        aria-label="Restore Kitchen Co-pilot bubble"
        title="Tap to bring back Co-pilot bubble"
        style={{ top: `${state.y}px` }}
        className={`fixed z-40 touch-none select-none h-16 w-7 flex items-center justify-center bg-[#FFFFFF]/80 backdrop-blur-sm border border-[#E4DDD0] shadow-sm hover:bg-[#FFFFFF] transition-colors cursor-pointer ${
          isLeft ? 'left-0 rounded-r-full border-l-0' : 'right-0 rounded-l-full border-r-0'
        }`}
      >
        <span
          className="w-1.5 h-9 rounded-full"
          style={{ backgroundColor: 'var(--accent-primary)' }}
        />
      </button>
    );
  }

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onLostPointerCapture={handlePointerUp}
      aria-label="Open Kitchen Co-pilot"
      title="Tap to open Co-pilot · Drag anywhere or to screen edge to dock"
      style={{ left: `${state.x}px`, top: `${state.y}px` }}
      className={`fixed z-40 touch-none select-none w-12 h-12 md:w-14 md:h-14 flex items-center justify-center drop-shadow-[0_4px_12px_rgba(28,26,23,0.18)] ${
        dragging ? 'scale-105 cursor-grabbing' : 'cursor-grab transition-transform hover:scale-105'
      }`}
    >
      <CopilotHatIcon className="w-12 h-12 md:w-14 md:h-14" />
    </button>
  );
}
