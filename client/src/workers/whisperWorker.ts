import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';

// Cache model files in Browser Cache API so subsequent loads work 100% offline
env.allowLocalModels = false;
env.useBrowserCache = true;
// Force single-threaded WASM so it works without COOP/COEP SharedArrayBuffer headers
if (env.backends?.onnx?.wasm) {
  env.backends.onnx.wasm.numThreads = 1;
}

// whisper-small (244M params) is 3.3x larger than base and far more accurate on Indian English accents
const MODEL_ID = 'onnx-community/whisper-small';

let transcriberPromise: Promise<AutomaticSpeechRecognitionPipeline> | null = null;

async function getTranscriber(): Promise<AutomaticSpeechRecognitionPipeline> {
  if (!transcriberPromise) {
    transcriberPromise = (
      pipeline('automatic-speech-recognition', MODEL_ID, {
        // q8 on whisper-small (~240MB) gives far better Indian accent accuracy than whisper-base
        dtype: 'q8',
        progress_callback: (info: {
          status?: string;
          file?: string;
          progress?: number;
        }) => {
          self.postMessage({
            type: 'progress',
            status: info.status ?? 'loading',
            file: info.file ?? '',
            progress: typeof info.progress === 'number' ? Math.round(info.progress) : undefined,
          });
        },
      }) as Promise<AutomaticSpeechRecognitionPipeline>
    ).catch((err) => {
      transcriberPromise = null;
      throw err;
    });
  }
  return transcriberPromise;
}

self.addEventListener('message', async (event: MessageEvent) => {
  const msg = event.data as
    | { type: 'preload' }
    | { type: 'transcribe'; audio: Float32Array };

  if (msg.type === 'preload') {
    try {
      await getTranscriber();
      self.postMessage({ type: 'ready' });
    } catch (err) {
      self.postMessage({
        type: 'error',
        error: err instanceof Error ? err.message : 'Failed to load Whisper model',
      });
    }
    return;
  }

  if (msg.type === 'transcribe') {
    try {
      const transcriber = await getTranscriber();
      self.postMessage({ type: 'ready' });
      const output = await transcriber(msg.audio, {
        language: 'english',
        task: 'transcribe',
      } as Record<string, unknown>);
      const rawText = Array.isArray(output)
        ? output.map((o) => o.text).join(' ').trim()
        : (output.text ?? '').trim();
      const text = rawText
        .replace(/\[(?:BLANK_AUDIO|SILENCE|INAUDIBLE|NOISE|MUSIC)\]/gi, '')
        .replace(/\((?:music|silence|applause|laughter|sighs?)\)/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      self.postMessage({ type: 'result', text });
    } catch (err) {
      self.postMessage({
        type: 'error',
        error: err instanceof Error ? err.message : 'Transcription failed',
      });
    }
  }
});
