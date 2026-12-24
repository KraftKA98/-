import { pipeline, env } from './transformers-3.8.1.min.js';
import { assessSpeech } from './quality-v137.js';

// Only public, pinned model files are fetched. Voice samples never leave this worker/device.
const MODEL = 'onnx-community/whisper-tiny';
const REVISION = 'ff4177021cc41f7db950912b73ea4fdf7d01d8e7';
const assets = new URL('./', import.meta.url);
// 164.3.89 (аудит, п. 197): адрес модели — Hugging Face или своя папка из config.js (speechModelBase); запросы — только туда.
let modelHost = 'https://huggingface.co/';
const modelUrl = () => modelHost + MODEL + '/resolve/' + REVISION + '/';
const nativeFetch = self.fetch.bind(self);
self.fetch = (input, init) => {
  const request = new Request(input, init), url = new URL(request.url);
  if (!['GET', 'HEAD'].includes(request.method) || !(
    url.origin === assets.origin && url.pathname.startsWith(assets.pathname)
    || url.href.startsWith(modelUrl())
  )) return Promise.reject(Error('Unexpected speech-model request'));
  return nativeFetch(request);
};
env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.wasmPaths = assets.href;
env.backends.onnx.wasm.numThreads = 1; // Works without SharedArrayBuffer and cross-origin isolation.
env.backends.onnx.wasm.proxy = false;
let recognizer = null, busy = false;

self.onmessage = async ({ data }) => {
  if (data?.type !== 'transcribe' || busy || !(data.samples instanceof Float32Array)
      || data.samples.length < 1600 || data.samples.length > 16000 * 181) return;
  busy = true;
  if (!recognizer && data.base) modelHost = data.base;
  env.remoteHost = modelHost;
  const id = data.id, files = new Map();
  const post = (type, extra = {}) => self.postMessage({ type, id, ...extra });
  try {
    const quality=assessSpeech(data.samples);
    if(!quality.speech){post('done',{text:''});return;}
    if(quality.peak>0&&quality.peak<0.2){const gain=Math.min(20,0.8/quality.peak);for(let i=0;i<data.samples.length;i++)data.samples[i]*=gain;}
    if (!recognizer) {
      post('progress', { phase: 'model', loaded: 0 });
      recognizer = await pipeline('automatic-speech-recognition', MODEL, {
        revision: REVISION, device: 'wasm', dtype: 'q8',
        progress_callback: event => {
          if (event.file && Number.isFinite(event.loaded)) files.set(event.file, event.loaded);
          post('progress', { phase: 'model', loaded: [...files.values()].reduce((a, b) => a + b, 0), fileLoaded:event.loaded, fileTotal:event.total });
        },
      });
    }
    post('progress', { phase: 'recognize', chunks: 0 });
    let chunks = 0;
    const result = await recognizer(data.samples, {
      language: 'ru', task: 'transcribe', chunk_length_s: 25, stride_length_s: 4,
      return_timestamps: false, max_new_tokens: 224,
      chunk_callback: () => post('progress', { phase: 'recognize', chunks: ++chunks }),
    });
    post('done', { text: String(result?.text || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, 8000) });
  } catch {
    recognizer = null;
    post('error');
  } finally {
    data.samples.fill(0);
    busy = false;
  }
};
