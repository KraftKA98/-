// Гимми 116 — серверная проверка и очистка фотографий. Без внешних зависимостей: работает в Deno (Edge Function) и в Node (тесты).
// Что делает: определяет формат по содержимому (а не по заявленному типу), полностью разбирает структуру файла,
// проверяет размеры, для PNG распаковывает пиксельные данные и сверяет их объём, затем собирает файл заново только из
// нужных для картинки частей. Метаданные (EXIF с геометкой, комментарии, профили), анимация и всё, что дописано после
// конца изображения, в результат не попадают.
export const LIMITS = { maxBytes: 5 * 1024 * 1024, maxSide: 8000, maxPixels: 25_000_000, maxRaw: 120 * 1024 * 1024 };
const fail = code => { const e = new Error(code); e.code = code; e.gimi = true; return e; };
const be16 = (b, i) => (b[i] << 8) | b[i + 1];
const be32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const le32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const le24 = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const ascii = (b, i, n) => String.fromCharCode(...b.subarray(i, i + n));
const join = parts => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
function dims(width, height, limits) {
  if (!(width >= 1 && height >= 1)) throw fail('bad_dimensions');
  if (width > limits.maxSide || height > limits.maxSide || width * height > limits.maxPixels) throw fail('too_large_dimensions');
}
export function sniff(b) {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 8 && be32(b, 0) === 0x89504e47 && be32(b, 4) === 0x0d0a1a0a) return 'png';
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp';
  return '';
}

/* ---------- JPEG ---------- */
function jpeg(b, limits) {
  const out = [b.subarray(0, 2)], removed = new Set();
  let i = 2, width = 0, height = 0, scans = 0, frames = 0, ended = false;
  while (i < b.length) {
    if (b[i] !== 0xff) throw fail('jpeg_structure');
    while (i < b.length && b[i] === 0xff) i += 1; /* допустимое заполнение перед маркером */
    const marker = b[i]; i += 1;
    if (marker === undefined || marker === 0x00) throw fail('jpeg_structure');
    if (marker === 0xd9) { ended = true; break; }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) throw fail('jpeg_structure');
    if (i + 2 > b.length) throw fail('jpeg_truncated');
    const length = be16(b, i);
    if (length < 2 || i + length > b.length) throw fail('jpeg_truncated');
    const segment = b.subarray(i - 2, i + length), body = b.subarray(i + 2, i + length);
    i += length;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (body.length < 6) throw fail('jpeg_structure');
      const parts = body[5];
      if (frames || (body[0] !== 8 && body[0] !== 12) || ![1, 3, 4].includes(parts) || body.length !== 6 + parts * 3) throw fail('jpeg_frame');
      height = be16(body, 1); width = be16(body, 3); dims(width, height, limits); frames += 1; out.push(segment);
    } else if (marker >= 0xc3 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) throw fail('jpeg_unsupported');
    else if (marker === 0xc4 || marker === 0xdb || marker === 0xdd) out.push(segment);
    else if (marker === 0xe0 && body.length >= 5 && ascii(body, 0, 4) === 'JFIF' && body.length <= 16) out.push(segment);
    else if (marker === 0xee && body.length === 12 && ascii(body, 0, 5) === 'Adobe') out.push(segment); /* нужен для верных цветов CMYK */
    else if (marker === 0xda) {
      if (!frames) throw fail('jpeg_structure');
      const start = i - length - 2; let j = i;
      for (;;) { /* сжатые данные: до следующего настоящего маркера */
        const at = b.indexOf(0xff, j);
        if (at < 0 || at + 1 >= b.length) throw fail('jpeg_truncated');
        const next = b[at + 1];
        if (next === 0x00 || (next >= 0xd0 && next <= 0xd7) || next === 0xff) { j = at + (next === 0xff ? 1 : 2); continue; }
        j = at; break;
      }
      if (j === i) throw fail('jpeg_structure');
      out.push(b.subarray(start, j)); i = j; scans += 1;
      if (scans > 200) throw fail('jpeg_structure');
    } else removed.add(marker === 0xe1 ? 'EXIF/XMP' : marker === 0xe2 ? 'ICC' : marker === 0xfe ? 'комментарий' : 'APP' + (marker - 0xe0));
  }
  if (!ended) throw fail('jpeg_truncated');
  if (!frames || !scans) throw fail('jpeg_structure');
  if (i < b.length) removed.add('данные после конца изображения');
  out.push(Uint8Array.of(0xff, 0xd9));
  return { type: 'image/jpeg', ext: 'jpg', width, height, bytes: join(out), removed: [...removed] };
}

/* ---------- PNG ---------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b, from, to) => { let c = 0xffffffff; for (let i = from; i < to; i += 1) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
async function inflatedSize(parts, limit, rowBytes) {
  /* Распаковываем потоком и считаем байты; для построчной развёртки заодно проверяем байт фильтра в начале каждой строки. */
  const stream = new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'));
  let total = 0;
  try {
    for await (const chunk of stream) {
      if (rowBytes) for (let at = (rowBytes - (total % rowBytes)) % rowBytes; at < chunk.length; at += rowBytes) if (chunk[at] > 4) throw fail('png_filter');
      total += chunk.length;
      if (total > limit) throw fail('too_large_dimensions');
    }
  } catch (error) { throw error.gimi ? error : fail('png_data'); }
  return total;
}
async function png(b, limits) {
  const out = [b.subarray(0, 8)], data = [], removed = new Set();
  let i = 8, head = null, ended = false, palette = false;
  while (i < b.length) {
    if (i + 12 > b.length) throw fail('png_truncated');
    const length = be32(b, i), type = ascii(b, i + 4, 4);
    if (length > 0x7fffffff || i + 12 + length > b.length) throw fail('png_truncated');
    if (!/^[A-Za-z]{4}$/.test(type)) throw fail('png_structure');
    if (crc32(b, i + 4, i + 8 + length) !== be32(b, i + 8 + length)) throw fail('png_crc');
    const chunk = b.subarray(i, i + 12 + length), body = b.subarray(i + 8, i + 8 + length);
    i += 12 + length;
    if (!head) {
      if (type !== 'IHDR' || length !== 13) throw fail('png_structure');
      head = { width: be32(body, 0), height: be32(body, 4), depth: body[8], color: body[9], interlace: body[12] };
      const depths = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] }[head.color];
      if (!depths || !depths.includes(head.depth) || body[10] !== 0 || body[11] !== 0 || head.interlace > 1) throw fail('png_structure');
      dims(head.width, head.height, limits); out.push(chunk); continue;
    }
    if (type === 'IHDR') throw fail('png_structure');
    if (type === 'IEND') { if (length) throw fail('png_structure'); ended = true; break; }
    if (type === 'PLTE') { if (palette || data.length || length % 3 || length > 768 || !length) throw fail('png_structure'); palette = true; out.push(chunk); }
    else if (type === 'tRNS') { if (data.length || length > 256) throw fail('png_structure'); out.push(chunk); }
    else if (type === 'IDAT') { data.push(body); out.push(chunk); }
    else if (type[0] === type[0].toUpperCase()) throw fail('png_unsupported'); /* неизвестная обязательная часть */
    else removed.add(type === 'eXIf' ? 'EXIF' : /^(tEXt|zTXt|iTXt)$/.test(type) ? 'текстовые метаданные' : /^(acTL|fcTL|fdAT)$/.test(type) ? 'анимация' : type === 'iCCP' ? 'ICC' : type);
  }
  if (!head || !ended || !data.length) throw fail('png_truncated');
  if (head.color === 3 && !palette) throw fail('png_structure');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[head.color], bits = channels * head.depth, row = w => 1 + Math.ceil((w * bits) / 8);
  let expected = 0;
  if (!head.interlace) expected = head.height * row(head.width);
  else for (const [x0, y0, dx, dy] of [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]) {
    const w = Math.ceil((head.width - x0) / dx), h = Math.ceil((head.height - y0) / dy);
    if (w > 0 && h > 0) expected += h * row(w);
  }
  if (expected > limits.maxRaw) throw fail('too_large_dimensions');
  if (await inflatedSize(data, expected, head.interlace ? 0 : row(head.width)) !== expected) throw fail('png_data');
  if (i < b.length) removed.add('данные после конца изображения');
  out.push(Uint8Array.of(0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82));
  return { type: 'image/png', ext: 'png', width: head.width, height: head.height, bytes: join(out), removed: [...removed] };
}

/* ---------- WebP ---------- */
function webp(b, limits) {
  const riff = le32(b, 4);
  if (riff < 4 || riff % 2 || riff + 8 > b.length) throw fail('webp_truncated');
  const end = riff + 8, kept = [], removed = new Set();
  let i = 12, width = 0, height = 0, extended = null, image = 0;
  if (end < b.length) removed.add('данные после конца изображения');
  while (i < end) {
    if (i + 8 > end) throw fail('webp_truncated');
    const type = ascii(b, i, 4), size = le32(b, i + 4), padded = size + (size & 1);
    if (i + 8 + padded > end) throw fail('webp_truncated');
    const chunk = b.subarray(i, i + 8 + padded), body = b.subarray(i + 8, i + 8 + size), first = i === 12;
    i += 8 + padded;
    if (type === 'VP8X') {
      if (!first || size !== 10) throw fail('webp_structure');
      if (body[0] & 0x02) throw fail('webp_animated');
      extended = { width: le24(body, 4) + 1, height: le24(body, 7) + 1, alpha: body[0] & 0x10 };
      dims(extended.width, extended.height, limits);
    } else if (type === 'VP8 ') {
      if (image || (!first && !extended) || size < 10 || body[3] !== 0x9d || body[4] !== 0x01 || body[5] !== 0x2a || (body[0] & 1)) throw fail('webp_structure');
      width = (body[6] | (body[7] << 8)) & 0x3fff; height = (body[8] | (body[9] << 8)) & 0x3fff; image += 1; kept.push(chunk);
    } else if (type === 'VP8L') {
      if (image || (!first && !extended) || size < 5 || body[0] !== 0x2f) throw fail('webp_structure');
      const bits = le32(body, 1); if ((bits >>> 29) !== 0) throw fail('webp_structure');
      width = (bits & 0x3fff) + 1; height = ((bits >>> 14) & 0x3fff) + 1; image += 1; kept.push(chunk);
    } else if (type === 'ALPH') { if (!extended || image) throw fail('webp_structure'); kept.push(chunk); }
    else if (type === 'ANIM' || type === 'ANMF') throw fail('webp_animated');
    else if (!extended) throw fail('webp_structure');
    else removed.add(type === 'EXIF' ? 'EXIF' : type === 'XMP ' ? 'XMP' : type === 'ICCP' ? 'ICC' : type.trim());
  }
  if (image !== 1) throw fail('webp_structure');
  dims(width, height, limits);
  if (extended && (extended.width !== width || extended.height !== height)) throw fail('webp_structure');
  const parts = [];
  if (extended) { const x = new Uint8Array(18); x.set([0x56, 0x50, 0x38, 0x58, 10, 0, 0, 0, kept.length > 1 || extended.alpha ? 0x10 : 0, 0, 0, 0]); x.set(b.subarray(24, 30), 12); parts.push(x); }
  parts.push(...kept);
  const total = parts.reduce((n, p) => n + p.length, 0) + 4, header = new Uint8Array(12);
  header.set([0x52, 0x49, 0x46, 0x46, total & 255, (total >>> 8) & 255, (total >>> 16) & 255, (total >>> 24) & 255, 0x57, 0x45, 0x42, 0x50]);
  return { type: 'image/webp', ext: 'webp', width, height, bytes: join([header, ...parts]), removed: [...removed] };
}

/** Проверить и очистить изображение. bytes — Uint8Array; expectedExt — расширение из пути ('jpg' | 'png' | 'webp') или ''. */
export async function sanitizeImage(bytes, expectedExt = '', limits = LIMITS) {
  if (!(bytes instanceof Uint8Array) || !bytes.length) throw fail('empty');
  if (bytes.length > limits.maxBytes) throw fail('too_large_file');
  const kind = sniff(bytes);
  if (!kind) throw fail('not_an_image');
  const result = kind === 'jpeg' ? jpeg(bytes, limits) : kind === 'png' ? await png(bytes, limits) : webp(bytes, limits);
  if (expectedExt && expectedExt.toLowerCase().replace('jpeg', 'jpg') !== result.ext) throw fail('type_mismatch');
  return result;
}
export const MESSAGES = {
  empty: 'Файл пустой', too_large_file: 'Файл больше 5 МБ', not_an_image: 'Это не фотография: подойдут JPEG, PNG или WebP',
  type_mismatch: 'Содержимое файла не совпадает с его типом', too_large_dimensions: 'Слишком большое изображение: до 8000 px по стороне и до 25 Мп',
  bad_dimensions: 'Не удалось прочитать размеры изображения', webp_animated: 'Анимированные изображения не поддерживаются'
};
export const messageFor = code => MESSAGES[code] || 'Файл повреждён или не является фотографией';
