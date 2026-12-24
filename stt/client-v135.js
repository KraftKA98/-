// 164.3.89 (аудит, п. 197): своя папка с моделью — speechModelBase в config.js; пусто — Hugging Face.
const modelBase = () => { const base = globalThis.HOCHU_CONFIG?.speechModelBase; return base ? new URL(base.replace(/\/?$/, '/'), document.baseURI).href : ''; };
export class LocalSpeechClient {
  constructor() { this.worker = null; this.active = null; this.serial = 0; this.idle = null; }
  stop(reason = 'cancelled') {
    clearTimeout(this.idle);
    this.worker?.terminate(); this.worker = null;
    if (this.active) { clearTimeout(this.active.timer); this.active.reject(Object.assign(Error(reason), { code: reason })); this.active = null; }
  }
  transcribe(samples, progress) {
    if (this.active) return Promise.reject(Error('busy'));
    clearTimeout(this.idle);
    if (!this.worker) {
      this.worker = new Worker(new URL('./worker-v135.js?v=164', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data }) => {
        const job = this.active;
        if (!job || data?.id !== job.id) return;
        if (data.type === 'progress') { job.progress(data); return; }
        if (!['done', 'error'].includes(data.type)) return;
        this.active = null; clearTimeout(job.timer);
        if (data.type === 'done') {
          job.resolve(data.text);
          this.idle = setTimeout(() => this.stop(), 60000);
        } else { this.worker?.terminate(); this.worker = null; job.reject(Error('recognition_failed')); }
      };
      this.worker.onerror = () => {
        const job = this.active; this.active = null; this.worker?.terminate(); this.worker = null;
        if (job) { clearTimeout(job.timer); job.reject(Error('model_unavailable')); }
      };
    }
    const id = ++this.serial;
    return new Promise((resolve, reject) => {
      this.active = { id, resolve, reject, progress, timer: setTimeout(() => {
        this.stop('timeout');
      }, 10 * 60 * 1000) };
      this.worker.postMessage({ type: 'transcribe', id, samples, base: modelBase() }, [samples.buffer]);
    });
  }
}

export async function decodeVoice(bytes) {
  const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  const Live = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Offline && !Live) throw Object.assign(Error('unsupported_browser'), { code: 'unsupported_browser' });
  const context = Offline ? new Offline(1, 16000, 16000) : new Live({ sampleRate: 16000 });
  try {
    const audio = await context.decodeAudioData(bytes);
    if (!Number.isFinite(audio.duration) || audio.duration < 0.1 || audio.duration > 181) throw Object.assign(Error('duration'), { code: 'duration' });
    if (audio.sampleRate !== 16000) throw Error('sample_rate');
    const mono = new Float32Array(audio.length);
    for (let channel = 0; channel < audio.numberOfChannels; channel++) {
      const values = audio.getChannelData(channel);
      for (let i = 0; i < mono.length; i++) mono[i] += values[i] / audio.numberOfChannels;
    }
    return mono;
  } finally { await context.close?.(); }
}
