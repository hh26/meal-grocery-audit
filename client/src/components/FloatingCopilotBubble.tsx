import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Bot } from 'lucide-react';

interface BubbleState {
  x: number;
  y: number;
  docked: 'left' | 'right' | null;
}

const STORAGE_KEY = 'onestopmealprep:copilotBubbleState';
const BUBBLE_SIZE = 48;
const EDGE_SNAP_PX = 24;

function getDefaultBubbleState(): BubbleState {
  if (typeof window === 'undefined') {
    return { x: 300, y: 500, docked: null };
  }
  return {
    x: Math.max(16, window.innerWidth - BUBBLE_SIZE - 20),
    y: Math.max(72, window.innerHeight - BUBBLE_SIZE - 88),
    docked: null,
  };
}

function loadBubbleState(): BubbleState {
  const fallback = getDefaultBubbleState();
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<BubbleState>;
    const x = typeof parsed.x === 'number' && Number.isFinite(parsed.x) ? parsed.x : fallback.x;
    const y = typeof parsed.y === 'number' && Number.isFinite(parsed.y) ? parsed.y : fallback.y;
    const docked = parsed.docked === 'left' || parsed.docked === 'right' ? parsed.docked : null;
    return {
      x: Math.min(Math.max(8, x), Math.max(8, window.innerWidth - BUBBLE_SIZE - 8)),
      y: Math.min(Math.max(64, y), Math.max(64, window.innerHeight - BUBBLE_SIZE - 24)),
      docked,
    };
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
      setState((prev) => ({
        ...prev,
        x: Math.min(Math.max(8, prev.x), Math.max(8, window.innerWidth - BUBBLE_SIZE - 8)),
        y: Math.min(Math.max(64, prev.y), Math.max(64, window.innerHeight - BUBBLE_SIZE - 24)),
      }));
    }
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  if (open) return null;

  function handlePointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const originX =
      state.docked === 'left'
        ? 0
        : state.docked === 'right'
          ? window.innerWidth - BUBBLE_SIZE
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

    const maxX = Math.max(0, window.innerWidth - BUBBLE_SIZE);
    const maxY = Math.max(64, window.innerHeight - BUBBLE_SIZE - 16);
    const nextX = Math.min(Math.max(0, drag.originX + dx), maxX);
    const nextY = Math.min(Math.max(64, drag.originY + dy), maxY);

    setState({
      x: nextX,
      y: nextY,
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
        setState((prev) => ({
          ...prev,
          x: Math.max(16, window.innerWidth - BUBBLE_SIZE - 20),
          docked: null,
        }));
        return;
      }
      onOpen();
      return;
    }

    // Snap to side edge line if dragged near left or right edge
    const maxX = Math.max(0, window.innerWidth - BUBBLE_SIZE);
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
        aria-label="Restore Kitchen Co-pilot bubble"
        title="Tap to bring back Co-pilot bubble"
        style={{ top: `${state.y}px` }}
        className={`fixed z-40 touch-none select-none h-16 w-4 flex items-center justify-center bg-[#FFFFFF]/65 backdrop-blur-sm border border-[#E4DDD0]/90 shadow-sm hover:bg-[#FFFFFF]/85 transition-colors cursor-pointer ${
          isLeft ? 'left-0 rounded-r-full border-l-0' : 'right-0 rounded-l-full border-r-0'
        }`}
      >
        <span className="w-1 h-9 rounded-full bg-[#4D7C0F]/80" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      aria-label="Open Kitchen Co-pilot"
      title="Tap to open Co-pilot · Drag anywhere or to screen edge to dock"
      style={{ left: `${state.x}px`, top: `${state.y}px` }}
      className={`fixed z-40 touch-none select-none w-12 h-12 rounded-full flex items-center justify-center bg-[#FAF7F2]/60 backdrop-blur-md border border-[#4D7C0F]/45 text-[#365314] shadow-[0_4px_16px_rgba(28,26,23,0.12)] hover:bg-[#FAF7F2]/85 hover:border-[#4D7C0F] ${
        dragging ? 'scale-105 cursor-grabbing' : 'cursor-grab transition-colors'
      }`}
    >
      <Bot className="w-5 h-5 text-[#4D7C0F]" strokeWidth={1.9} />
    </button>
  );
}
