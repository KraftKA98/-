// ГИММИ 151 (CL-075): приём постбэков партнёрских сетей — подтверждённые покупки, отмены и возвраты.
// Основной формат — постбэк веб-мастера Admitad (макросы [[[admitad_id]]], [[[subid]]], [[[payment_status]]],
// [[[payment_sum]]], [[[order_sum]]], [[[currency]]]); подписи у него нет, поэтому подлинность проверяется секретом
// программы в адресе (в базе хранится только его sha256). Для сетей с подписью — HMAC-SHA256 (verifyHmac).
// Без персональных данных: из запроса берутся только номер действия, статус, суммы, валюта и номер перехода (subid).
//
//   GET|POST /functions/v1/gimmi-partners-v151?program=<uuid>&key=<секрет>&<параметры сети>

const STATUS = {
  pending: 'pending', new: 'pending', hold: 'pending', waiting: 'pending', processing: 'pending', open: 'pending', created: 'pending',
  approved: 'approved', confirmed: 'approved', paid: 'approved', accepted: 'approved', completed: 'approved', success: 'approved',
  declined: 'declined', rejected: 'declined', cancelled: 'declined', canceled: 'declined', cancel: 'declined', fraud: 'declined',
  returned: 'returned', refund: 'returned', refunded: 'returned', return: 'returned', reverted: 'returned', chargeback: 'returned',
};
const pick = (p, ...keys) => { for (const k of keys) { const v = p[k]; if (v !== undefined && v !== null && String(v).trim() !== '' && !/^\[\[\[.*\]\]\]$/.test(String(v))) return String(v).trim(); } return ''; };
const amount = v => { if (v === '') return ''; const n = Number(String(v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n >= 0 && n < 1e10 ? String(Math.round(n * 100) / 100) : ''; };

// Параметры запроса сети → единый вид. null — если чего-то главного нет.
export function parsePostback(network, params) {
  const p = Object.fromEntries(Object.entries(params || {}).map(([k, v]) => [String(k).toLowerCase(), v]));
  const external = network === 'admitad' ? pick(p, 'admitad_id', 'action_id', 'order_id') : pick(p, 'action_id', 'conversion_id', 'order_id', 'id', 'transaction_id');
  const rawStatus = (network === 'admitad' ? pick(p, 'payment_status', 'status') : pick(p, 'status', 'payment_status', 'state')).toLowerCase();
  const status = STATUS[rawStatus] || null;
  if (!external || !/^[A-Za-z0-9_.:-]{1,120}$/.test(external) || !status) return null;
  const currency = pick(p, 'currency', 'payment_currency').toUpperCase().replace(/^(RUR|РУБ)$/, 'RUB');
  return {
    external_id: external, status,
    order_sum: amount(pick(p, 'order_sum', 'cart', 'amount', 'sum')),
    commission: amount(network === 'admitad' ? pick(p, 'payment_sum', 'payout') : pick(p, 'commission', 'payout', 'reward', 'payment_sum')),
    currency: /^[A-Z]{3}$/.test(currency) ? currency : 'RUB',
    subid: pick(p, 'subid', 'sub_id', 'subid1', 'sub1', 'click_id').toLowerCase().slice(0, 64),
  };
}

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
// Подпись: HMAC-SHA256(секрет, параметры без sign, отсортированные по имени, в виде k=v&k=v). Сравнение — за постоянное время.
export async function verifyHmac(secret, params, sign) {
  if (!secret || !/^[0-9a-f]{64}$/i.test(String(sign || ''))) return false;
  const canon = Object.keys(params).filter(k => k !== 'sign' && k !== 'key').sort().map(k => `${k}=${params[k]}`).join('&');
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const want = hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(canon)));
  const got = String(sign).toLowerCase();
  let diff = want.length ^ got.length; for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i % got.length);
  return diff === 0;
}

// Реферальная программа Яндекс Маркета: запрос на создание ссылки (API link/create; clid или place_id, vid, erid).
// Ключ даёт кабинет программы — без него функция не используется (выключено).
export function yandexMarketLinkRequest({ url, clid, placeId, vid, erid, token }) {
  if (!token) return null;
  const q = new URLSearchParams({ url });
  if (placeId) q.set('place_id', String(placeId)); else if (clid) q.set('clid', String(clid)); else return null;
  if (vid) q.set('vid', String(vid).slice(0, 64));
  if (erid) q.set('erid', erid);
  return { url: 'https://api.content.market.yandex.ru/v3/affiliate/partner/link/create?' + q, headers: { Authorization: 'OAuth ' + token, Accept: 'application/json' } };
}
export const yandexMarketLink = data => data?.link?.url || data?.link?.shortUrl || null;

export function createPostbackHandler({ svc, hmacSecrets = {} }) {
  return async function handle(request) {
    const url = new URL(request.url);
    const text = (status, body) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
    if (!['GET', 'POST'].includes(request.method)) return text(405, 'method not allowed');
    const params = Object.fromEntries(url.searchParams);
    if (request.method === 'POST') {
      const type = request.headers.get('content-type') || '';
      try {
        if (/json/.test(type)) Object.assign(params, await request.json());
        else Object.assign(params, Object.fromEntries(new URLSearchParams(await request.text())));
      } catch { return text(400, 'bad request'); }
    }
    const program = String(params.program || '');
    if (!/^[0-9a-f-]{36}$/i.test(program)) return text(400, 'bad request');
    const network = String(params.network || 'admitad').toLowerCase();
    if (params.sign && hmacSecrets[network] && !(await verifyHmac(hmacSecrets[network], params, params.sign))) return text(403, 'forbidden');
    const data = parsePostback(network, params);
    if (!data) return text(400, 'bad request');
    try {
      const r = await svc(program, String(params.key || ''), data);
      if (r?.code === 'forbidden') return text(403, 'forbidden');
      if (!r?.ok) return text(400, 'bad request');
      return text(200, 'ok');
    } catch (e) {
      console.error('gimmi-partners-v151:', e?.message || e);
      return text(503, 'retry later'); // сеть повторит постбэк
    }
  };
}
