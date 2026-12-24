// ГИММИ 164.3.89 (аудит, п. 197) на закрытом стенде, Chromium: модель речи со своего хостинга.
//  · с адресом в config.js браузер берёт модель только оттуда, к Hugging Face не обращается; без адреса — как раньше;
//  · перечень файлов в scripts/speech-model-v164.mjs совпадает с тем, что запрашивает распознавание.
// Настоящей модели на стенде нет: файлы — заглушки, поэтому проверяются адреса, а не качество распознавания.
// Запуск: STAND_DB=gimi_ci node supabase/tests/speech_model_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8762), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 900))); };
const JSON_STUBS = {
  'config.json': { model_type: 'whisper', architectures: ['WhisperForConditionalGeneration'], decoder_layers: 1, decoder_attention_heads: 1, d_model: 8, encoder_layers: 1, encoder_attention_heads: 1 },
  'generation_config.json': {}, 'preprocessor_config.json': { feature_extractor_type: 'WhisperFeatureExtractor', processor_class: 'WhisperProcessor', n_fft: 400, feature_size: 80, hop_length: 160, sampling_rate: 16000 },
  'tokenizer_config.json': { tokenizer_class: 'WhisperTokenizer' },
  'tokenizer.json': { version: '1.0', added_tokens: [], normalizer: null, pre_tokenizer: null, post_processor: null, decoder: null, model: { type: 'BPE', vocab: { a: 0 }, merges: [] } }
};

(async () => {
  const { FILES, ROOT } = await import('../../scripts/speech-model-v164.mjs');
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    for (const own of [true, false]) {
      const tag = own ? 'свой хостинг' : 'без адреса', st = await S.openBrowser(browser, { origin: ORIGIN }), asked = [];
      const stub = route => {
        const url = new URL(route.request().url()), file = url.pathname.split('/resolve/')[1]?.split('/').slice(1).join('/') || url.pathname;
        asked.push([url.origin === ORIGIN.slice(0, -1) ? 'сайт' : url.host, url.pathname, file]);
        const json = JSON_STUBS[file];
        return route.fulfill(json ? { status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(json) }
          : { status: 200, contentType: 'application/octet-stream', headers: { 'access-control-allow-origin': '*' }, body: Buffer.alloc(16) });
      };
      await st.ctx.route('**/models/**', stub);
      await st.ctx.route(/huggingface\.co|hf\.co/, stub);
      const page = await st.open('');
      const result = await page.evaluate(async base => {
        window.HOCHU_CONFIG.speechModelBase = base;
        const { LocalSpeechClient } = await import('./stt/client-v135.js?v=164');
        const samples = new Float32Array(16000 * 2);
        for (let i = 0; i < samples.length; i++) samples[i] = 0.5 * Math.sin(2 * Math.PI * 140 * i / 16000) * (0.6 + 0.4 * Math.sin(i / 1500));
        const client = new LocalSpeechClient();
        return client.transcribe(samples, () => {}).then(x => 'текст:' + x, e => e.message).finally(() => client.stop());
      }, own ? './models' : '');
      const hosts = [...new Set(asked.map(x => x[0]))], files = [...new Set(asked.map(x => x[2]))].sort();
      check(`${tag}: модель запрошена только ${own ? 'со своего адреса' : 'с Hugging Face'}`, hosts.join() === (own ? 'сайт' : 'huggingface.co'), hosts);
      check(`${tag}: путь — закреплённая версия модели`, asked.length > 0 && asked.every(x => x[1] === (own ? '/models/' : '/') + ROOT + x[2]), asked.slice(0, 3));
      check(`${tag}: файлы — те же, что в scripts/speech-model-v164.mjs`, JSON.stringify(files) === JSON.stringify([...FILES].sort()), files);
      check(`${tag}: испорченная модель — обычная ошибка распознавания, а не зависание`, result === 'recognition_failed', result);
      await st.ctx.close();
    }
  } catch (e) { check('сценарий дошёл до конца', false, String(e.stack || e)); }
  finally { await browser.close(); server.close(); }
  console.log(`speech_model_v164: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
