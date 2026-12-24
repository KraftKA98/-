// Модель распознавания речи на своём хостинге (аудит, п. 197).
//   node scripts/speech-model-v164.mjs <папка>          — скачать закреплённую версию модели и записать SHA256SUMS
//   node scripts/speech-model-v164.mjs <папка> --check  — сверить уже скачанные файлы с SHA256SUMS
// Папку целиком выложить на свой сервер (файлы — около 70 МБ, лицензия MIT — stt/LICENSE-whisper.txt), её адрес — в config.js
// (speechModelBase), затем node build.mjs. Доступ с другого домена — заголовок Access-Control-Allow-Origin с адресом сайта.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const { model } = JSON.parse(readFileSync(new URL('../stt/DEPENDENCIES.json', import.meta.url), 'utf8'));
export const ROOT = `${model.id}/resolve/${model.revision}/`;
// Эти файлы запрашивает браузер: список сверяет supabase/tests/speech_model_v164_browser.cjs.
export const FILES = ['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json',
  'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx'];

if (process.argv[1]?.endsWith('speech-model-v164.mjs')) {
  const dir = process.argv[2], check = process.argv.includes('--check'), from = process.env.MODEL_FROM || 'https://huggingface.co/';
  if (!dir) { console.error('Укажи папку: node scripts/speech-model-v164.mjs <папка>'); process.exit(2); }
  const sha = data => createHash('sha256').update(data).digest('hex'), sums = join(dir, 'SHA256SUMS');
  if (check) {
    const bad = readFileSync(sums, 'utf8').trim().split('\n').map(line => line.split('  ')).filter(([hash, file]) => sha(readFileSync(join(dir, file))) !== hash);
    console.log(bad.length ? 'Не совпали: ' + bad.map(x => x[1]).join(', ') : `Файлы модели на месте: ${FILES.length}`);
    process.exit(bad.length ? 1 : 0);
  }
  const lines = [];
  for (const file of FILES) {
    const r = await fetch(from + ROOT + file);
    if (!r.ok) throw Error(`${file}: ответ ${r.status}`);
    const data = Buffer.from(await r.arrayBuffer()), path = join(dir, ROOT, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, data);
    lines.push(sha(data) + '  ' + ROOT + file);
    console.log(`${file}: ${(data.length / 1048576).toFixed(1)} МБ`);
  }
  writeFileSync(sums, lines.join('\n') + '\n');
}
