import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      showToast: () => {
        // no-op fallback outside provider
      },
    };
  }
  return ctx;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, tone: ToastTone = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      const ttl = tone === 'error' ? 6000 : 3500;
      window.setTimeout(() => {
        dismiss(id);
      }, ttl);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toasts.length > 0 && (
        <div
          className="fixed bottom-20 md:bottom-5 right-4 left-4 sm:left-auto z-[70] flex flex-col gap-2 sm:w-96 pointer-events-none"
          aria-live="polite"
        >
          {toasts.map((t) => {
            const styles =
              t.tone === 'error'
                ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#991B1B]'
                : t.tone === 'success'
                  ? 'bg-[#ECFCCB] border-[#BEF264] text-[#365314]'
                  : 'bg-[#FFFFFF] border-[#E4DDD0] text-[#1C1A17]';
            const Icon =
              t.tone === 'error'
                ? AlertCircle
                : t.tone === 'success'
                  ? CheckCircle2
                  : Info;

            return (
              <div
                key={t.id}
                role={t.tone === 'error' ? 'alert' : 'status'}
                className={`pointer-events-auto rounded-xl border px-3.5 py-2.5 shadow-[0_6px_20px_rgba(28,26,23,0.12)] flex items-start gap-2.5 text-[13px] font-medium ${styles}`}
              >
                <Icon className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
                <span className="flex-1 min-w-0 leading-snug">{t.message}</span>
                <button
                  type="button"
                  onClick={() => dismiss(t.id)}
                  aria-label="Dismiss notification"
                  className="p-0.5 rounded opacity-70 hover:opacity-100 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </ToastContext.Provider>
  );
}
