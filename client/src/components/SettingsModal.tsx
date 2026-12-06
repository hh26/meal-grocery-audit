import { useEffect, useState, type FormEvent } from 'react';
import { Bell, Check, KeyRound, Loader2, Settings, Trash2, X } from 'lucide-react';
import type { ReminderSettings, SettingsStatus } from '../types/api';

interface SettingsModalProps {
  open: boolean;
  status: SettingsStatus;
  reminderSettings?: ReminderSettings;
  onClose: () => void;
  onSaveApiKey: (apiKey: string) => Promise<void>;
  onSaveReminderSettings?: (patch: Partial<ReminderSettings>) => Promise<void>;
}

export function SettingsModal({
  open,
  status,
  reminderSettings,
  onClose,
  onSaveApiKey,
  onSaveReminderSettings,
}: SettingsModalProps) {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);
  const [keyMessage, setKeyMessage] = useState<string | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);

  const [remEnabled, setRemEnabled] = useState(reminderSettings?.enabled ?? false);
  const [remEmail, setRemEmail] = useState(reminderSettings?.email ?? '');
  const [remTime, setRemTime] = useState(reminderSettings?.time ?? '07:30');
  const [savingRem, setSavingRem] = useState(false);
  const [remMessage, setRemMessage] = useState<string | null>(null);
  const [remError, setRemError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setKeyMessage(null);
    setKeyError(null);
    setRemMessage(null);
    setRemError(null);
    setRemEnabled(reminderSettings?.enabled ?? false);
    setRemEmail(reminderSettings?.email ?? '');
    setRemTime(reminderSettings?.time ?? '07:30');
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, reminderSettings]);

  if (!open) return null;

  async function handleSaveKey(e: FormEvent) {
    e.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setKeyError('Enter a Gemini API key to save.');
      return;
    }
    setSavingKey(true);
    setKeyError(null);
    setKeyMessage(null);
    try {
      await onSaveApiKey(trimmed);
      setApiKeyInput('');
      setKeyMessage('Gemini API key saved locally. Kitchen Co-pilot is live.');
    } catch (err) {
      setKeyError(
        err instanceof Error ? err.message : 'Could not save Gemini API key.',
      );
    } finally {
      setSavingKey(false);
    }
  }

  async function handleClearKey() {
    setSavingKey(true);
    setKeyError(null);
    setKeyMessage(null);
    try {
      await onSaveApiKey('');
      setApiKeyInput('');
      setKeyMessage('Saved key cleared. Offline Smart mode remains active.');
    } catch (err) {
      setKeyError(
        err instanceof Error ? err.message : 'Could not clear Gemini API key.',
      );
    } finally {
      setSavingKey(false);
    }
  }

  const sourceBadge =
    status.source === 'env'
      ? 'Configured via .env'
      : status.source === 'db'
        ? 'Saved in local database'
        : 'Not configured (Offline Smart active)';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C1A17]/35 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="w-full max-w-[640px] rounded-2xl bg-[#FFFFFF] border border-[#E4DDD0] shadow-[0_8px_24px_rgba(28,26,23,0.08)] overflow-hidden my-auto">
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#FAF7F2] border-b border-[#E4DDD0] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Settings className="w-5 h-5 text-[#4D7C0F] shrink-0" strokeWidth={1.75} />
            <h2
              id="settings-modal-title"
              className="font-display font-semibold text-[19px] sm:text-[21px] text-[#1C1A17] truncate"
            >
              Kitchen Settings
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg border border-[#E4DDD0] bg-[#FFFFFF] text-[#575148] hover:text-[#1C1A17] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="px-6 py-5 space-y-6 max-h-[80dvh] overflow-y-auto">
          {/* Gemini API Key Section */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
                <h3 className="font-display font-semibold text-[17px] text-[#1C1A17]">
                  Gemini Kitchen Co-pilot
                </h3>
              </div>
              <span className="font-mono-data text-[12px] px-2 py-0.5 rounded bg-[#F2ECE1] border border-[#E4DDD0] text-[#575148]">
                {status.model || 'gemini-4-hydrogen'}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <span className="text-[#575148]">Key status:</span>
              <span
                className={`px-2.5 py-0.5 rounded-md font-medium border ${
                  status.hasGeminiKey
                    ? 'bg-[#ECFCCB] text-[#365314] border-[#C4E88B]'
                    : 'bg-[#FAF7F2] text-[#575148] border-[#E4DDD0]'
                }`}
              >
                {sourceBadge}
              </span>
            </div>

            <form onSubmit={handleSaveKey} className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  status.hasGeminiKey
                    ? 'Enter new GEMINI_API_KEY to replace…'
                    : 'Paste your GEMINI_API_KEY…'
                }
                aria-label="Gemini API key"
                autoComplete="off"
                className="w-full sm:flex-1 h-11 sm:h-10 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] font-mono-data text-[13px] text-[#1C1A17] placeholder:text-[#7A7267] focus:border-[#4D7C0F] focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingKey}
                className="h-10 px-4 rounded-lg bg-[#4D7C0F] hover:bg-[#65A30D] text-[#FAF7F2] text-[13px] font-medium shrink-0 disabled:opacity-60 transition-colors"
              >
                {savingKey ? 'Saving…' : 'Save Key'}
              </button>
              {status.source === 'db' && (
                <button
                  type="button"
                  disabled={savingKey}
                  onClick={handleClearKey}
                  className="h-10 px-3 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#F5B5B5] text-[#B91C1C] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Clear</span>
                </button>
              )}
            </form>

            {keyMessage && (
              <p className="text-[13px] text-[#365314] flex items-center gap-1.5">
                <Check className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>{keyMessage}</span>
              </p>
            )}
            {keyError && (
              <p className="text-[13px] text-[#B91C1C]" role="alert">
                {keyError}
              </p>
            )}
          </section>

          {onSaveReminderSettings && (
            <section className="pt-5 border-t border-[#E4DDD0] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
                  <h3 className="font-display font-semibold text-[17px] text-[#1C1A17]">
                    Morning Reminder Digest
                  </h3>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer text-[13px] font-medium text-[#1C1A17]">
                  <input
                    type="checkbox"
                    checked={remEnabled}
                    onChange={(e) => setRemEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[#4D7C0F]"
                  />
                  <span>Enable daily digest</span>
                </label>
              </div>

              <p className="text-[13px] text-[#575148]">
                Summarize today&apos;s meals, due tasks, meal prep, and shopping list every morning.
              </p>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSavingRem(true);
                  setRemMessage(null);
                  setRemError(null);
                  try {
                    await onSaveReminderSettings({
                      enabled: remEnabled,
                      email: remEmail.trim(),
                      time: remTime,
                    });
                    setRemMessage('Morning digest preferences saved.');
                  } catch (err) {
                    setRemError(
                      err instanceof Error ? err.message : 'Could not save reminder settings.',
                    );
                  } finally {
                    setSavingRem(false);
                  }
                }}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2"
              >
                <input
                  type="email"
                  value={remEmail}
                  onChange={(e) => setRemEmail(e.target.value)}
                  placeholder="you@example.com"
                  aria-label="Digest email address"
                  className="sm:col-span-6 h-10 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] text-[13px] text-[#1C1A17] placeholder:text-[#7A7267] focus:border-[#4D7C0F] focus:outline-none"
                />
                <input
                  type="time"
                  value={remTime}
                  onChange={(e) => setRemTime(e.target.value)}
                  aria-label="Preferred morning time"
                  className="sm:col-span-3 h-10 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] font-mono-data text-[13px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={savingRem}
                  className="sm:col-span-3 h-10 px-4 rounded-lg bg-[#4D7C0F] hover:bg-[#65A30D] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-60 transition-colors"
                >
                  {savingRem && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{savingRem ? 'Saving…' : 'Save Digest'}</span>
                </button>
              </form>

              {remMessage && (
                <p className="text-[13px] text-[#365314] flex items-center gap-1.5">
                  <Check className="w-4 h-4 shrink-0" strokeWidth={2} />
                  <span>{remMessage}</span>
                </p>
              )}
              {remError && (
                <p className="text-[13px] text-[#B91C1C]" role="alert">
                  {remError}
                </p>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
