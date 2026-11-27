import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectFieldProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  ariaLabel?: string;
  heightClass?: string;
  textSizeClass?: string;
  disabled?: boolean;
}

export function SelectField({
  id,
  value,
  onChange,
  options,
  ariaLabel,
  heightClass = 'h-10',
  textSizeClass = 'text-[13px]',
  disabled = false,
}: SelectFieldProps) {
  const [open, setOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    const idx = options.findIndex((o) => o.value === value);
    setHighlightIndex(idx >= 0 ? idx : 0);
  }, [value, options, open]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (options.length > 0) {
        setHighlightIndex((prev) => (prev + 1) % options.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (options.length > 0) {
        setHighlightIndex((prev) => (prev - 1 + options.length) % options.length);
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (options[highlightIndex]) {
        onChange(options[highlightIndex].value);
        setOpen(false);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className={`w-full ${heightClass} px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] hover:border-[#D0C6B4] ${textSizeClass} text-[#1C1A17] flex items-center justify-between gap-2 text-left focus:border-[#4D7C0F] focus:outline-none disabled:opacity-60 transition-colors`}
      >
        <span className="truncate leading-none">
          {selectedOption?.label ?? value}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#575148] shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={1.75}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-activedescendant={options[highlightIndex]?.value}
          className="absolute left-0 right-0 z-50 mt-1 max-h-56 overflow-y-auto rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-[0_8px_24px_rgba(28,26,23,0.10)] py-1"
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === highlightIndex;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(opt.value);
                  setOpen(false);
                }}
                onMouseEnter={() => setHighlightIndex(idx)}
                className={`w-full px-3 py-2 text-left ${textSizeClass} flex items-center justify-between gap-2 transition-colors ${
                  isHighlighted ? 'bg-[#FAF7F2]' : 'bg-[#FFFFFF]'
                } ${isSelected ? 'font-medium text-[#365314]' : 'text-[#1C1A17]'}`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && (
                  <Check
                    className="w-3.5 h-3.5 text-[#4D7C0F] shrink-0"
                    strokeWidth={2}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
