import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Bell, Check, Download, HardDrive, KeyRound, LayoutGrid, Loader2, Palette, Settings, Smartphone, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { api } from '../lib/api';
import { localGuestStore } from '../lib/localGuestStore';
import { getLocalDateIso } from '../utils/date';
import {
  DEFAULT_ENABLED_FEATURES,
  FEATURE_META,
  FEATURE_PRESETS,
  type EnabledFeatures,
  type ToggleableFeature,
} from '../lib/features';
import { THEME_OPTIONS, type ThemeId } from '../lib/theme';
import type { ReminderSettings, SettingsStatus } from '../types/api';

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray.buffer;
}

interface SettingsModalProps {
  open: boolean;
  status: SettingsStatus;
  reminderSettings?: ReminderSettings;
  themeId: ThemeId;
  ambientEnabled: boolean;
  enabledFeatures?: EnabledFeatures;
  isGuestMode?: boolean;
  onChangeTheme: (id: ThemeId) => void;
  onToggleAmbient: (enabled: boolean) => void;
  onChangeFeatures?: (next: EnabledFeatures) => void;
  onUpgradeFromGuest?: () => void;
  onImportGuestBackup?: () => Promise<void>;
  onClose: () => void;
  onSaveApiKey: (apiKey: string) => Promise<void>;
  onSaveReminderSettings?: (patch: Partial<ReminderSettings>) => Promise<void>;
}

export function SettingsModal({
  open,
  status,
  reminderSettings,
  themeId,
  ambientEnabled,
  enabledFeatures = DEFAULT_ENABLED_FEATURES,
  isGuestMode = false,
  onChangeTheme,
  onToggleAmbient,
  onChangeFeatures,
  onUpgradeFromGuest,
  onImportGuestBackup,
  onClose,
  onSaveApiKey,
  onSaveReminderSettings,
}: SettingsModalProps) {
  const [activeSettingsTab, setActiveSettingsTab] = useState<'theme' | 'features' | 'backup' | 'ai' | 'reminders' | 'tips'>('theme');
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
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

  const [pushSupported] = useState<boolean>(
    () =>
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window,
  );
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushConfigured, setPushConfigured] = useState<boolean | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setKeyMessage(null);
    setKeyError(null);
    setRemMessage(null);
    setRemError(null);
    setRemEnabled(reminderSettings?.enabled ?? false);
    setRemEmail(reminderSettings?.email ?? '');
    setRemTime(reminderSettings?.time ?? '07:30');
    setPushMessage(null);
    setPushError(null);

    if (pushSupported) {
      void api
        .getVapidPublicKey()
        .then((res) => setPushConfigured(res.configured))
        .catch(() => setPushConfigured(false));

      void navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => setPushSubscribed(Boolean(sub)))
        .catch(() => setPushSubscribed(false));
    }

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

        {/* Compact Section Tabs */}
        <div className="flex flex-wrap border-b border-[#E4DDD0] bg-[#FFFFFF] px-4 gap-1">
          {(
            [
              { key: 'theme', label: 'Themes & Ambiance' },
              ...(onChangeFeatures ? [{ key: 'features' as const, label: 'Features' }] : []),
              ...(isGuestMode ? [{ key: 'backup' as const, label: 'Local Backup' }] : []),
              { key: 'ai', label: 'AI Co-pilot' },
              { key: 'reminders', label: 'Reminders' },
              { key: 'tips', label: 'Tips' },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveSettingsTab(t.key)}
              className={`px-3 py-2.5 text-[13px] font-medium border-b-2 transition-colors ${
                activeSettingsTab === t.key
                  ? 'border-[#4D7C0F] text-[#4D7C0F]'
                  : 'border-transparent text-[#575148] hover:text-[#1C1A17]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="px-6 py-4 space-y-5 max-h-[75dvh] overflow-y-auto">
          {/* Theme & Ambient Animations Section */}
          {activeSettingsTab === 'theme' && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
                <h3 className="font-display font-semibold text-[17px] text-[#1C1A17]">
                  Kitchen Theme &amp; Ambiance
                </h3>
              </div>
              <span className="text-[11.5px] font-medium px-2.5 py-0.5 rounded-full bg-[#F2ECE1] border border-[#E4DDD0] text-[#575148]">
                Saved on device
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {THEME_OPTIONS.map((t) => {
                const selected = themeId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChangeTheme(t.id)}
                    aria-pressed={selected}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      selected
                        ? 'border-[#4D7C0F] bg-[#ECFCCB] ring-2 ring-[#4D7C0F]/30'
                        : 'border-[#E4DDD0] bg-[#FAF7F2] hover:border-[#D0C6B4]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 mb-1.5">
                      <div className="flex items-center -space-x-1">
                        {t.swatches.map((hex) => (
                          <span
                            key={hex}
                            className="w-4 h-4 rounded-full border border-black/15"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      {t.isDark && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#1C1A17] text-[#FAF7F2]">
                          Dark
                        </span>
                      )}
                    </div>
                    <div className="text-[12.5px] font-semibold text-[#1C1A17] leading-tight">
                      {t.label}
                    </div>
                    <div className="text-[11px] text-[#6B6358] truncate">
                      {t.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>

            <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FAF7F2] border border-[#E4DDD0] cursor-pointer">
              <span className="flex items-center gap-2.5 min-w-0">
                <Sparkles className="w-4 h-4 text-[#4D7C0F] shrink-0" strokeWidth={1.75} />
                <span>
                  <span className="block text-[13px] font-medium text-[#1C1A17]">
                    Tab-specific kitchen animations
                  </span>
                  <span className="block text-[11.5px] text-[#6B6358]">
                    Mild floating herbs, steam, spices &amp; bubbles per tab.
                  </span>
                </span>
              </span>
              <input
                type="checkbox"
                checked={ambientEnabled}
                onChange={(e) => onToggleAmbient(e.target.checked)}
                className="w-4 h-4 accent-[#4D7C0F] shrink-0"
              />
            </label>
          </section>
          )}

          {/* Workspace Features Toggle Section */}
          {activeSettingsTab === 'features' && onChangeFeatures && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <LayoutGrid className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
                  <h3 className="font-display font-semibold text-[17px] text-[#1C1A17]">
                    Customize Visible Features
                  </h3>
                </div>
                <span className="text-[11px] font-medium text-[#6B6358]">
                  Saved on this device
                </span>
              </div>
              <p className="text-[12.5px] text-[#575148]">
                Hide tabs and cards you don&apos;t use to keep your kitchen workspace calm and clutter-free. Home stays always visible.
              </p>

              {/* Quick Presets */}
              <div className="space-y-1.5">
                <span className="text-[11.5px] font-semibold uppercase tracking-wide text-[#6B6358]">
                  Quick Presets
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {FEATURE_PRESETS.map((preset) => {
                    const isMatch = (Object.keys(preset.features) as ToggleableFeature[]).every(
                      (k) => enabledFeatures[k] === preset.features[k],
                    );
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onChangeFeatures({ ...preset.features })}
                        className={`p-2.5 rounded-xl border text-left transition-colors ${
                          isMatch
                            ? 'bg-[#ECFCCB] border-[#4D7C0F] text-[#365314]'
                            : 'bg-[#FAF7F2] border-[#E4DDD0] text-[#1C1A17] hover:border-[#D0C6B4]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[13px] font-semibold">{preset.label}</span>
                          {isMatch && <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.25} />}
                        </div>
                        <span className="block text-[11px] opacity-80 mt-0.5">
                          {preset.description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Individual Module Toggles */}
              <div className="space-y-2">
                <span className="text-[11.5px] font-semibold uppercase tracking-wide text-[#6B6358]">
                  Individual Modules
                </span>
                <div className="divide-y divide-[#E4DDD0] rounded-xl border border-[#E4DDD0] bg-[#FAF7F2]/60 overflow-hidden">
                  {FEATURE_META.map((item) => {
                    const enabled = enabledFeatures[item.key];
                    return (
                      <label
                        key={item.key}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer hover:bg-[#FAF7F2] transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-medium text-[#1C1A17]">
                            {item.label}
                          </div>
                          <div className="text-[11.5px] text-[#6B6358]">
                            {item.description}
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={(e) =>
                            onChangeFeatures({
                              ...enabledFeatures,
                              [item.key]: e.target.checked,
                            })
                          }
                          className="w-4 h-4 accent-[#4D7C0F] shrink-0"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* Local Backup & Cloud Upgrade Section (Guest Mode) */}
          {activeSettingsTab === 'backup' && isGuestMode && (
            <section className="space-y-4">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
                <h3 className="font-display font-semibold text-[17px] text-[#1C1A17]">
                  Local Storage &amp; Backup
                </h3>
              </div>

              <div className="rounded-xl bg-[#FEF3C7]/70 border border-[#F5D07A] p-3.5 flex items-start gap-2.5 text-[12.5px] text-[#92400E]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
                <p>
                  You are using <strong>Local Mode</strong>. Clearing browser cache or site data will erase your pantry, meal plan, and tasks. Export a JSON backup or create a free cloud account to keep your data safe.
                </p>
              </div>

              {backupMessage && (
                <p className="text-[12.5px] text-[#365314] bg-[#ECFCCB] border border-[#BEF264] rounded-lg px-3 py-2">
                  {backupMessage}
                </p>
              )}
              {backupError && (
                <p className="text-[12.5px] text-[#991B1B] bg-[#FEE2E2] border border-[#FCA5A5] rounded-lg px-3 py-2">
                  {backupError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={async () => {
                    setBackupError(null);
                    try {
                      const json = await localGuestStore.exportBackupJson();
                      const blob = new Blob([json], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `onestopmealprep-backup-${getLocalDateIso()}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                      setBackupMessage('Downloaded JSON backup file.');
                    } catch (err) {
                      setBackupError(err instanceof Error ? err.message : 'Export failed.');
                    }
                  }}
                  className="h-10 px-3.5 rounded-xl bg-[#FAF7F2] hover:bg-[#F2ECE1] border border-[#D0C6B4] text-[#1C1A17] text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Download className="w-4 h-4 text-[#4D7C0F]" />
                  <span>Export JSON Backup</span>
                </button>

                <label className="h-10 px-3.5 rounded-xl bg-[#FAF7F2] hover:bg-[#F2ECE1] border border-[#D0C6B4] text-[#1C1A17] text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer">
                  <Upload className="w-4 h-4 text-[#4D7C0F]" />
                  <span>Restore from JSON</span>
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setBackupError(null);
                      setBackupMessage(null);
                      try {
                        const text = await file.text();
                        await localGuestStore.importBackupJson(text);
                        if (onImportGuestBackup) await onImportGuestBackup();
                        setBackupMessage('Restored local kitchen backup successfully!');
                      } catch (err) {
                        setBackupError(err instanceof Error ? err.message : 'Invalid backup file.');
                      }
                    }}
                  />
                </label>
              </div>

              {onUpgradeFromGuest && (
                <div className="pt-3 border-t border-[#E4DDD0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-[13.5px] font-semibold text-[#1C1A17]">
                      Sign Up &amp; Save to Cloud
                    </p>
                    <p className="text-[12px] text-[#6B6358]">
                      Migrate your local pantry, shop list, and tasks to a synced account.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onUpgradeFromGuest();
                    }}
                    className="h-9 px-4 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[13px] font-medium shrink-0 transition-colors"
                  >
                    Sign Up &amp; Sync
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Gemini API Key Section */}
          {activeSettingsTab === 'ai' && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
                <h3 className="font-display font-semibold text-[17px] text-[#1C1A17]">
                  Gemini Kitchen Co-pilot
                </h3>
              </div>
              <span className="text-[11.5px] font-medium px-2.5 py-0.5 rounded-full bg-[#F2ECE1] border border-[#E4DDD0] text-[#575148]">
                BYOK Key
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
                className="w-full sm:flex-1 h-11 sm:h-10 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] font-mono-data text-[13px] text-[#1C1A17] placeholder:text-[#6B6358] focus:border-[#4D7C0F] focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingKey}
                className="h-10 px-4 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[13px] font-medium shrink-0 disabled:opacity-60 transition-colors"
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
          )}

          {activeSettingsTab === 'reminders' && onSaveReminderSettings && (
            <section className="space-y-3">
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
                  className="sm:col-span-6 h-10 px-3 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] text-[13px] text-[#1C1A17] placeholder:text-[#6B6358] focus:border-[#4D7C0F] focus:outline-none"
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
                  className="sm:col-span-3 h-10 px-4 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-60 transition-colors"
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

              {/* Phone Push Notifications */}
              <div className="pt-3 border-t border-[#E4DDD0]/70 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
                    <span className="text-[13.5px] font-medium text-[#1C1A17]">
                      Phone PWA Notifications (9:00 AM IST)
                    </span>
                  </div>
                  {pushSubscribed && (
                    <span className="px-2 py-0.5 rounded bg-[#ECFCCB] border border-[#C4E88B] text-[#365314] text-[11px] font-medium">
                      Subscribed
                    </span>
                  )}
                </div>
                <p className="text-[12px] text-[#6B6358]">
                  Works on Android Chrome and iPhone/iPad (after adding the app to your Home Screen).
                </p>

                {!pushSupported ? (
                  <p className="text-[12.5px] text-[#6B6358]">
                    Web Push is not supported in this browser. On iPhone, tap Share → Add to Home Screen first.
                  </p>
                ) : pushConfigured === false ? (
                  <p className="text-[12.5px] text-[#92400E] bg-[#FEF3C7] border border-[#F5D07A] rounded-lg px-3 py-2">
                    Phone push notifications are not configured on this server yet. You can still copy your Morning Digest from the Home tab anytime.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {!pushSubscribed ? (
                      <button
                        type="button"
                        disabled={pushBusy}
                        onClick={async () => {
                          setPushBusy(true);
                          setPushError(null);
                          setPushMessage(null);
                          try {
                            const permission = await Notification.requestPermission();
                            if (permission !== 'granted') {
                              throw new Error('Notification permission was denied in your browser.');
                            }
                            const vapid = await api.getVapidPublicKey();
                            if (!vapid.configured || !vapid.publicKey) {
                              throw new Error('Server VAPID keys are not configured.');
                            }
                            const reg = await navigator.serviceWorker.register('/sw.js');
                            await navigator.serviceWorker.ready;
                            const sub = await reg.pushManager.subscribe({
                              userVisibleOnly: true,
                              applicationServerKey: urlBase64ToUint8Array(vapid.publicKey),
                            });
                            const json = sub.toJSON();
                            if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
                              throw new Error('Could not read browser push keys.');
                            }
                            await api.subscribePush({
                              endpoint: json.endpoint,
                              keys: {
                                p256dh: json.keys.p256dh,
                                auth: json.keys.auth,
                              },
                            });
                            if (onSaveReminderSettings && !remEnabled) {
                              await onSaveReminderSettings({ enabled: true });
                              setRemEnabled(true);
                            }
                            setPushSubscribed(true);
                            setPushMessage('Phone notifications enabled for 9:00 AM daily digest.');
                          } catch (err) {
                            setPushError(
                              err instanceof Error
                                ? err.message
                                : 'Could not enable phone notifications.',
                            );
                          } finally {
                            setPushBusy(false);
                          }
                        }}
                        className="h-9 px-3.5 rounded-lg bg-[#4D7C0F] hover:bg-[#3F6212] text-[#FAF7F2] text-[12.5px] font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
                      >
                        {pushBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>{pushBusy ? 'Enabling…' : 'Enable Phone Notifications'}</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={testingPush}
                          onClick={async () => {
                            setTestingPush(true);
                            setPushError(null);
                            setPushMessage(null);
                            try {
                              const res = await api.sendTestPush();
                              setPushMessage(
                                res.sentCount > 0
                                  ? `Sent test notification to ${res.sentCount} device(s).`
                                  : 'No active device subscriptions found.',
                              );
                            } catch (err) {
                              setPushError(
                                err instanceof Error ? err.message : 'Test push failed.',
                              );
                            } finally {
                              setTestingPush(false);
                            }
                          }}
                          className="h-9 px-3.5 rounded-lg bg-[#FFFFFF] border border-[#D0C6B4] hover:border-[#4D7C0F] text-[#1C1A17] text-[12.5px] font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
                        >
                          {testingPush && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4D7C0F]" />}
                          <span>{testingPush ? 'Sending…' : 'Send Test Notification'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={pushBusy}
                          onClick={async () => {
                            setPushBusy(true);
                            setPushError(null);
                            setPushMessage(null);
                            try {
                              const reg = await navigator.serviceWorker.ready;
                              const sub = await reg.pushManager.getSubscription();
                              if (sub) {
                                await api.unsubscribePush(sub.endpoint);
                                await sub.unsubscribe();
                              }
                              setPushSubscribed(false);
                              setPushMessage('Phone notifications disabled on this device.');
                            } catch (err) {
                              setPushError(
                                err instanceof Error
                                  ? err.message
                                  : 'Could not disable notifications.',
                              );
                            } finally {
                              setPushBusy(false);
                            }
                          }}
                          className="h-9 px-3 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#F5B5B5] text-[#B91C1C] text-[12.5px] font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
                        >
                          {pushBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>Disable</span>
                        </button>
                      </>
                    )}
                  </div>
                )}

                {pushMessage && (
                  <p className="text-[12.5px] text-[#365314] flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                    <span>{pushMessage}</span>
                  </p>
                )}
                {pushError && (
                  <p className="text-[12.5px] text-[#B91C1C]" role="alert">
                    {pushError}
                  </p>
                )}
              </div>
            </section>
          )}

          {activeSettingsTab === 'tips' && (
            <section className="space-y-3 text-[12.5px]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E4DDD0] space-y-1">
                  <div className="font-semibold text-[#1C1A17]">Chat Quick Commands (Offline)</div>
                  <p className="text-[#575148] leading-relaxed">
                    Type <code className="font-mono-data">+1kg tomato</code> or{' '}
                    <code className="font-mono-data">+shampoo</code> to add to Shop List,{' '}
                    <code className="font-mono-data">/cook</code> or{' '}
                    <code className="font-mono-data">/breakfast</code> for ideas, and Tamil aliases like{' '}
                    <em>vengayam, thakkali, keerai</em>.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E4DDD0] space-y-1">
                  <div className="font-semibold text-[#1C1A17]">Recipes &amp; Cook Mode</div>
                  <p className="text-[#575148] leading-relaxed">
                    Use <strong>Basic dish (ingredients only)</strong> for no-step staples,{' '}
                    <strong>Paste Recipe</strong> to auto-fill WhatsApp text, and{' '}
                    <strong>+ Shop List</strong> when finishing Cook Mode. Screen stays awake automatically.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E4DDD0] space-y-1">
                  <div className="font-semibold text-[#1C1A17]">Meal Plan &amp; Batch Prep</div>
                  <p className="text-[#575148] leading-relaxed">
                    Flag busy <strong>Quick-Cook Days</strong> inside Regenerate or Preferences, use{' '}
                    <strong>Copy Day</strong> or <strong>Leftovers</strong> in slots, and tap{' '}
                    <strong>Generate Prep</strong> for remaining days this week.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E4DDD0] space-y-1">
                  <div className="font-semibold text-[#1C1A17]">Offline &amp; Keyboard Shortcuts</div>
                  <p className="text-[#575148] leading-relaxed">
                    Pantry, Shop List, Tasks &amp; Prep edits queue offline and auto-sync online. Desktop keys:{' '}
                    <kbd className="px-1 py-0.5 rounded border border-[#D0C6B4] bg-[#FFFFFF] font-mono-data text-[11px]">/</kbd> search,{' '}
                    <kbd className="px-1 py-0.5 rounded border border-[#D0C6B4] bg-[#FFFFFF] font-mono-data text-[11px]">1</kbd>–
                    <kbd className="px-1 py-0.5 rounded border border-[#D0C6B4] bg-[#FFFFFF] font-mono-data text-[11px]">6</kbd> switch tabs,{' '}
                    <kbd className="px-1 py-0.5 rounded border border-[#D0C6B4] bg-[#FFFFFF] font-mono-data text-[11px]">Esc</kbd> close dialogs.
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
