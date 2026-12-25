// ГИММИ (новый аудит, пп. 561, 562): вторая линия проверки файлов на сервере — ядро без сети.
// Снимок с местом съёмки возвращается без него, «PDF» с другим содержимым отклоняется, адрес файла принимается
// только того вида, каким его создаёт сайт. Запуск: node supabase/tests/file_core_test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FILE_BUCKETS, checkFile, fileMessage, fileRule } from '../functions/gimi-image-check-v116/file-core.mjs';

let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)))); };
const read = rel => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const refused = async (bytes, ext, max) => { try { await checkFile(bytes, ext, max); return 'принят'; } catch (e) { return e.code || String(e); } };
const has = (bytes, text) => Buffer.from(bytes).includes(Buffer.from(text, 'latin1'));

/* Образцы: крошечные картинки из самопроверки функции, к JPEG дописан настоящий блок EXIF с разделом GPS и моделью телефона. */
const samples = Object.fromEntries([...read('../functions/gimi-image-check-v116/selftest.mjs').matchAll(/^\s+(png|jpeg|webp): "([^"]+)"/gm)].map(m => [m[1], Buffer.from(m[2], 'base64')]));
const MAKE = 'GIMMIPHONE-X1';
function exifGps() {
  const t = Buffer.alloc(200), make = Buffer.from(MAKE + '\0');
  t.write('II', 0, 'latin1'); t.writeUInt16LE(42, 2); t.writeUInt32LE(8, 4);
  const entry = (at, tag, type, count, value) => { t.writeUInt16LE(tag, at); t.writeUInt16LE(type, at + 2); t.writeUInt32LE(count, at + 4); if (Buffer.isBuffer(value)) value.copy(t, at + 8); else t.writeUInt32LE(value, at + 8); };
  t.writeUInt16LE(2, 8); entry(10, 0x010f, 2, make.length, 60); entry(22, 0x8825, 4, 1, 80); make.copy(t, 60);
  t.writeUInt16LE(4, 80);
  entry(82, 1, 2, 2, Buffer.from('N\0\0\0')); entry(94, 2, 5, 3, 140); entry(106, 3, 2, 2, Buffer.from('E\0\0\0')); entry(118, 4, 5, 3, 164);
  [[56, 1], [50, 1], [2023, 100]].forEach(([n, d], i) => { t.writeUInt32LE(n, 140 + i * 8); t.writeUInt32LE(d, 144 + i * 8); });
  [[60, 1], [36, 1], [2077, 100]].forEach(([n, d], i) => { t.writeUInt32LE(n, 164 + i * 8); t.writeUInt32LE(d, 168 + i * 8); });
  return Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), t.subarray(0, 188)]);
}
const GPS = (() => { const b = Buffer.alloc(8); b.writeUInt32LE(2023, 0); b.writeUInt32LE(100, 4); return b; })();
const x = exifGps(), photo = new Uint8Array(Buffer.concat([samples.jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1, (x.length + 2) >> 8, (x.length + 2) & 255]), x, samples.jpeg.subarray(2)]));
const pdf = new Uint8Array(Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(2048, 32), Buffer.from('%%EOF\n')]));

console.log('— снимок с местом съёмки');
check('образец содержит место съёмки и модель телефона (иначе проверка пустая)', has(photo, 'Exif') && has(photo, MAKE) && Buffer.from(photo).includes(GPS) && samples.png && samples.webp);
const clean = await checkFile(photo, 'jpg', 5 * 1048576);
check('снимок принят и пересобран: это по-прежнему JPEG того же размера 8×8', clean.kind === 'image' && clean.type === 'image/jpeg' && clean.width === 8 && clean.height === 8 && clean.bytes[0] === 0xff && clean.bytes[1] === 0xd8, clean);
check('в пересобранном файле нет EXIF, модели телефона и координат', !has(clean.bytes, 'Exif') && !has(clean.bytes, MAKE) && !Buffer.from(clean.bytes).includes(GPS), clean.removed);
const again = await checkFile(clean.bytes, 'jpeg', 5 * 1048576);
check('повторная проверка ничего не меняет', Buffer.from(again.bytes).equals(Buffer.from(clean.bytes)));
check('PNG и WebP принимаются со своим расширением', (await checkFile(new Uint8Array(samples.png), 'png')).type === 'image/png' && (await checkFile(new Uint8Array(samples.webp), 'webp')).type === 'image/webp');

console.log('— содержимое и тип');
const kept = await checkFile(pdf, 'pdf', 10 * 1048576);
check('настоящий PDF принят и не меняется', kept.kind === 'pdf' && kept.bytes === null && kept.type === 'application/pdf', kept);
check('«PDF» с содержимым картинки отклонён: not_pdf', await refused(new Uint8Array(samples.png), 'pdf') === 'not_pdf');
check('«PDF» с содержимым программы отклонён: not_pdf', await refused(new Uint8Array(Buffer.concat([Buffer.from('MZ\x90\0', 'latin1'), Buffer.alloc(512, 7)])), 'pdf') === 'not_pdf');
check('программа с расширением .jpg отклонена: not_an_image', await refused(new Uint8Array(Buffer.concat([Buffer.from('MZ\x90\0', 'latin1'), Buffer.alloc(512, 7)])), 'jpg') === 'not_an_image');
check('PNG с расширением .jpg отклонён: type_mismatch', await refused(new Uint8Array(samples.png), 'jpg') === 'type_mismatch');
check('PDF с расширением .png отклонён: not_an_image', await refused(pdf, 'png') === 'not_an_image');
check('неизвестное расширение отклонено', await refused(pdf, 'exe') === 'type_mismatch' && await refused(pdf, '') === 'type_mismatch');
check('пустой файл отклонён', await refused(new Uint8Array(0), 'pdf') === 'empty' && await refused(null, 'jpg') === 'empty');
check('файл больше предела корзины отклонён, меньше — принят', await refused(pdf, 'pdf', 1024) === 'too_large_file' && await refused(pdf, 'pdf', pdf.length) === 'принят');
check('тексты отказа — по-русски и с настоящим пределом', fileMessage('not_pdf') === 'Это не документ PDF: содержимое файла не совпадает с расширением. Проверь файл и выбери его снова.'
  && fileMessage('too_large_file', 10 * 1048576) === 'Файл больше 10 МБ' && fileMessage('type_mismatch') === 'Содержимое файла не совпадает с его типом' && /не является фотографией/.test(fileMessage('что-то новое')));

console.log('— адрес файла');
const U = n => `00000000-0000-4000-8000-00000000000${n}`;
check('спор: <сделка>/<человек>/<файл>', !!fileRule('hochu-deal-evidence-v26', `${U(1)}/${U(2)}/${U(3)}.jpg`) && !!fileRule('hochu-deal-evidence-v26', `${U(1)}/${U(2)}/${U(3)}.pdf`) && !fileRule('hochu-deal-evidence-v26', `${U(1)}/${U(3)}.jpg`));
check('документы сделки: <сделка>/<файл>', !!fileRule('gimmi-docs-v151', `${U(1)}/${U(3)}.png`) && !fileRule('gimmi-docs-v151', `${U(1)}/${U(2)}/${U(3)}.png`));
check('файлы компании: <человек>/<заявка>/<файл>', !!fileRule('gimi-corp-files-v145', `${U(1)}/${U(2)}/${U(3)}.pdf`) && !fileRule('gimi-corp-files-v145', `${U(1)}/${U(2)}/${U(3)}.docx`));
check('лента: <человек>/<файл>, только картинки', !!fileRule('hochu-social-v27', `${U(1)}/${U(3)}.webp`) && !fileRule('hochu-social-v27', `${U(1)}/${U(3)}.mp4`) && !fileRule('hochu-social-v27', `${U(1)}/${U(3)}.pdf`));
check('пределы размера — как у корзин: 5, 10, 10 и 20 МБ', Object.values(FILE_BUCKETS).map(r => r.max / 1048576).join() === '5,10,10,20');
check('чужие корзины и хитрые адреса не принимаются', !fileRule('hochu-request-images', `${U(1)}/${U(3)}.jpg`) && !fileRule('hochu-chat-files-v30', `${U(1)}/${U(2)}/${U(3)}.pdf`) && !fileRule('constructor', `${U(1)}/${U(3)}.jpg`)
  && !fileRule('gimmi-docs-v151', `${U(1)}/../${U(3)}.png`) && !fileRule('gimmi-docs-v151', `${U(1)}//${U(3)}.png`) && !fileRule('gimmi-docs-v151', `${U(1)}/${U(3)}.png\n`) && !fileRule('gimmi-docs-v151', `${U(1)}/${U(3)}.PNG`) && !fileRule('gimmi-docs-v151', null));

console.log('— функция');
const fn = read('../functions/gimi-image-check-v116/index.ts');
const at = text => fn.indexOf(text);
check('файловая ветка стоит до проверки корзин фото и после входа', at('const rule = fileRule(bucket, path);') > at('admin.auth.getUser(token)') && at('const rule = fileRule(bucket, path);') < at('if (!BUCKETS.has(bucket)'));
check('чей файл — спрашивается у базы до скачивания, чужой файл не скачивается и не удаляется',
  at('admin.rpc("gimmi_file_owned", { p_bucket: bucket, p_name: path, p_user: auth.user.id })') > at('const rule = fileRule(bucket, path);')
  && at('if (owned !== true) return reply({ ok: false, code: "forbidden"') < at('admin.storage.from(bucket).download(path);') && at('if (owned !== true)') > 0);
check('отказ — код 422 с текстом, файл удаляется; картинка перезаписывается с типом от сервера', /remove\(\[path\]\);\s+return reply\(\{ ok: false, code, message: fileMessage\(code, rule\.max\) \}, 422\);/.test(fn)
  && fn.includes('upload(path, checked.bytes, { contentType: checked.type, upsert: true, cacheControl: rule.cache })'));
check('проверка фото желаний, откликов и профиля не изменена', fn.includes('const BUCKETS = new Set(["hochu-request-images", "hochu-offer-images", "hochu-avatars", "hochu-crowd-images-v43"]);')
  && fn.includes("admin.rpc('gimi_image_lock_v133', { p_bucket: bucket, p_name: path, p_token: lockToken })") && fn.includes('admin.rpc("gimi_image_mark_v133"'));

console.log(`\nfile_core: пройдено ${passed}, не пройдено ${failed}`);
process.exit(failed ? 1 : 0);
