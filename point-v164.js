/* ГИММИ 164.3.86 (аудит, п. 258): табличка с кодом у кассы магазина. Загружается по требованию (fixes-v158.js):
   — продавцу: окно «Табличка для магазина» — картинка с кодом для печати и число желаний по ней;
   — тому, кто открыл ссылку с таблички: подсказка над полем желания, а после публикации — отметка для магазина.
   Код таблички не связан с тем, кто её открыл; магазин узнаёт только о желании, которое и так видно всем. */
(() => {
  'use strict';
  const KEY = 'gimmi_point_v164', DAY = 864e5, W = 1748, H = 2480; // лист A5, 300 точек на дюйм
  const H_ = gimmiCore.html;
  const quoted = name => /[«»"]/.test(name) ? name : '«' + name + '»'; // в названии уже могут быть кавычки
  let memo = null;
  const saved = () => {
    try { const v = JSON.parse(localStorage.getItem(KEY) || 'null') || memo; return v && Date.now() - v.at < DAY ? v : null; }
    catch (e) { gimmiCore.report('point-kept', 'point-v164', e); return memo; }
  };
  const save = v => {
    memo = v;
    try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch (e) { gimmiCore.report('point-kept', 'point-v164', e); } // помним до закрытия вкладки
  };
  const call = async (action, data) => {
    const { data: result, error } = await db.rpc('gimmi_point', { p_action: action, p_data: data || {} });
    if (error) throw error;
    return result;
  };

  /* ---------- Покупатель пришёл с таблички ---------- */
  function hint(v) {
    const form = document.getElementById('wishBarV64');
    if (!form || document.querySelector('[data-point-v164]')) return;
    const box = document.createElement('section');
    box.className = 'published-v158';
    box.dataset.pointV164 = '';
    box.innerHTML = H_`<strong>Нет нужного в магазине ${quoted(v.name)}? Напиши, что ищешь</strong>
      <p class="small muted">Магазин сразу узнает о твоём желании. Ответить смогут и другие продавцы.</p>
      <div class="published-acts-v158"><button type="button" class="btn ghost" data-action="point-quiet-v164">Не сообщать магазину</button></div>`;
    form.before(box);
  }
  async function arrive() {
    const params = new URLSearchParams(location.search), code = params.get('point');
    if (code !== null) {
      params.delete('point');
      history.replaceState(history.state, '', location.pathname + (params.size ? '?' + params : '') + location.hash);
      if (/^[0-9a-f]{12}$/.test(code)) {
        const { data, error } = await db.rpc('gimmi_point_name', { p_code: code });
        if (error) throw error;
        if (data) save({ code, name: String(data), at: Date.now() });
      }
    }
    const v = saved();
    if (v) hint(v); else save(null);
  }
  gimmiCore.actions.on('point-quiet-v164', () => { save(null); document.querySelector('[data-point-v164]')?.remove(); });
  gimmiCore.hooks.on('request:published', async ({ id }) => {
    const v = saved();
    if (!v) return;
    save(null);
    document.querySelector('[data-point-v164]')?.remove();
    try { if ((await call('wish', { code: v.code, request_id: id }))?.noted) toast(`Магазин ${quoted(v.name)} узнает о твоём желании`); }
    catch (e) { gimmiCore.report('point-wish', 'point-v164', e); }
  }, { order: 300, module: 'point-v164' });

  /* ---------- Продавец: табличка ---------- */
  const link = code => { const url = new URL('./', location.href); url.hash = ''; url.search = new URLSearchParams({ point: code }); return url.href; };
  async function draw(canvas, shop) {
    await lazyScriptV138('qrcode-generator-1.4.4.js');
    const font = getComputedStyle(document.body).fontFamily, logo = new Image();
    logo.src = './icon/logo.svg';
    await Promise.all([logo.decode(), document.fonts.load('750 120px ' + font, 'Аб'), document.fonts.load('400 60px ' + font, 'Аб')]);
    canvas.width = W; canvas.height = H;
    const c = canvas.getContext('2d'), qr = qrcode(0, 'M');
    const line = (text, size, y, weight, color) => { // длинное название уменьшаем, чтобы уместилось в строку
      c.fillStyle = color; c.textAlign = 'center';
      do c.font = `${weight} ${size}px ${font}`; while (c.measureText(text).width > W - 260 && (size -= 4) > 30);
      c.fillText(text, W / 2, y);
    };
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H);
    c.strokeStyle = '#2f4a3a'; c.lineWidth = 10; c.beginPath(); c.roundRect(60, 60, W - 120, H - 120, 70); c.stroke();
    const lw = 560, lh = lw * 90 / 379.6; // стороны рисунка из viewBox: у SVG без размеров браузеры отвечают по-разному
    c.drawImage(logo, (W - lw) / 2, 170, lw, lh);
    line('Нет того, что ищешь?', 128, 500, 750, '#1b221d');
    line('Напиши желание — ' + quoted(shop.name), 66, 620, 400, '#1b221d');
    line('сразу узнает и предложит свой вариант', 66, 710, 400, '#1b221d');
    qr.addData(link(shop.code)); qr.make();
    const n = qr.getModuleCount(), cell = Math.floor(1060 / n), x0 = Math.round((W - cell * n) / 2), y0 = 830;
    c.fillStyle = '#000000';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) c.fillRect(x0 + x * cell, y0 + y * cell, cell, cell);
    line('1. Наведи камеру телефона на код', 60, 2060, 600, '#2f4a3a');
    line('2. Напиши, что нужно и за сколько', 60, 2150, 600, '#2f4a3a');
    line('3. Выбери лучшее предложение', 60, 2240, 600, '#2f4a3a');
  }
  const card = s => H_`<article class="g-card" data-sign-shop="${s.shop_id}"><h3 class="g-card__title">${s.name}</h3>${s.code
    ? H_`<canvas class="point-sign-v164" role="img" aria-label="Табличка с кодом: ${s.name}"></canvas>
      <p class="g-card__meta">Желаний по табличке: ${s.wishes}${s.wishes ? H_`, за 30 дней — ${s.month}` : ''}</p>
      <div class="published-acts-v158"><button type="button" class="btn" data-action="point-save-v164">Скачать для печати</button><button type="button" class="btn ghost" data-action="point-link-v164">Скопировать ссылку</button></div>`
    : H_`<p class="g-card__meta">Таблички пока нет.</p><button type="button" class="btn" data-action="point-create-v164">Сделать табличку</button>`}</article>`;
  const shopOf = el => { const box = el.closest('[data-sign-shop]'); return { box, shop: shops.find(s => s.shop_id === box?.dataset.signShop) }; };
  let shops = [];
  async function open() {
    if (!requireAuth()) return;
    gimmiCore.style('point-v164', '.point-sign-v164{display:block;width:min(100%,280px);margin:12px auto;border:1px solid var(--g-line);border-radius:var(--g-radius-sm,8px)}.point-sign-v164~.published-acts-v158{margin-top:12px}');
    enterViewV50('point-signs', open);
    modal({ title: 'Табличка для магазина', body: '<section id="pointSignsV164" data-workspace-private><p role="status" class="loader">Загружаем магазины…</p></section>' });
    await show();
  }
  async function show() {
    const host = document.getElementById('pointSignsV164');
    if (!host) return;
    try {
      shops = await call('list');
      if (!host.isConnected) return;
      host.innerHTML = H_`<p class="small muted">Поставь её у кассы. Покупатель, который не нашёл нужное, напишет желание — ты узнаешь сразу и сможешь ответить. Желание увидят и другие продавцы.</p>${shops.length
        ? shops.map(card) : H_`<div class="empty"><p>Табличка делается для магазина. Сначала добавь магазин.</p><button type="button" class="btn" data-action="point-shop-v164">Мои магазины</button></div>`}`;
      for (const el of host.querySelectorAll('canvas')) await draw(el, shopOf(el).shop);
    } catch (e) {
      gimmiCore.report('point-list', 'point-v164', e);
      if (host.isConnected) host.innerHTML = H_`<div class="empty" role="alert"><p>Не получилось загрузить. Проверь соединение.</p><button type="button" class="btn ghost" data-action="point-retry-v164">Повторить</button></div>`;
    }
  }
  const busy = async (el, fn) => {
    if (el.disabled) return;
    el.disabled = true;
    try { await fn(); } catch (e) { gimmiCore.report('point-act', 'point-v164', e); toast(gimmiCore.humanError(e, 'Не получилось. Попробуй ещё раз')); }
    finally { el.disabled = false; }
  };
  gimmiCore.actions.on('point-retry-v164', show);
  gimmiCore.actions.on('point-shop-v164', () => openShopsHub());
  gimmiCore.actions.on('point-create-v164', el => busy(el, async () => { await call('create', { shop_id: shopOf(el).shop.shop_id }); await show(); }));
  gimmiCore.actions.on('point-link-v164', el => busy(el, async () => { await navigator.clipboard.writeText(link(shopOf(el).shop.code)); toast('Ссылка скопирована'); }));
  gimmiCore.actions.on('point-save-v164', el => busy(el, async () => {
    const blob = await new Promise(done => shopOf(el).box.querySelector('canvas').toBlob(done, 'image/png'));
    if (!blob) throw Error('empty');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'gimmi-tablichka.png'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }));
  window.gimmiPoint = Object.freeze({ arrive, open });
})();
