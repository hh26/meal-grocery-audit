import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowUp,
  Bot,
  Check,
  Loader2,
  Mic,
  Play,
  Settings,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  isBrowserSpeechSupported,
  isWhisperCached,
  listAudioInputDevices,
  speakIndianEnglish,
  startIndianSpeechRecognition,
  startMicRecording,
  stopSpeaking,
  transcribeAudioWithWhisper,
  type AudioInputDevice,
  type BrowserSpeechSession,
  type MicSession,
} from '../lib/voiceEngine';
import type {
  ChatActionRecipe,
  ChatMessage,
  ChatMode,
  RecipeSuggestion,
} from '../types/api';

const QUICK_PROMPTS = [
  'What can I cook right now?',
  'I bought 250g paneer & 1 bunch dhania',
  'Add 1L milk & bhindi to list',
  'High-protein veg breakfast ideas',
] as const;

interface ChatCopilotPanelProps {
  open: boolean;
  messages: ChatMessage[];
  mode: ChatMode;
  loading: boolean;
  sending: boolean;
  error: string | null;
  allRecipes: RecipeSuggestion[];
  onClose: () => void;
  onOpenSettings: () => void;
  onSendMessage: (message: string) => Promise<void>;
  onClearHistory: () => Promise<void>;
  onOpenRecipe: (recipe: RecipeSuggestion) => void;
  onStartCookMode: (recipe: RecipeSuggestion) => void;
}

export function ChatCopilotPanel({
  open,
  messages,
  mode,
  loading,
  sending,
  error,
  allRecipes,
  onClose,
  onOpenSettings,
  onSendMessage,
  onClearHistory,
  onOpenRecipe,
  onStartCookMode,
}: ChatCopilotPanelProps) {
  const [draft, setDraft] = useState('');
  const [clearing, setClearing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceProgress, setVoiceProgress] = useState<number | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [whisperCached, setWhisperCached] = useState(() => isWhisperCached());
  const browserSpeechOk = isBrowserSpeechSupported();
  const [voiceEngine, setVoiceEngine] = useState<'whisper' | 'indian_en'>(() =>
    browserSpeechOk && navigator.onLine ? 'indian_en' : 'whisper',
  );
  const [micDevices, setMicDevices] = useState<AudioInputDevice[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>('');
  const [activeMicLabel, setActiveMicLabel] = useState<string>('');
  const [lastClipUrl, setLastClipUrl] = useState<string | null>(null);
  const micSessionRef = useRef<MicSession | null>(null);
  const speechSessionRef = useRef<BrowserSpeechSession | null>(null);
  const draftBeforeSpeechRef = useRef('');
  const lastSpokenIdRef = useRef<number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, open, sending]);

  useEffect(() => {
    if (!autoSpeak || messages.length === 0) return;
    const latest = messages[messages.length - 1];
    if (
      latest.role === 'assistant' &&
      latest.id !== lastSpokenIdRef.current
    ) {
      lastSpokenIdRef.current = latest.id;
      speakIndianEnglish(latest.content);
    }
  }, [messages, autoSpeak]);

  useEffect(() => {
    return () => {
      micSessionRef.current?.cancel();
      speechSessionRef.current?.stop();
      stopSpeaking();
    };
  }, []);

  if (!open) return null;

  function resolveRecipe(candidate: {
    id?: number;
    title?: string;
  }): RecipeSuggestion | null {
    if (candidate.id !== undefined) {
      const byId = allRecipes.find((r) => r.id === candidate.id);
      if (byId) return byId;
    }
    if (candidate.title) {
      const lower = candidate.title.trim().toLowerCase();
      const byTitle = allRecipes.find(
        (r) =>
          r.title.toLowerCase() === lower ||
          r.title.toLowerCase().includes(lower),
      );
      if (byTitle) return byTitle;
    }
    return null;
  }

  async function submitText(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setDraft('');
    await onSendMessage(trimmed);
  }

  async function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    await submitText(draft);
  }

  async function handleClear() {
    setClearing(true);
    try {
      await onClearHistory();
    } finally {
      setClearing(false);
    }
  }

  async function handleToggleMic() {
    if (transcribing || sending) return;
    setVoiceError(null);

    if (voiceEngine === 'indian_en' && browserSpeechOk) {
      if (recording) {
        speechSessionRef.current?.stop();
        speechSessionRef.current = null;
        setRecording(false);
        return;
      }
      try {
        draftBeforeSpeechRef.current = draft.trim();
        const session = startIndianSpeechRecognition({
          onInterim: (text) => {
            const prefix = draftBeforeSpeechRef.current;
            setDraft(prefix ? `${prefix} ${text}` : text);
          },
          onFinal: (text) => {
            const prefix = draftBeforeSpeechRef.current;
            setDraft(prefix ? `${prefix} ${text}` : text);
          },
          onError: (msg) => {
            setVoiceError(msg);
          },
          onEnd: () => {
            speechSessionRef.current = null;
            setRecording(false);
          },
        });
        speechSessionRef.current = session;
        setRecording(true);
      } catch (err) {
        setVoiceError(
          err instanceof Error ? err.message : 'Could not start Indian English speech.',
        );
      }
      return;
    }

    if (recording) {
      const session = micSessionRef.current;
      micSessionRef.current = null;
      setRecording(false);
      if (!session) return;

      setTranscribing(true);
      try {
        const blob = await session.stop();
        if (lastClipUrl) URL.revokeObjectURL(lastClipUrl);
        setLastClipUrl(URL.createObjectURL(blob));
        const text = await transcribeAudioWithWhisper(blob, (info) => {
          if (typeof info.progress === 'number') {
            setVoiceProgress(info.progress);
          }
        });
        setWhisperCached(true);
        setVoiceProgress(null);
        if (text) {
          setDraft((prev) => (prev ? `${prev} ${text}` : text));
        } else {
          setVoiceError('No speech detected. Try speaking closer to the mic.');
        }
      } catch (err) {
        setVoiceProgress(null);
        setVoiceError(
          err instanceof Error
            ? err.message
            : 'Offline Whisper transcription failed.',
        );
      } finally {
        setTranscribing(false);
      }
      return;
    }

    try {
      const session = await startMicRecording(selectedMicId || undefined);
      micSessionRef.current = session;
      setActiveMicLabel(session.deviceLabel);
      setRecording(true);
      void listAudioInputDevices().then((devs) => {
        if (devs.length > 0) setMicDevices(devs);
      });
    } catch (err) {
      setVoiceError(
        err instanceof Error
          ? err.message
          : 'Microphone access denied or unavailable.',
      );
    }
  }

  const panelBody = (
    <div className="flex flex-col h-full bg-[#FFFFFF]">
      {/* Co-pilot Header */}
      <div className="px-4 py-3 bg-[#FAF7F2] border-b border-[#E4DDD0] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Bot className="w-4 h-4 text-[#4D7C0F] shrink-0" strokeWidth={1.75} />
          <h2 className="font-display font-semibold text-[16px] text-[#1C1A17] truncate">
            Kitchen Co-pilot
          </h2>
          <span
            className={`px-2 py-0.5 rounded text-[11px] font-medium border shrink-0 ${
              mode === 'gemini'
                ? 'bg-[#ECFCCB] text-[#365314] border-[#C4E88B]'
                : 'bg-[#F2ECE1] text-[#575148] border-[#E4DDD0]'
            }`}
          >
            {mode === 'gemini' ? 'Gemini 4 Hydrogen' : 'Offline Smart'}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              const next = !autoSpeak;
              setAutoSpeak(next);
              if (!next) stopSpeaking();
            }}
            title={autoSpeak ? 'Mute spoken replies' : 'Speak replies aloud (offline en-IN)'}
            aria-label={autoSpeak ? 'Mute spoken replies' : 'Speak replies aloud'}
            aria-pressed={autoSpeak}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
              autoSpeak
                ? 'bg-[#ECFCCB] text-[#365314]'
                : 'text-[#575148] hover:text-[#1C1A17] hover:bg-[#F2ECE1]'
            }`}
          >
            {autoSpeak ? (
              <Volume2 className="w-4 h-4" strokeWidth={1.75} />
            ) : (
              <VolumeX className="w-4 h-4" strokeWidth={1.75} />
            )}
          </button>

          <button
            type="button"
            onClick={handleClear}
            disabled={clearing || messages.length === 0}
            title="Clear chat history"
            aria-label="Clear chat history"
            className="w-8 h-8 rounded-lg text-[#575148] hover:text-[#B91C1C] hover:bg-[#FEE2E2]/60 flex items-center justify-center disabled:opacity-40 transition-colors"
          >
            <Trash2 className="w-4 h-4" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            title="Kitchen & AI Settings"
            aria-label="Open kitchen settings"
            className="w-8 h-8 rounded-lg text-[#575148] hover:text-[#1C1A17] hover:bg-[#F2ECE1] flex items-center justify-center transition-colors"
          >
            <Settings className="w-4 h-4" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Co-pilot"
            className="w-8 h-8 rounded-lg text-[#575148] hover:text-[#1C1A17] hover:bg-[#F2ECE1] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {loading && messages.length === 0 ? (
          <div className="space-y-3">
            <div className="h-14 rounded-xl bg-[#F2ECE1]/70 animate-pulse" />
            <div className="h-20 rounded-xl bg-[#F2ECE1]/50 animate-pulse" />
          </div>
        ) : messages.length === 0 ? (
          <div className="py-6 text-center space-y-2">
            <p className="font-display font-semibold text-[16px] text-[#1C1A17]">
              Your Indian Kitchen Co-pilot
            </p>
            <p className="text-[13px] text-[#575148] max-w-[34ch] mx-auto">
              Tell me what you bought, ask what to cook right now, or add items to your shop list. Everything updates live.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';

            // Collect unique clickable recipe links from actions
            const recipeSuggestions: ChatActionRecipe[] = [];
            const seenRecipeIds = new Set<number>();
            for (const act of msg.actions) {
              if (act.recipes) {
                for (const r of act.recipes) {
                  if (!seenRecipeIds.has(r.id)) {
                    seenRecipeIds.add(r.id);
                    recipeSuggestions.push(r);
                  }
                }
              }
              if (act.recipeId !== undefined || act.recipeTitle) {
                const resolved = resolveRecipe({
                  id: act.recipeId,
                  title: act.recipeTitle,
                });
                if (resolved && !seenRecipeIds.has(resolved.id)) {
                  seenRecipeIds.add(resolved.id);
                  recipeSuggestions.push({
                    id: resolved.id,
                    title: resolved.title,
                    cuisine: resolved.cuisine,
                    matchPercent: resolved.matchPercent,
                    totalMinutes:
                      resolved.prep_minutes + resolved.cook_minutes,
                  });
                }
              }
            }

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-[14px] leading-relaxed ${
                    isUser
                      ? 'bg-[#4D7C0F] text-[#FAF7F2]'
                      : 'bg-[#FAF7F2] border border-[#E4DDD0] text-[#1C1A17]'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                </div>

                {/* Inline Action Badges */}
                {!isUser && msg.actions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5 max-w-[95%]">
                    {msg.actions.map((action, idx) => (
                      <span
                        key={`${action.type}-${idx}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#ECFCCB] border border-[#C4E88B] text-[11px] font-medium text-[#365314]"
                      >
                        <Check className="w-3 h-3" strokeWidth={2.25} />
                        <span>{action.label}</span>
                      </span>
                    ))}
                  </div>
                )}

                {/* Clickable Recipe Suggestion Rows */}
                {!isUser && recipeSuggestions.length > 0 && (
                  <div className="mt-2 w-full rounded-xl border border-[#E4DDD0] bg-[#FFFFFF] divide-y divide-[#E4DDD0] overflow-hidden">
                    {recipeSuggestions.slice(0, 4).map((rec) => {
                      const fullRecipe = resolveRecipe({
                        id: rec.id,
                        title: rec.title,
                      });
                      return (
                        <div
                          key={rec.id}
                          className="px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <button
                            type="button"
                            disabled={!fullRecipe}
                            onClick={() => fullRecipe && onOpenRecipe(fullRecipe)}
                            className="min-w-0 text-left flex-1 hover:text-[#4D7C0F] transition-colors"
                          >
                            <div className="text-[13px] font-medium text-[#1C1A17] truncate">
                              {rec.title}
                            </div>
                            <div className="text-[11px] text-[#575148] font-mono-data">
                              {[
                                rec.cuisine,
                                rec.totalMinutes ? `${rec.totalMinutes}m` : null,
                                rec.matchPercent !== undefined
                                  ? `${rec.matchPercent}% match`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          </button>

                          {fullRecipe && (
                            <button
                              type="button"
                              onClick={() => onStartCookMode(fullRecipe)}
                              title="Start Cook Mode"
                              className="h-7 px-2 rounded bg-[#ECFCCB] border border-[#C4E88B] hover:border-[#4D7C0F] text-[#365314] text-[11px] font-medium inline-flex items-center gap-1 shrink-0"
                            >
                              <Play className="w-2.5 h-2.5" strokeWidth={2} />
                              <span>Cook</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex items-start">
            <div className="px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#E4DDD0] text-[13px] text-[#575148]">
              Thinking in your kitchen…
            </div>
          </div>
        )}

        {error && (
          <div className="px-3 py-2 rounded-lg bg-[#FEE2E2] border border-[#F5B5B5] text-[12px] text-[#7F1D1D]">
            {error}
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Suggestive Quick-Prompt Chips & Composer */}
      <div className="p-3 bg-[#FAF7F2] border-t border-[#E4DDD0] space-y-2.5 shrink-0">
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={sending}
              onClick={() => submitText(prompt)}
              className="px-2.5 py-1 rounded-md bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#4D7C0F] text-[11px] font-medium text-[#1C1A17] text-left transition-colors disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="text-[#7A7267]">Voice Engine:</span>
          <div className="inline-flex rounded-md border border-[#E4DDD0] bg-[#FFFFFF] p-0.5">
            {browserSpeechOk && (
              <button
                type="button"
                disabled={recording || transcribing}
                onClick={() => setVoiceEngine('indian_en')}
                className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                  voiceEngine === 'indian_en'
                    ? 'bg-[#4D7C0F] text-[#FAF7F2]'
                    : 'text-[#575148] hover:text-[#1C1A17]'
                }`}
              >
                Indian EN (Live)
              </button>
            )}
            <button
              type="button"
              disabled={recording || transcribing}
              onClick={() => setVoiceEngine('whisper')}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                voiceEngine === 'whisper'
                  ? 'bg-[#4D7C0F] text-[#FAF7F2]'
                  : 'text-[#575148] hover:text-[#1C1A17]'
              }`}
            >
              Whisper ONNX (Offline)
            </button>
          </div>
        </div>

        {recording && (
          <div className="px-2.5 py-1.5 rounded-lg bg-[#FEE2E2] border border-[#F5B5B5] text-[12px] text-[#991B1B] flex items-center justify-between">
            <span>Listening… tap Stop when done speaking.</span>
            <span className="w-2 h-2 rounded-full bg-[#B91C1C] animate-pulse" />
          </div>
        )}

        {transcribing && (
          <div className="px-2.5 py-1.5 rounded-lg bg-[#ECFCCB] border border-[#C4E88B] text-[12px] text-[#365314] flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" strokeWidth={2} />
            <span>
              {voiceProgress !== null
                ? `Loading offline Whisper ONNX model… ${voiceProgress}%`
                : 'Transcribing on-device with Whisper…'}
            </span>
          </div>
        )}

        {voiceError && (
          <div className="px-2.5 py-1.5 rounded-lg bg-[#FEE2E2] border border-[#F5B5B5] text-[12px] text-[#7F1D1D]">
            {voiceError}
          </div>
        )}

        {(activeMicLabel || lastClipUrl || micDevices.length > 1) && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#575148]">
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              {micDevices.length > 1 ? (
                <select
                  value={selectedMicId}
                  onChange={(e) => setSelectedMicId(e.target.value)}
                  aria-label="Select microphone"
                  className="h-6 max-w-[200px] rounded border border-[#E4DDD0] bg-[#FFFFFF] px-1.5 text-[11px] text-[#1C1A17]"
                >
                  <option value="">Default Mic</option>
                  {micDevices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="truncate">Mic: {activeMicLabel}</span>
              )}
            </div>
            {lastClipUrl && (
              <button
                type="button"
                onClick={() => {
                  const audio = new Audio(lastClipUrl);
                  void audio.play();
                }}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4D7C0F] hover:underline shrink-0"
              >
                <Play className="w-3 h-3" strokeWidth={2} />
                Play last clip
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleMic}
            disabled={sending || transcribing}
            title={
              recording
                ? 'Stop recording & transcribe'
                : whisperCached
                  ? 'Offline Voice Input (Whisper ONNX ready)'
                  : 'Voice Input (downloads ~40MB Whisper ONNX model once)'
            }
            aria-label={recording ? 'Stop recording' : 'Start voice input'}
            className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 transition-colors disabled:opacity-40 ${
              recording
                ? 'bg-[#B91C1C] border-[#B91C1C] text-[#FAF7F2]'
                : 'bg-[#FFFFFF] border-[#E4DDD0] hover:border-[#4D7C0F] text-[#1C1A17]'
            }`}
          >
            {transcribing ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#4D7C0F]" strokeWidth={2} />
            ) : recording ? (
              <Square className="w-4 h-4 fill-current" strokeWidth={1.75} />
            ) : (
              <Mic className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
            )}
          </button>

          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              recording
                ? 'Listening…'
                : 'Ask or speak (e.g. "I bought 1kg vengayam")…'
            }
            aria-label="Message Kitchen Co-pilot"
            disabled={sending}
            className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] text-[14px] text-[#1C1A17] placeholder:text-[#7A7267] focus:border-[#4D7C0F] focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            aria-label="Send message"
            className="w-10 h-10 rounded-lg bg-[#4D7C0F] hover:bg-[#65A30D] text-[#FAF7F2] flex items-center justify-center shrink-0 disabled:opacity-40 transition-colors"
          >
            <ArrowUp className="w-4 h-4" strokeWidth={2} />
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Persistent Collapsible Right Rail */}
      <aside
        aria-label="Kitchen AI Co-pilot"
        className="hidden lg:flex lg:flex-col lg:w-[372px] lg:shrink-0 lg:sticky lg:top-0 lg:h-[100dvh] border-l border-[#E4DDD0] z-30"
      >
        {panelBody}
      </aside>

      {/* Mobile Slide-up Drawer */}
      <div
        className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end"
        role="dialog"
        aria-modal="true"
        aria-label="Kitchen AI Co-pilot"
      >
        <div
          className="fixed inset-0 bg-[#1C1A17]/35"
          onClick={onClose}
          aria-hidden="true"
        />
        <div className="relative z-10 h-[86dvh] w-full rounded-t-2xl border-t border-[#E4DDD0] overflow-hidden shadow-[0_-8px_24px_rgba(28,26,23,0.12)]">
          {panelBody}
        </div>
      </div>
    </>
  );
}
