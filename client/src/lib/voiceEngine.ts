type ProgressHandler = (info: { progress?: number; status: string; file?: string }) => void;

const MODEL_READY_KEY = 'onestopmealprep:whisperSmallReady';

/**
 * Clean up common speech-to-text misrecognitions for Indian English kitchen queries.
 */
function normalizeKitchenTranscript(raw: string): string {
  return raw
    .replace(/\bhigh[\s-]+proteins\b/gi, 'high protein')
    .replace(/\b(?:rates|wedge|wedges|vedge|with|which|wage)\s+(breakfast|lunch|dinner|meal|meals|dish|dishes|recipes?)\b/gi, 'veg $1')
    .replace(/\b(breakfast|lunch|dinner|meal|meals|dish|dishes|recipe|recipes)\s+(?:radius|ideals|idols)\b/gi, '$1 ideas')
    .replace(/\bhigh[\s-]+protein\s+(?:rates|wedge|wedges|with)\b/gi, 'high protein veg')
    .replace(/\b(?:dosha|thosha|thosai)\b/gi, 'dosai')
    .replace(/\b(?:idly|italy)\b/gi, 'idli')
    .replace(/\b(?:sambhar|summer)\s+(powder|rice|sadam)\b/gi, 'sambar $1')
    .replace(/\s+/g, ' ')
    .trim();
}

let workerInstance: Worker | null = null;
let modelReady =
  typeof window !== 'undefined' &&
  window.localStorage.getItem(MODEL_READY_KEY) === '1';

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(
      new URL('../workers/whisperWorker.ts', import.meta.url),
      { type: 'module' },
    );
  }
  return workerInstance;
}

export function isWhisperCached(): boolean {
  return modelReady;
}

export function preloadWhisperModel(onProgress?: ProgressHandler): Promise<void> {
  const worker = getWorker();
  return new Promise((resolve, reject) => {
    function handleMessage(e: MessageEvent) {
      const data = e.data as {
        type: string;
        progress?: number;
        status?: string;
        file?: string;
        error?: string;
      };
      if (data.type === 'progress') {
        onProgress?.({
          progress: data.progress,
          status: data.status ?? 'loading',
          file: data.file,
        });
      } else if (data.type === 'ready') {
        modelReady = true;
        try {
          window.localStorage.setItem(MODEL_READY_KEY, '1');
        } catch {
          // Ignore storage error
        }
        worker.removeEventListener('message', handleMessage);
        resolve();
      } else if (data.type === 'error') {
        worker.removeEventListener('message', handleMessage);
        reject(new Error(data.error || 'Failed to load Whisper model'));
      }
    }
    worker.addEventListener('message', handleMessage);
    worker.postMessage({ type: 'preload' });
  });
}

async function decodeBlobTo16kMono(blob: Blob): Promise<Float32Array> {
  if (blob.size < 200) {
    throw new Error('Recording was too short. Hold or speak for at least 1 second.');
  }
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  // Decode using native device sample rate first (avoids Windows driver 16kHz rejections)
  const ctx = new AudioCtx();
  try {
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const targetLength = Math.max(1, Math.ceil(audioBuffer.duration * 16000));
    const offline = new OfflineAudioContext(1, targetLength, 16000);
    const source = offline.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    const samples = new Float32Array(rendered.getChannelData(0));

    // Peak-normalize quiet laptop/phone mic recordings so Whisper hears speech clearly
    let maxAbs = 0;
    for (let i = 0; i < samples.length; i += 1) {
      const a = Math.abs(samples[i]);
      if (a > maxAbs) maxAbs = a;
    }
    if (maxAbs < 0.002) {
      throw new Error('Microphone audio was silent. Check your mic input device.');
    }
    if (maxAbs < 0.8) {
      const gain = Math.min(4, 0.8 / maxAbs);
      for (let i = 0; i < samples.length; i += 1) {
        samples[i] *= gain;
      }
    }
    return samples;
  } finally {
    await ctx.close();
  }
}

export async function transcribeAudioWithWhisper(
  blob: Blob,
  onProgress?: ProgressHandler,
): Promise<string> {
  const audio = await decodeBlobTo16kMono(blob);
  const worker = getWorker();

  return new Promise((resolve, reject) => {
    function handleMessage(e: MessageEvent) {
      const data = e.data as {
        type: string;
        text?: string;
        progress?: number;
        status?: string;
        file?: string;
        error?: string;
      };
      if (data.type === 'progress') {
        onProgress?.({
          progress: data.progress,
          status: data.status ?? 'loading',
          file: data.file,
        });
      } else if (data.type === 'ready') {
        modelReady = true;
        try {
          window.localStorage.setItem(MODEL_READY_KEY, '1');
        } catch {
          // Ignore
        }
      } else if (data.type === 'result') {
        worker.removeEventListener('message', handleMessage);
        resolve(normalizeKitchenTranscript(data.text ?? ''));
      } else if (data.type === 'error') {
        worker.removeEventListener('message', handleMessage);
        reject(new Error(data.error || 'Transcription error'));
      }
    }
    worker.addEventListener('message', handleMessage);
    worker.postMessage({ type: 'transcribe', audio }, [audio.buffer]);
  });
}

export interface AudioInputDevice {
  deviceId: string;
  label: string;
}

export async function listAudioInputDevices(): Promise<AudioInputDevice[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((d) => d.kind === 'audioinput')
    .map((d, idx) => ({
      deviceId: d.deviceId,
      label: d.label || `Microphone ${idx + 1}`,
    }));
}

export interface MicSession {
  deviceLabel: string;
  stop: () => Promise<Blob>;
  cancel: () => void;
}

export async function startMicRecording(deviceId?: string): Promise<MicSession> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone capture is not supported in this browser.');
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
  const deviceLabel = stream.getAudioTracks()[0]?.label || 'Default Microphone';
  const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : MediaRecorder.isTypeSupported('audio/webm')
      ? 'audio/webm'
      : '';

  const recorder = mimeType
    ? new MediaRecorder(stream, { mimeType })
    : new MediaRecorder(stream);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  recorder.start(250);

  return {
    deviceLabel,
    stop: () =>
      new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
        };
        if (recorder.state !== 'inactive') {
          recorder.stop();
        } else {
          stream.getTracks().forEach((t) => t.stop());
          resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
        }
      }),
    cancel: () => {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}

export interface BrowserSpeechSession {
  stop: () => void;
}

export function isBrowserSpeechSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function startIndianSpeechRecognition(callbacks: {
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}): BrowserSpeechSession {
  const w = window as unknown as {
    SpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      continuous: boolean;
      maxAlternatives: number;
      onresult: ((ev: {
        resultIndex: number;
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void) | null;
      onerror: ((ev: { error: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    webkitSpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      continuous: boolean;
      maxAlternatives: number;
      onresult: ((ev: {
        resultIndex: number;
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void) | null;
      onerror: ((ev: { error: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
  };

  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) {
    throw new Error('Browser SpeechRecognition is not supported.');
  }

  const rec = new Ctor();
  rec.lang = 'en-IN';
  rec.interimResults = true;
  rec.continuous = true;
  rec.maxAlternatives = 1;

  let finalTranscript = '';

  rec.onresult = (ev) => {
    let interim = '';
    for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
      const res = ev.results[i];
      const text = res[0]?.transcript ?? '';
      if (res.isFinal) {
        finalTranscript += (finalTranscript ? ' ' : '') + text.trim();
      } else {
        interim += text;
      }
    }
    const combined = `${finalTranscript}${interim ? ` ${interim}` : ''}`.trim();
    if (combined) callbacks.onInterim(combined);
  };

  rec.onerror = (ev) => {
    if (ev.error === 'not-allowed') {
      callbacks.onError('Microphone permission denied.');
    } else if (ev.error === 'network') {
      callbacks.onError('Browser speech needs internet — switch to Offline Whisper.');
    } else if (ev.error !== 'aborted') {
      callbacks.onError(`Speech error: ${ev.error}`);
    }
  };

  rec.onend = () => {
    if (finalTranscript.trim()) {
      callbacks.onFinal(finalTranscript.trim());
    }
    callbacks.onEnd();
  };

  rec.start();
  return {
    stop: () => {
      try {
        rec.stop();
      } catch {
        // Ignore already stopped
      }
    },
  };
}

export function speakIndianEnglish(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const clean = text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/[#•`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return;

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(clean);
  const voices = window.speechSynthesis.getVoices();
  const indianVoice =
    voices.find((v) => v.lang.toLowerCase() === 'en-in') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en-in')) ||
    voices.find((v) => v.name.toLowerCase().includes('india'));
  if (indianVoice) {
    utterance.voice = indianVoice;
  }
  utterance.lang = 'en-IN';
  utterance.rate = 1.0;
  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}
