// ГИММИ v148: потоковый разбор фида YML (Яндекс.Маркет / CPA-сети) без сторонних библиотек.
// Файл читается кусками: в памяти держится только текущий кусок и одно незаконченное предложение, поэтому фид
// в сотни мегабайт не загружается в память целиком. Берём только нужное: категории и товары в наличии.
// Используется импортом scripts/shops-import-v148.mjs и тестами supabase/tests/shops_v148_test.mjs.

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function decodeText(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, c) => c.replace(/&/g, '\u0000AMP'))
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' '; }
      return ENT[e.toLowerCase()] ?? m;
    })
    .replace(/\u0000AMP/g, '&')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const attrs = head => { const out = {}; for (const m of head.matchAll(/([a-zA-Z_:][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g)) out[m[1].toLowerCase()] = decodeText(m[3] ?? m[4] ?? ''); return out; };
const tag = (body, name) => { const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(body); return m ? decodeText(m[1]) : ''; };
const httpUrl = v => { try { const u = new URL(v); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.href.slice(0, 2000) : ''; } catch { return ''; } };

// Одна категория: <category id="1" parentId="0">Название</category>
export function parseCategory(head, body) {
  const a = attrs(head), id = String(a.id || '').slice(0, 64), name = decodeText(body).slice(0, 200);
  if (!id || !name) return null;
  return { id, parent: String(a.parentid || '').slice(0, 64), name };
}
// Одно предложение. Возвращает null, если товара нет в наличии или запись неполная.
export function parseOffer(head, body) {
  const a = attrs(head);
  if (String(a.available || '').toLowerCase() === 'false') return null;
  const count = tag(body, 'count'); if (count !== '' && Number(count) <= 0) return null;
  const id = String(a.id || '').slice(0, 120);
  let name = tag(body, 'name');
  if (!name) name = [tag(body, 'typePrefix'), tag(body, 'vendor'), tag(body, 'model')].filter(Boolean).join(' ');
  name = name.slice(0, 300);
  const price = Number(tag(body, 'price').replace(/\s/g, '').replace(',', '.'));
  const currency = (tag(body, 'currencyId') || 'RUR').toUpperCase().slice(0, 3);
  const url = httpUrl(tag(body, 'url')), picture = httpUrl(tag(body, 'picture'));
  const category = tag(body, 'categoryId').slice(0, 64);
  if (!id || !name || !url || !(price > 0) || price > 1e9 || !['RUR', 'RUB'].includes(currency)) return null;
  const out = { id, name, price: Math.round(price * 100) / 100, currency: 'RUB', url, picture, category };
  if (count !== '' && Number(count) > 0) out.stock = Math.min(Math.floor(Number(count)), 999999999); // ГИММИ 151: остаток
  return out;
}

// Кодировка из объявления XML (часто windows-1251).
export function sniffEncoding(bytes) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 200));
  const m = /encoding\s*=\s*["']([\w-]+)["']/i.exec(head);
  const enc = (m?.[1] || 'utf-8').toLowerCase();
  try { new TextDecoder(enc); return enc; } catch { return 'utf-8'; }
}

/* Потоковый разборщик. push(кусок байтов) → вызывает onCategory/onOffer по мере чтения; end() — в конце.
   Слишком длинная запись (больше maxRecord символов) пропускается, разбор продолжается. */
const concat = (a, b) => { const c = new Uint8Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; };
export function createParser({ onCategory = () => {}, onOffer = () => {}, maxRecord = 1 << 20 } = {}) {
  let decoder = null, head = null, buf = '', stats = { categories: 0, offers: 0, skipped: 0, broken: 0, bytes: 0 };
  const RE = /<(category|offer)(\s[^>]*)?>/gi;
  function scan(final) {
    let pos = 0;
    for (;;) {
      RE.lastIndex = pos;
      const m = RE.exec(buf);
      if (!m) { pos = Math.max(pos, buf.length - 64); break; } // хвост может быть началом тега
      const name = m[1].toLowerCase(), close = `</${m[1]}>`, start = m.index + m[0].length;
      const end = buf.indexOf(close, start); // закрывающий тег в том же регистре, что открывающий
      if (end < 0) {
        if (buf.length - m.index > maxRecord) { stats.broken++; pos = start; continue; } // запись без конца — пропускаем
        pos = m.index; break; // ждём следующий кусок
      }
      const head = m[2] || '', body = buf.slice(start, end);
      if (name === 'category') { const c = parseCategory(head, body); if (c) { stats.categories++; onCategory(c); } }
      else { stats.offers++; const o = parseOffer(head, body); if (o) onOffer(o); else stats.skipped++; }
      pos = end + close.length;
    }
    buf = final ? '' : buf.slice(pos);
  }
  return {
    push(chunk) {
      stats.bytes += chunk.length;
      if (!decoder) {
        // Кодировку узнаём из объявления XML: копим начало файла, пока не прочитаем его целиком (или 512 байт).
        head = head ? concat(head, chunk) : chunk;
        if (head.length < 512 && !new TextDecoder('latin1').decode(head).includes('?>')) return;
        decoder = new TextDecoder(sniffEncoding(head), { fatal: false }); chunk = head; head = null;
      }
      buf += decoder.decode(chunk, { stream: true });
      // Разбираем после каждого куска: в буфере остаётся только незаконченная запись.
      scan(false);
    },
    end() { if (!decoder && head) { decoder = new TextDecoder(sniffEncoding(head), { fatal: false }); buf += decoder.decode(head, { stream: true }); head = null; } if (decoder) buf += decoder.decode(); scan(true); return stats; },
    stats: () => stats,
  };
}
