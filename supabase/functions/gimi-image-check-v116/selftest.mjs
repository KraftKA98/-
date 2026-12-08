// Самопроверка функции: три крошечные безвредные картинки (2×2 и 8×8 точек) и текст. Данные пользователей не участвуют.
// Нужна, чтобы после выкладки убедиться на сервере, что разбор JPEG, PNG и WebP работает в его среде.
import { sanitizeImage } from "./image-core.mjs";
const SAMPLES = {
  png: "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGM8UaHBwMDAxMDAwMDAAAARqgFsecZ2JgAAAABJRU5ErkJggg==",
  jpeg: "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDACgcHiMeGSgjISMtKygwPGRBPDc3PHtYXUlkkYCZlo+AjIqgtObDoKrarYqMyP/L2u71////m8H////6/+b9//j/wAALCAAIAAgBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/ACv/2Q==",
  webp: "UklGRh4AAABXRUJQVlA4TBEAAAAvAUAAAAdQvCIXpf+BiOh/AAA=",
};
const EXPECTED = { png: "2x2", jpeg: "8x8", webp: "2x2", text: "rejected:not_an_image" };
const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
export async function selfTest() {
  const out = {};
  for (const [kind, sample] of Object.entries(SAMPLES)) {
    try {
      const result = await sanitizeImage(bytes(sample), kind === "jpeg" ? "jpg" : kind);
      out[kind] = `${result.width}x${result.height}`;
    } catch (error) { out[kind] = "error:" + String(error?.code || error?.message || error); }
  }
  try { await sanitizeImage(new TextEncoder().encode("это не картинка"), "jpg"); out.text = "accepted"; }
  catch (error) { out.text = "rejected:" + String(error?.code || ""); }
  return { ok: Object.keys(EXPECTED).every((key) => out[key] === EXPECTED[key]), ...out, fingerprint: await fingerprint() };
}
// Отпечаток поведения: каждая картинка обрезается на каждой длине и портится в каждом байте, итоги (код отказа или
// очищенный файл) складываются в одну контрольную сумму. Совпадение с суммой на стенде означает, что на сервере работает тот же разбор.
async function fingerprint() {
  const out = {};
  for (const [kind, sample] of Object.entries(SAMPLES)) {
    const source = bytes(sample), ext = kind === "jpeg" ? "jpg" : kind, lines = [];
    const probe = async (label, data) => {
      try { const result = await sanitizeImage(data, ext); lines.push(`${label}:ok:${result.width}x${result.height}:${result.removed.join(",")}:${Array.from(result.bytes).join(".")}`); }
      catch (error) { lines.push(`${label}:${String(error?.code || "error")}`); }
    };
    for (let length = 0; length <= source.length + 1; length += 1) {
      const cut = new Uint8Array(length); cut.set(source.subarray(0, Math.min(length, source.length))); await probe("cut" + length, cut);
    }
    for (let at = 0; at < source.length; at += 1) { const bad = source.slice(); bad[at] ^= 0xff; await probe("flip" + at, bad); }
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(lines.join("\n")));
    out[kind] = Array.from(new Uint8Array(digest).subarray(0, 8), (value) => value.toString(16).padStart(2, "0")).join("");
  }
  return out;
}
