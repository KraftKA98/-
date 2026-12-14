// ГИММИ 151 (CL-075): потоковый разбор товарного фида в CSV с разметкой колонок (для магазинов и сетей без YML).
// Читается кусками: в памяти — только текущая строка. Кавычки по RFC 4180 (включая переводы строк и "" внутри поля),
// разделитель определяется по заголовку (; , табуляция), кодировка — UTF-8 (с BOM или без) или windows-1251.
// Выход — те же записи, что у разборщика YML (scripts/yml-v148.mjs): { id, name, price, currency, url, picture, category, stock }.
// Разметка колонок (csv_map из админки): ключ → название колонки в заголовке или её номер (с 1):
//   id, name, price, url — обязательны; picture, category, available, stock, currency — по желанию.

const NO = /^(false|0|нет|no|n|отсутствует|нет в наличии|out_of_stock|outofstock)$/i;
const httpUrl = v => { try { const u = new URL(String(v || '').trim()); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.href.slice(0, 2000) : ''; } catch { return ''; } };
const clean = v => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();

export function detectDelimiter(line) {
  const counts = [';', ',', '\t', '|'].map(d => { let n = 0, q = false; for (const ch of line) { if (ch === '"') q = !q; else if (!q && ch === d) n++; } return [d, n]; });
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ';';
}

// Индексы колонок по разметке. Возвращает { idx } или { error }.
export function resolveMap(header, map) {
  const names = header.map(h => clean(h).toLowerCase());
  const idx = {};
  for (const [key, ref] of Object.entries(map || {})) {
    const r = clean(ref);
    if (!r) continue;
    const i = /^\d{1,3}$/.test(r) ? Number(r) - 1 : names.indexOf(r.toLowerCase());
    if (i < 0 || i >= header.length) return { error: `нет колонки «${r}» для «${key}»` };
    idx[key] = i;
  }
  for (const need of ['id', 'name', 'price', 'url']) if (!(need in idx)) return { error: `не указана колонка «${need}»` };
  return { idx };
}

// Строка → товар (или null, если нет в наличии / неполная).
export function rowToOffer(cells, idx) {
  const get = k => (k in idx ? clean(cells[idx[k]]) : '');
  if ('available' in idx && NO.test(get('available'))) return null;
  let stock = null;
  if ('stock' in idx && get('stock') !== '') { const n = Number(get('stock').replace(/\s/g, '').replace(',', '.')); if (Number.isFinite(n)) { if (n <= 0) return null; stock = Math.min(Math.floor(n), 999999999); } }
  const id = get('id').slice(0, 120), name = get('name').slice(0, 300), url = httpUrl(get('url'));
  const price = Number(get('price').replace(/\s| /g, '').replace(/[₽рубRUB.]+$/i, '').replace(',', '.'));
  const currency = (get('currency') || 'RUB').toUpperCase().slice(0, 3);
  if (!id || name.length < 2 || !url || !(price > 0) || price > 1e9 || !['RUB', 'RUR'].includes(currency)) return null;
  const out = { id, name, price: Math.round(price * 100) / 100, currency: 'RUB', url, picture: httpUrl(get('picture')), category: get('category').slice(0, 64) };
  if (stock !== null) out.stock = stock;
  return out;
}

export function createCsvParser({ map = {}, encoding = '', onCategory = () => {}, onOffer = () => {}, maxField = 1 << 20 } = {}) {
  let decoder = null, buf = '', header = null, idx = null, delimiter = null, error = '';
  const cats = new Set(), stats = { rows: 0, offers: 0, skipped: 0, broken: 0, bytes: 0, categories: 0 };
  let field = '', row = [], quoted = false, fieldStart = true, head = null;
  function start() {
    let enc = (encoding || '').toLowerCase();
    if (!enc) enc = head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf ? 'utf-8' : looksUtf8(head) ? 'utf-8' : 'windows-1251';
    decoder = new TextDecoder(enc, { fatal: false, ignoreBOM: false });
    const h = head; head = null;
    buf += decoder.decode(h, { stream: true });
    scan(false);
  }

  function endRow() {
    row.push(field); field = ''; fieldStart = true;
    const cells = row; row = [];
    if (cells.length === 1 && cells[0].trim() === '') return;
    if (!header) {
      header = cells;
      const r = resolveMap(header, map);
      if (r.error) { error = r.error; return; }
      idx = r.idx; return;
    }
    if (!idx) return;
    stats.rows++;
    const o = rowToOffer(cells, idx);
    if (!o) { stats.skipped++; return; }
    if (o.category && !cats.has(o.category)) { cats.add(o.category); stats.categories++; onCategory({ id: o.category, parent: '', name: o.category.slice(0, 200) }); }
    stats.offers++; onOffer(o);
  }
  function scan(final) {
    if (delimiter === null) {
      const nl = buf.indexOf('\n');
      if (nl < 0 && !final) return;
      delimiter = detectDelimiter(nl < 0 ? buf : buf.slice(0, nl));
    }
    let i = 0;
    for (; i < buf.length; i++) {
      const ch = buf[i];
      if (quoted) {
        if (ch === '"') { if (buf[i + 1] === '"') { field += '"'; i++; } else if (i + 1 >= buf.length && !final) break; else quoted = false; }
        else field += ch;
        if (field.length > maxField) { stats.broken++; field = ''; quoted = false; }
        continue;
      }
      if (ch === '"' && fieldStart) { quoted = true; fieldStart = false; continue; }
      if (ch === delimiter) { row.push(field); field = ''; fieldStart = true; continue; }
      if (ch === '\n') { endRow(); continue; }
      if (ch === '\r') continue;
      field += ch; fieldStart = false;
    }
    buf = buf.slice(i);
    if (final) { if (field !== '' || row.length) endRow(); buf = ''; }
  }
  return {
    push(chunk) {
      stats.bytes += chunk.length;
      if (!decoder) {
        // Кодировку определяем по началу файла: копим первые 64 КБ (или до конца файла).
        head = head ? concat(head, chunk) : chunk;
        if (head.length < 65536) return;
        start(); return;
      }
      buf += decoder.decode(chunk, { stream: true });
      scan(false);
    },
    end() { if (!decoder && head) start(); if (decoder) buf += decoder.decode(); scan(true); if (error) stats.error = error; return stats; },
    stats: () => (error ? { ...stats, error } : stats),
  };
}

// Похоже ли начало файла на UTF-8 (иначе — windows-1251, как часто выгружают Excel и 1С).
function looksUtf8(bytes) {
  try { new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, 65536), { stream: true }); return true; } catch { return false; }
}
const concat = (a, b) => { const c = new Uint8Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; };
