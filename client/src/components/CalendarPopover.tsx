import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getLocalDateIso } from '../utils/date';

interface CalendarPopoverProps {
  value: string;
  onChange: (nextDate: string) => void;
  onClose: () => void;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

function parseIsoParts(iso: string): { year: number; month: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (match) {
    return {
      year: Number(match[1]),
      month: Number(match[2]) - 1,
    };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function CalendarPopover({ value, onChange, onClose }: CalendarPopoverProps) {
  const initial = parseIsoParts(value || getLocalDateIso());
  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.month);
  const todayIso = getLocalDateIso();

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  function prevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  const cells: Array<number | null> = [];
  for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div
      className="absolute left-0 top-full mt-1.5 z-50 w-64 rounded-xl bg-[#FFFFFF] border border-[#D0C6B4] shadow-xl p-3"
      role="dialog"
      aria-label="Choose due date"
    >
      <div className="flex items-center justify-between mb-2">
        <button
          type="button"
          onClick={prevMonth}
          aria-label="Previous month"
          className="w-7 h-7 rounded-lg hover:bg-[#FAF7F2] flex items-center justify-center text-[#575148]"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-[13px] font-semibold text-[#1C1A17]">
          {MONTHS[viewMonth]} {viewYear}
        </span>
        <button
          type="button"
          onClick={nextMonth}
          aria-label="Next month"
          className="w-7 h-7 rounded-lg hover:bg-[#FAF7F2] flex items-center justify-center text-[#575148]"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-0.5 text-center mb-1">
        {WEEKDAYS.map((wd) => (
          <span key={wd} className="text-[10.5px] font-medium text-[#6B6358] py-1">
            {wd}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-0.5">
        {cells.map((day, idx) => {
          if (day === null) {
            return <span key={`empty-${idx}`} className="h-8" />;
          }
          const iso = toIsoDate(viewYear, viewMonth, day);
          const isSelected = value === iso;
          const isToday = todayIso === iso;
          return (
            <button
              key={iso}
              type="button"
              onClick={() => {
                onChange(iso);
                onClose();
              }}
              className={`h-8 rounded-lg text-[12px] font-medium transition-colors ${
                isSelected
                  ? 'bg-[#4D7C0F] text-[#FAF7F2] font-semibold'
                  : isToday
                    ? 'bg-[#ECFCCB] text-[#365314] border border-[#BEF264]'
                    : 'text-[#1C1A17] hover:bg-[#FAF7F2]'
              }`}
            >
              {day}
            </button>
          );
        })}
      </div>

      <div className="mt-2 pt-2 border-t border-[#E4DDD0] flex items-center justify-between text-[11.5px]">
        <button
          type="button"
          onClick={() => {
            onChange(todayIso);
            onClose();
          }}
          className="px-2 py-1 rounded hover:bg-[#FAF7F2] font-medium text-[#4D7C0F]"
        >
          Today
        </button>
        <button
          type="button"
          onClick={() => {
            onChange('');
            onClose();
          }}
          className="px-2 py-1 rounded hover:bg-[#FAF7F2] font-medium text-[#6B6358]"
        >
          Clear
        </button>
      </div>
    </div>
  );
}
