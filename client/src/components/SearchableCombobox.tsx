import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react';

export interface ComboboxOption<T = unknown> {
  id: string;
  label: string;
  normalized?: string;
  meta?: string;
  badge?: string;
  badgeTone?: 'green' | 'amber' | 'neutral';
  data?: T;
}

interface SearchableComboboxProps<T = unknown> {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onSelectOption?: (option: ComboboxOption<T>) => void;
  options: ComboboxOption<T>[];
  placeholder?: string;
  ariaLabel?: string;
  allowCreate?: boolean;
  createLabel?: (query: string) => string;
  emptyText?: string;
  heightClass?: string;
  autoFocus?: boolean;
  disabled?: boolean;
}

function normalizeText(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

function getBadgeClasses(tone: ComboboxOption['badgeTone']): string {
  if (tone === 'green') {
    return 'bg-[#ECFCCB] text-[#365314] border-[#C4E88B]';
  }
  if (tone === 'amber') {
    return 'bg-[#FFEDD5] text-[#9A3412] border-[#FDBA74]';
  }
  return 'bg-[#F2ECE1] text-[#575148] border-[#E4DDD0]';
}

export function SearchableCombobox<T = unknown>({
  id,
  value,
  onChange,
  onSelectOption,
  options,
  placeholder = 'Search or type…',
  ariaLabel,
  allowCreate = true,
  createLabel = (q) => `Add "${q}"`,
  emptyText = 'No matching items found',
  heightClass = 'h-10',
  autoFocus = false,
  disabled = false,
}: SearchableComboboxProps<T>) {
  const [open, setOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const normalizedQuery = normalizeText(value);

  const filtered = useMemo(() => {
    if (!normalizedQuery) return options.slice(0, 40);
    const scored: { opt: ComboboxOption<T>; rank: number }[] = [];
    for (const opt of options) {
      const labelLow = normalizeText(opt.label);
      const normLow = opt.normalized ? normalizeText(opt.normalized) : '';
      const metaLow = opt.meta ? normalizeText(opt.meta) : '';

      if (labelLow === normalizedQuery || normLow === normalizedQuery) {
        scored.push({ opt, rank: 0 });
      } else if (
        labelLow.startsWith(normalizedQuery) ||
        normLow.startsWith(normalizedQuery)
      ) {
        scored.push({ opt, rank: 1 });
      } else if (
        labelLow.includes(normalizedQuery) ||
        normLow.includes(normalizedQuery) ||
        metaLow.includes(normalizedQuery)
      ) {
        scored.push({ opt, rank: 2 });
      }
    }
    scored.sort((a, b) => a.rank - b.rank || a.opt.label.localeCompare(b.opt.label));
    return scored.slice(0, 40).map((s) => s.opt);
  }, [options, normalizedQuery]);

  const hasExactMatch = useMemo(() => {
    if (!normalizedQuery) return true;
    return options.some((opt) => {
      const labelLow = normalizeText(opt.label);
      const normLow = opt.normalized ? normalizeText(opt.normalized) : '';
      return labelLow === normalizedQuery || normLow === normalizedQuery;
    });
  }, [options, normalizedQuery]);

  const showCreateRow = allowCreate && normalizedQuery.length > 0 && !hasExactMatch;
  const totalItems = filtered.length + (showCreateRow ? 1 : 0);

  useEffect(() => {
    setHighlightIndex(0);
  }, [normalizedQuery, open]);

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

  function selectExisting(opt: ComboboxOption<T>) {
    onChange(opt.label);
    onSelectOption?.(opt);
    setOpen(false);
  }

  function selectCreate() {
    const trimmed = value.trim();
    if (!trimmed) return;
    onChange(trimmed);
    setOpen(false);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalItems > 0) {
        setHighlightIndex((prev) => (prev + 1) % totalItems);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalItems > 0) {
        setHighlightIndex((prev) => (prev - 1 + totalItems) % totalItems);
      }
    } else if (e.key === 'Enter') {
      if (totalItems > 0) {
        e.preventDefault();
        if (highlightIndex < filtered.length) {
          selectExisting(filtered[highlightIndex]);
        } else if (showCreateRow) {
          selectCreate();
        }
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative flex items-center">
        <Search
          className="w-4 h-4 text-[#7A7267] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          strokeWidth={1.75}
        />
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          autoComplete="off"
          autoFocus={autoFocus}
          disabled={disabled}
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={`w-full ${heightClass} pl-9 pr-8 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] text-[14px] text-[#1C1A17] placeholder:text-[#7A7267] leading-normal focus:border-[#4D7C0F] focus:outline-none disabled:opacity-60`}
        />
        {value ? (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Clear search"
            onClick={() => {
              onChange('');
              setOpen(true);
              inputRef.current?.focus();
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded flex items-center justify-center text-[#7A7267] hover:text-[#1C1A17]"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        ) : (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Toggle options"
            onClick={() => {
              setOpen((prev) => !prev);
              inputRef.current?.focus();
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded flex items-center justify-center text-[#7A7267] hover:text-[#1C1A17]"
          >
            <ChevronDown className="w-4 h-4" strokeWidth={1.75} />
          </button>
        )}
      </div>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 z-50 mt-1 max-h-60 overflow-y-auto rounded-xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-[0_8px_24px_rgba(28,26,23,0.10)] divide-y divide-[#E4DDD0]"
        >
          {filtered.length === 0 && !showCreateRow ? (
            <div className="px-3.5 py-2.5 text-[13px] text-[#7A7267]">
              {emptyText}
            </div>
          ) : (
            <>
              {filtered.map((opt, idx) => {
                const isSelected =
                  normalizeText(opt.label) === normalizedQuery ||
                  (opt.normalized
                    ? normalizeText(opt.normalized) === normalizedQuery
                    : false);
                const isHighlighted = idx === highlightIndex;

                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectExisting(opt);
                    }}
                    onMouseEnter={() => setHighlightIndex(idx)}
                    className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 transition-colors ${
                      isHighlighted ? 'bg-[#FAF7F2]' : 'bg-[#FFFFFF]'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      {isSelected && (
                        <Check
                          className="w-3.5 h-3.5 text-[#4D7C0F] shrink-0"
                          strokeWidth={2}
                        />
                      )}
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[#1C1A17] truncate">
                          {opt.label}
                        </div>
                        {opt.meta && (
                          <div className="text-[11px] text-[#7A7267] truncate">
                            {opt.meta}
                          </div>
                        )}
                      </div>
                    </div>
                    {opt.badge && (
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-medium border shrink-0 ${getBadgeClasses(
                          opt.badgeTone,
                        )}`}
                      >
                        {opt.badge}
                      </span>
                    )}
                  </button>
                );
              })}

              {showCreateRow && (
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectCreate();
                  }}
                  onMouseEnter={() => setHighlightIndex(filtered.length)}
                  className={`w-full px-3.5 py-2.5 text-left flex items-center gap-2 text-[13px] font-medium text-[#4D7C0F] transition-colors ${
                    highlightIndex === filtered.length
                      ? 'bg-[#ECFCCB]/60'
                      : 'bg-[#FAF7F2]/60'
                  }`}
                >
                  <Plus className="w-4 h-4 shrink-0" strokeWidth={2} />
                  <span className="truncate">{createLabel(value.trim())}</span>
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
