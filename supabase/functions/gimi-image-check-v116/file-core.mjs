// ГИММИ, новый аудит (пп. 561, 562): вторая линия для файлов спора, документов сделки, файлов компании и ленты.
// Первая линия — браузер (files-v164.js): он заново сохраняет снимок и сверяет содержимое с типом до отправки.
// Здесь то же самое повторяет сервер после загрузки: картинка пересобирается без EXIF с местом съёмки
// (image-core.mjs), у PDF сверяется начало файла. Модуль без сети и без Deno — его целиком проверяет
// supabase/tests/file_core_test.mjs.
import { LIMITS, messageFor, sanitizeImage } from "./image-core.mjs";

const MB = 1024 * 1024;
const U = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const rule = (folders, types, max, cache) => ({ path: new RegExp(`^${Array(folders).fill(U).join("/")}/${U}\\.(${types})$`), max: max * MB, cache });

// Корзина → вид адреса, предел размера и срок кэша, с которым файл был загружен. Чей это файл, подтверждает база
// (gimmi_file_owned): в документах сделки папка — это сделка, по адресу владельца не узнать.
export const FILE_BUCKETS = {
  "hochu-deal-evidence-v26": rule(2, "jpg|jpeg|png|webp|pdf", 5, "3600"),
  "gimmi-docs-v151": rule(1, "jpg|jpeg|png|webp|pdf", 10, "0"),
  "gimi-corp-files-v145": rule(2, "jpg|jpeg|png|webp|pdf", 10, "3600"),
  "hochu-social-v27": rule(1, "jpg|jpeg|png|webp", 20, "3600"),
  // SEC-003: вложения чатов и голосовые. Успешная проверка этих корзин отмечается в базе (gimmi_file_checked).
  "hochu-chat-files-v30": { ...rule(2, "jpg|png|webp|pdf|txt|docx|xlsx", 10, "3600"), mark: true },
  "hochu-voice-v55": { path: new RegExp(`^${U}/(?:direct|offer)/${U}/${U}\\.(webm|ogg|m4a)$`), max: 10 * MB, cache: "86400", mark: true },
};

/** Правило для адреса или null: корзина не из списка либо адрес не того вида, каким его создаёт сайт. */
export function fileRule(bucket, path) {
  const found = Object.hasOwn(FILE_BUCKETS, bucket) ? FILE_BUCKETS[bucket] : null;
  return found && typeof path === "string" && path.length <= 200 && found.path.test(path) ? found : null;
}

const fail = (code) => Object.assign(new Error(code), { code });
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d]; // «%PDF-»

const has = (bytes, at, text) => [...text].every((c, i) => bytes[at + i] === c.charCodeAt(0));
const SOUND = {
  webm: ["audio/webm", (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3],
  ogg: ["audio/ogg", (b) => has(b, 0, "OggS")],
  m4a: ["audio/mp4", (b) => has(b, 4, "ftyp")],
};
const OFFICE = { docx: ["word/", "wordprocessingml.document"], xlsx: ["xl/", "spreadsheetml.sheet"] };

/** Имена файлов архива по его оглавлению (конец файла); null — это не целый архив. */
function zipNames(b) {
  if (!has(b, 0, "PK\x03\x04")) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let end = b.length - 22;
  for (const stop = Math.max(0, end - 65535); end >= stop && v.getUint32(end, true) !== 0x06054b50; end--);
  if (end < 0 || v.getUint32(end, true) !== 0x06054b50) return null;
  const names = [];
  let at = v.getUint32(end + 16, true);
  for (let left = v.getUint16(end + 10, true); left > 0; left--) {
    if (at + 46 > end || v.getUint32(at, true) !== 0x02014b50) return null;
    const size = v.getUint16(at + 28, true);
    names.push(new TextDecoder().decode(b.subarray(at + 46, at + 46 + size)));
    at += 46 + size + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return names;
}

/** Проверить файл. Картинка возвращается пересобранной ({ bytes, type }), PDF — без изменений ({ bytes: null }).
 *  Отказ — исключение с кодом: not_pdf, too_large_file и коды image-core.mjs. */
export async function checkFile(bytes, ext, max = LIMITS.maxBytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length) throw fail("empty");
  if (bytes.length > max) throw fail("too_large_file");
  const type = String(ext || "").toLowerCase().replace("jpeg", "jpg");
  if (type === "pdf") {
    if (!PDF.every((value, at) => bytes[at] === value)) throw fail("not_pdf");
    return { kind: "pdf", bytes: null, type: "application/pdf" };
  }
  if (Object.hasOwn(SOUND, type)) {
    if (!SOUND[type][1](bytes)) throw fail("not_sound");
    return { kind: "sound", bytes: null, type: SOUND[type][0] };
  }
  if (Object.hasOwn(OFFICE, type)) {
    // Документ Word или таблица Excel: оглавление типов и своя папка. Макросам и вложенным программам в переписке не место.
    const names = zipNames(bytes), [folder, mime] = OFFICE[type];
    if (!names || !names.includes("[Content_Types].xml") || !names.some((n) => n.startsWith(folder))) throw fail("not_office");
    if (names.some((n) => /vbaProject|activeX|\.(?:exe|dll|js|vbs|bat|cmd|ps1|scr|lnk)$/i.test(n))) throw fail("macro");
    return { kind: "office", bytes: null, type: "application/vnd.openxmlformats-officedocument." + mime };
  }
  if (type === "txt") {
    // Текст: без нулевых и управляющих знаков; «Блокнот» в UTF-16 узнаётся по метке в начале.
    const wide = (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff);
    if (PDF.every((value, at) => bytes[at] === value) || (!wide && bytes.some((c) => c < 9 || (c > 13 && c < 32 && c !== 27)))) throw fail("not_text");
    return { kind: "text", bytes: null, type: "text/plain" };
  }
  if (!["jpg", "png", "webp"].includes(type)) throw fail("type_mismatch");
  const clean = await sanitizeImage(bytes, type, { ...LIMITS, maxBytes: max });
  return { kind: "image", bytes: clean.bytes, type: clean.type, width: clean.width, height: clean.height, removed: clean.removed };
}

/** Текст отказа для человека. */
export function fileMessage(code, max = LIMITS.maxBytes) {
  if (code === "not_pdf") return "Это не документ PDF: содержимое файла не совпадает с расширением. Проверь файл и выбери его снова.";
  if (code === "not_office") return "Это не документ Word или Excel: содержимое файла не совпадает с расширением. Проверь файл и выбери его снова.";
  if (code === "macro") return "В документе есть макросы или вложенная программа. Сохрани его без них или отправь PDF.";
  if (code === "not_text") return "Это не текстовый файл: содержимое не совпадает с расширением. Проверь файл и выбери его снова.";
  if (code === "not_sound") return "Запись повреждена. Запиши голосовое ещё раз.";
  if (code === "too_large_file") return `Файл больше ${Math.round(max / MB)} МБ`;
  return messageFor(code);
}
