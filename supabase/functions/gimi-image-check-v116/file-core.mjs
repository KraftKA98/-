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
};

/** Правило для адреса или null: корзина не из списка либо адрес не того вида, каким его создаёт сайт. */
export function fileRule(bucket, path) {
  const found = Object.hasOwn(FILE_BUCKETS, bucket) ? FILE_BUCKETS[bucket] : null;
  return found && typeof path === "string" && path.length <= 200 && found.path.test(path) ? found : null;
}

const fail = (code) => Object.assign(new Error(code), { code });
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d]; // «%PDF-»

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
  if (!["jpg", "png", "webp"].includes(type)) throw fail("type_mismatch");
  const clean = await sanitizeImage(bytes, type, { ...LIMITS, maxBytes: max });
  return { kind: "image", bytes: clean.bytes, type: clean.type, width: clean.width, height: clean.height, removed: clean.removed };
}

/** Текст отказа для человека. */
export function fileMessage(code, max = LIMITS.maxBytes) {
  if (code === "not_pdf") return "Это не документ PDF: содержимое файла не совпадает с расширением. Проверь файл и выбери его снова.";
  if (code === "too_large_file") return `Файл больше ${Math.round(max / MB)} МБ`;
  return messageFor(code);
}
