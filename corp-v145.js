/* Гимми 145 — корпоративные желания: «Покупаю для компании».
   Это обычное желание с дополнительными сведениями (количество, срок, документы, компания).
   Бюджет желания и цена отклика, как и раньше, хранятся ЗА ВСЁ количество; цена за штуку считается делением.
   ИНН, контактное лицо и вложения сервер отдаёт только автору и откликнувшимся продавцам. */
const corpCoreV145 = (() => {
  'use strict';
  function innValid(value) {
    const x = String(value || '').trim();
    if (!/^(\d{10}|\d{12})$/.test(x)) return false;
    const d = [...x].map(Number),
      sum = k => (k.reduce((s, w, i) => s + w * d[i], 0) % 11) % 10;
    if (x.length === 10) return sum([2, 4, 10, 3, 5, 9, 4, 6, 8]) === d[9];
    return sum([7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === d[10] && sum([3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === d[11];
  }
  const round2 = n => Math.round(n * 100) / 100;
  /* Что ввёл человек → общий бюджет и цена за штуку. */
  function budget(amount, quantity, mode) {
    const a = Number(amount),
      q = Number(quantity);
    if (!(a > 0) || !Number.isInteger(q) || q < 2) return null;
    return mode === 'unit' ? { total: round2(a * q), unit: round2(a) } : { total: round2(a), unit: round2(a / q) };
  }
  /* Баннер показывается по дату окончания включительно, по времени Екатеринбурга (UTC+5). */
  function bannerActive(until, now = Date.now()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(until || ''))) return false;
    return new Date(now + 5 * 3600000).toISOString().slice(0, 10) <= until;
  }
  function tomorrow(now = Date.now()) {
    return new Date(now + 29 * 3600000).toISOString().slice(0, 10);
  }
  const days = o =>
    (o.make_days ?? null) === null && (o.delivery_days ?? null) === null
      ? null
      : Number(o.make_days || 0) + Number(o.delivery_days || 0);
  /* Строки сравнения для компании. sort: 'total' — по итогу, 'days' — по сроку (без срока — в конце). */
  function compareRows(list, quantity, sort = 'total') {
    const rows = list.map(o => ({
      ...o,
      unit: round2(Number(o.price) / quantity),
      total: Number(o.price),
      days: days(o)
    }));
    return rows.sort((x, y) =>
      sort === 'days'
        ? (x.days ?? 1e9) - (y.days ?? 1e9) || x.total - y.total
        : x.total - y.total || (x.days ?? 1e9) - (y.days ?? 1e9)
    );
  }
  const yes = v => (v ? 'да' : 'нет');
  function csv(title, quantity, rows) {
    const cell = v => {
      let s = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const head = [
      'Продавец',
      'Цена за шт., ₽',
      'Итог, ₽',
      'НДС',
      'Срок, дней',
      'Изготовление, дней',
      'Доставка, дней',
      'Логотип',
      'Цена нанесения, ₽',
      'Упаковка',
      'Образец',
      'Рейтинг',
      'Проверенный',
      'Комментарий'
    ];
    const lines = rows.map(r => [
      r.seller,
      r.unit,
      r.total,
      r.vat === 'with' ? 'с НДС' : r.vat === 'without' ? 'без НДС' : 'не указано',
      r.days ?? '',
      r.make_days ?? '',
      r.delivery_days ?? '',
      r.vat ? yes(r.logo) : '',
      r.logo ? (r.logo_price ?? '') : '',
      r.vat ? yes(r.pack) : '',
      r.vat ? yes(r.sample) : '',
      r.rating || '',
      yes(r.verified),
      r.comment || ''
    ]);
    return (
      '﻿' +
      [[`Сравнение предложений: ${title}`], [`Количество: ${quantity} шт.`], [], head, ...lines]
        .map(l => l.map(cell).join(';'))
        .join('\r\n') +
      '\r\n'
    );
  }
  const SVG_BAD =
    /<\s*script|\bon[a-z]+\s*=|javascript:|<\s*foreignObject|<\s*(iframe|embed|object|use|image|a)\b|href\s*=|@import|url\s*\(\s*['"]?\s*(?!#)/i;
  function svgSafe(text) {
    return /<svg[\s>]/i.test(text) && !SVG_BAD.test(text);
  }
  function fileKind(file) {
    const type = file.type,
      name = String(file.name || '').toLowerCase();
    if (type === 'application/pdf' && name.endsWith('.pdf')) return 'pdf';
    if (type === 'image/png') return 'png';
    if (type === 'image/jpeg') return 'jpg';
    if (type === 'image/svg+xml' && name.endsWith('.svg')) return 'svg';
    return null;
  }
  return { innValid, budget, bannerActive, tomorrow, compareRows, csv, svgSafe, fileKind };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = corpCoreV145;

if (typeof document !== 'undefined')
  (() => {
    'use strict';
    const C = corpCoreV145,
      BUCKET = 'gimi-corp-files-v145';
    const corp = new Map(); // id желания → сведения
    const extras = new Map(); // id желания → Map(id отклика → условия)
    let loadedFor = null,
      settings = null,
      settingsAt = 0,
      filter = '',
      pending = null,
      offerPending = null,
      paintTimer = 0;
    const ready = () => typeof db !== 'undefined' && !!db;
    const rub = gimmiCore.money;
    const dateRu = d => {
      const x = new Date(d + 'T00:00:00');
      return Number.isNaN(+x) ? '' : x.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
    };
    const vatText = v => (v === 'with' ? 'С НДС' : v === 'without' ? 'Без НДС' : '');
    const info = id => corp.get(id) || null;

    /* ── Данные ─────────────────────────────────────────────────────────── */
    async function loadSettings(force = false) {
      if (!ready()) return settings;
      if (settings && !force && Date.now() - settingsAt < 600000) return settings;
      const stamp = accountStampV29();
      try {
        const { data, error } = await db.rpc('gimi_corp_settings_v145');
        if (!accountCurrentV29(stamp)) return null;
        if (!error && data) {
          settings = data;
          settingsAt = Date.now();
        }
      } catch {
        /* без настроек акцент и подсказки просто не показываются */
      }
      return settings;
    }
    document.addEventListener('gimmi:account', () => {
      corp.clear();
      extras.clear();
      loadedFor = null;
      loadedAt = 0;
      filter = '';
      settings = null;
      settingsAt = 0;
      bannerCheckedAt = 0;
      schedulePaint();
    });
    async function loadCorp(ids = null) {
      const stamp = accountStampV29();
      if (!ready()) return;
      try {
        const { data, error } = await db.rpc('gimi_corp_list_v145', { p_ids: ids });
        if (error || !accountCurrentV29(stamp)) return;
        if (!ids) {
          for (const [id, v] of corp) if (!v.keep) corp.delete(id);
        }
        for (const row of Array.isArray(data) ? data : []) corp.set(row.id, ids ? { ...row, keep: true } : row);
        schedulePaint();
      } catch {
        /* пометки появятся при следующем обновлении */
      }
    }
    async function loadExtras(requestId) {
      const stamp = accountStampV29();
      if (!ready() || !user) return new Map();
      try {
        const { data, error } = await db.rpc('gimi_corp_offers_v145', { p_request: requestId });
        if (error) throw error;
        if (!accountCurrentV29(stamp)) return new Map();
        const map = new Map((Array.isArray(data) ? data : []).map(x => [x.offer_id, x]));
        extras.set(requestId, map);
        schedulePaint();
        return map;
      } catch {
        return extras.get(requestId) || new Map();
      }
    }
    async function download(path, name) {
      try {
        const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, 300, { download: name || true });
        if (error || !data?.signedUrl) throw Error();
        const link = document.createElement('a');
        link.href = data.signedUrl;
        link.rel = 'noopener';
        link.target = '_blank';
        document.body.append(link);
        link.click();
        link.remove();
      } catch {
        toast('Не удалось открыть файл. Попробуй ещё раз.');
      }
    }
    async function checkFile(file, kinds) {
      const kind = C.fileKind(file);
      if (!kind || !kinds.includes(kind))
        throw Error(kinds.length === 1 ? 'Подойдёт только файл PDF' : 'Подойдут файлы PDF, PNG, JPG или SVG');
      if (!file.size || file.size > 10 * 1024 * 1024) throw Error('Файл — до 10 МБ и не пустой');
      if (kind === 'svg' && !C.svgSafe(await file.text()))
        throw Error(
          'Этот SVG содержит скрипты или внешние ссылки. Сохрани логотип как «простой SVG» или приложи PNG / PDF.'
        );
      return kind;
    }
    // ГИММИ 158 (AUDIT-118): хранилище больше не принимает SVG — проверенный логотип превращаем в PNG прямо в браузере.
    async function svgToPng(file) {
      const url = URL.createObjectURL(new Blob([await file.text()], { type: 'image/svg+xml' }));
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        const w0 = img.naturalWidth || 1024,
          h0 = img.naturalHeight || 1024,
          k = 1024 / Math.max(w0, h0);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w0 * k));
        canvas.height = Math.max(1, Math.round(h0 * k));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(done => canvas.toBlob(done, 'image/png'));
        if (!blob) throw Error('empty');
        return new File([blob], file.name.replace(/\.svg$/i, '') + '.png', { type: 'image/png' });
      } catch (e) {
        gimmiCore.report('svg_to_png', 'corp-v145', e);
        throw Error('Не удалось подготовить SVG-логотип. Приложи его как PNG или PDF.');
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    async function upload(file, kind, requestId, actor) {
      if (kind === 'svg') {
        file = await svgToPng(file);
        kind = 'png';
      }
      const path = `${actor}/${requestId}/${crypto.randomUUID()}.${kind}`;
      const types = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml' };
      const { error } = await db.storage.from(BUCKET).upload(path, file, { contentType: types[kind], upsert: false });
      if (error) throw Error('Не загрузился файл «' + file.name + '». Проверь интернет и повтори.');
      return { path, name: file.name };
    }

    /* ── 1. Форма желания ───────────────────────────────────────────────── */
    const check = (name, label) =>
      `<label class="corp-check-v145"><input type="checkbox" name="${name}"> ${label}</label>`;
    function formMarkup() {
      return `<label class="corp-toggle-v145"><input type="checkbox" name="corp_on"><span><b>${uiIcon('building')}Покупаю для компании</b><small>Количество, срок, счёт и НДС — продавцы сразу увидят условия</small></span></label>
    <div class="corp-fields-v145" data-corp-fields-v145 hidden>
      <label class="fieldset"><span class="fieldlabel">Количество, шт.</span><input class="field" type="number" name="corp_qty" min="2" max="10000" step="1" inputmode="numeric" placeholder="Например, 50"></label>
      <fieldset class="fieldset corp-set-v145"><legend class="fieldlabel">Бюджет</legend>
        <div class="corp-seg-v145"><label><input type="radio" name="corp_mode" value="unit" checked> за штуку</label><label><input type="radio" name="corp_mode" value="total"> на весь заказ</label></div>
        <input class="field" type="number" name="corp_amount" min="1" max="1000000000" step="0.01" inputmode="decimal" placeholder="Сумма, ₽"><span class="small" data-corp-sum-v145 aria-live="polite"></span></fieldset>
      <label class="fieldset"><span class="fieldlabel">К какой дате нужно</span><input class="field" type="date" name="corp_by" min="${C.tomorrow()}"></label>
      <fieldset class="fieldset corp-set-v145"><legend class="fieldlabel">Документы</legend>${check('corp_invoice', 'Нужен счёт')}
        <div class="corp-seg-v145"><label><input type="radio" name="corp_vat" value="with"> С НДС</label><label><input type="radio" name="corp_vat" value="without"> Без НДС</label><label><input type="radio" name="corp_vat" value="any" checked> Неважно</label></div>
        ${check('corp_upd', 'Нужны закрывающие документы (УПД)')}</fieldset>
      <fieldset class="fieldset corp-set-v145"><legend class="fieldlabel">Оформление</legend>${check('corp_logo', 'Нужно нанести логотип')}${check('corp_pack', 'Нужна подарочная упаковка')}</fieldset>
      <div class="fieldset"><span class="fieldlabel">Техзадание и логотип — необязательно</span><p class="small muted">До 5 файлов: PDF, PNG, JPG или SVG, каждый до 10 МБ. Их увидят только продавцы, которые откликнулись.</p>
        <label class="btn ghost corp-file-add-v145">＋ Приложить файл<input type="file" accept="application/pdf,image/png,image/jpeg,image/svg+xml,.pdf,.png,.jpg,.jpeg,.svg" multiple data-corp-files-v145 hidden></label><ul class="corp-files-v145" data-corp-file-list-v145></ul></div>
      <fieldset class="fieldset corp-set-v145"><legend class="fieldlabel">Компания</legend>
        <label class="fieldset"><span class="fieldlabel">ИНН</span><input class="field" name="corp_inn" inputmode="numeric" maxlength="12" pattern="[0-9]{10}|[0-9]{12}" autocomplete="off" placeholder="10 или 12 цифр"><span class="small" data-corp-inn-note-v145 aria-live="polite"></span></label>
        <label class="fieldset"><span class="fieldlabel">Название компании</span><input class="field" name="corp_company" maxlength="200" autocomplete="organization"></label>
        ${check('corp_hide', 'Не показывать название компании до отклика')}
        <label class="fieldset"><span class="fieldlabel">Контактное лицо</span><input class="field" name="corp_contact" maxlength="120" autocomplete="name" placeholder="Имя и фамилия"></label>
        <label class="fieldset"><span class="fieldlabel">Должность — необязательно</span><input class="field" name="corp_role" maxlength="120" autocomplete="organization-title"></label>
        <p class="small muted">ИНН и контактное лицо увидят только продавцы, которые откликнулись. Данные компании сохранятся в профиле — в следующий раз вводить не придётся.</p></fieldset>
    </div>`;
    }
    const corpRequired = ['corp_qty', 'corp_amount', 'corp_by', 'corp_inn', 'corp_company', 'corp_contact'];
    function syncForm(form) {
      const el = form.elements,
        on = !!el.corp_on?.checked,
        box = form.querySelector('[data-corp-fields-v145]');
      if (!box) return;
      box.hidden = !on;
      for (const name of corpRequired) if (el[name]) el[name].required = on;
      for (const field of box.querySelectorAll('input,select,textarea'))
        if (field.type !== 'file') field.disabled = !on;
      const budgetLabel = el.budget?.closest('label'),
        qtyLabel = el.quantity?.closest('label');
      if (budgetLabel) budgetLabel.classList.toggle('corp-off-v145', on);
      if (qtyLabel) qtyLabel.classList.toggle('corp-off-v145', on);
      form.querySelector('.quick-v91')?.classList.toggle('corp-off-v145', on);
      if (!on) return;
      if (el.corp_lines153) window.lots153?.sync(form);
      const qty = Number(el.corp_qty.value),
        mode = el.corp_mode.value,
        sum = C.budget(el.corp_amount.value, qty, mode),
        note = box.querySelector('[data-corp-sum-v145]');
      note.textContent = el.corp_lines153?.value.trim()
        ? 'Итог по всем позициям без доставки'
        : sum
          ? mode === 'unit'
            ? `Итого за ${qty} шт.: ${rub(sum.total)}`
            : `Это около ${rub(sum.unit)} за штуку`
          : 'Укажи количество и сумму — посчитаем второе значение сами';
      if (sum && el.budget) el.budget.value = String(sum.total);
      // Количество самого желания — то же, что у компании: тогда бюджет и цены откликов везде считаются «за всё количество».
      // Обычная форма выключает поле количества для услуг — у корпоративного заказа оно нужно в любой категории.
      if (el.quantity && !el.quantity.readOnly) {
        el.quantity.disabled = false;
        el.quantity.value = Number.isInteger(qty) && qty >= 2 && qty <= 10000 ? String(qty) : '1';
      }
      const inn = el.corp_inn.value.trim(),
        innNote = box.querySelector('[data-corp-inn-note-v145]');
      el.corp_inn.setCustomValidity(inn && !C.innValid(inn) ? 'Проверь ИНН: в нём ошибка' : '');
      if (inn.length >= 10 && !C.innValid(inn)) innNote.textContent = 'Проверь ИНН: контрольная цифра не сходится';
      else if (innNote.dataset.state !== 'found') innNote.textContent = '';
      el.corp_by.setCustomValidity(
        el.corp_by.value && el.corp_by.value < C.tomorrow() ? 'Дата — не раньше завтрашнего дня' : ''
      );
    }
    function readForm(form) {
      const el = form.elements;
      if (!el.corp_on?.checked) return null;
      const qty = Number(el.corp_qty.value),
        mode = el.corp_mode.value,
        sum = C.budget(el.corp_amount.value, qty, mode);
      if (!Number.isInteger(qty) || qty < 2 || qty > 10000)
        throw Error('Количество для компании — целое число от 2 до 10 000');
      if (!sum) throw Error('Укажи бюджет за штуку или на весь заказ');
      if (!el.corp_by.value || el.corp_by.value < C.tomorrow())
        throw Error('Дата «к какой дате нужно» — не раньше завтрашнего дня');
      if (!C.innValid(el.corp_inn.value.trim())) throw Error('Проверь ИНН: 10 цифр для организации или 12 для ИП');
      if (el.corp_company.value.trim().length < 2) throw Error('Укажи название компании');
      if (el.corp_contact.value.trim().length < 2) throw Error('Укажи контактное лицо');
      return {
        quantity: qty,
        budget_mode: mode,
        need_by: el.corp_by.value,
        need_invoice: el.corp_invoice.checked,
        vat: el.corp_vat.value,
        need_upd: el.corp_upd.checked,
        need_logo: el.corp_logo.checked,
        need_pack: el.corp_pack.checked,
        company_name: el.corp_company.value.trim(),
        hide_company: el.corp_hide.checked,
        inn: el.corp_inn.value.trim(),
        contact_name: el.corp_contact.value.trim(),
        contact_role: el.corp_role.value.trim(),
        total: sum.total,
        unit: sum.unit
      };
    }
    function drawFiles(form) {
      const list = form.querySelector('[data-corp-file-list-v145]'),
        state = form.corpFilesV145;
      list.innerHTML = [
        ...state.keep.map((f, i) => ['keep', i, f.name]),
        ...state.add.map((f, i) => ['add', i, f.file.name])
      ]
        .map(
          ([kind, i, name]) =>
            `<li><span>📎 ${esc(name)}</span><button type="button" class="mini-link" data-corp-file-remove-v145="${kind}:${i}">Убрать</button></li>`
        )
        .join('');
    }
    async function lookupInn(form) {
      const el = form.elements,
        inn = el.corp_inn.value.trim(),
        note = form.querySelector('[data-corp-inn-note-v145]');
      if (!C.innValid(inn) || !user || form.corpLookupV145 === inn) return;
      const s = await loadSettings();
      if (s?.inn_lookup !== true) return; // пока ключ не подключён, функция не вызывается вовсе
      form.corpLookupV145 = inn;
      try {
        const { data, error } = await db.functions.invoke('gimi-company-v145', { body: { inn } });
        if (error || !data?.found || el.corp_inn.value.trim() !== inn) return;
        if (!el.corp_company.value.trim() || el.corp_company.dataset.auto === '1') {
          el.corp_company.value = data.name;
          el.corp_company.dataset.auto = '1';
        }
        note.dataset.state = 'found';
        note.textContent = 'Нашли: ' + data.name + (data.address ? ' · ' + data.address : '');
      } catch {
        /* название можно ввести вручную */
      }
    }
    function fillForm(form, v) {
      const el = form.elements;
      if (!v) return;
      for (const [name, key] of [
        ['corp_inn', 'inn'],
        ['corp_company', 'company_name'],
        ['corp_contact', 'contact_name'],
        ['corp_role', 'contact_role'],
        ['corp_by', 'need_by']
      ])
        if (v[key] && !el[name].value) el[name].value = v[key];
      for (const [name, key] of [
        ['corp_invoice', 'need_invoice'],
        ['corp_upd', 'need_upd'],
        ['corp_logo', 'need_logo'],
        ['corp_pack', 'need_pack'],
        ['corp_hide', 'hide_company']
      ])
        if (key in v) el[name].checked = !!v[key];
      if (v.vat) el.corp_vat.value = v.vat;
      if (v.budget_mode) el.corp_mode.value = v.budget_mode;
      if (v.quantity) el.corp_qty.value = v.quantity;
      if (v.quantity && v.total)
        el.corp_amount.value = v.budget_mode === 'unit' ? Math.round((v.total / v.quantity) * 100) / 100 : v.total;
    }
    function bindForm(form, state, turnOn) {
      if (form.querySelector('[name=corp_on]')) return;
      const holder = document.createElement('div');
      holder.className = 'corp-form-v145';
      holder.innerHTML = formMarkup();
      // Переключатель — в самом начале формы (первый шаг), поля компании — на шаге с бюджетом, на месте обычного бюджета.
      const toggle = holder.firstElementChild,
        steps = form.wizardV59?.sections;
      if (steps?.[0]) {
        const top = document.createElement('div');
        top.className = 'corp-form-v145';
        top.append(toggle);
        steps[0].prepend(top);
      }
      const budgetLabel = form.elements.budget.closest('label') || form.elements.budget;
      budgetLabel.after(holder);
      form.corpFilesV145 = { keep: [], add: [] };
      if (!state?.editing) {
        const box = holder.querySelector('[data-corp-fields-v145]');
        box.insertAdjacentHTML(
          'afterbegin',
          `<details class="panel153"><summary>Несколько позиций</summary>
        <p class="small">От 2 до 50 строк. Название, количество и цена за единицу обязательны. Через точку с запятой можно добавить единицу, категорию, характеристики, комментарий, документы и номер фото. Список видят участники площадки. Не указывай контакты.</p>
        <textarea class="field" aria-label="Список позиций" rows="4" name="corp_lines153" placeholder="Блокнот;12;350;шт&#10;Ручка;20;95;шт"></textarea>
        <p class="small">Загрузить CSV или TSV без заголовка</p><label class="g-file"><span>Выбрать файл</span><input type="file" accept=".csv,.tsv" aria-label="Загрузить CSV или TSV без заголовка" data-import153><span class="g-file-name" data-g-file-name></span></label>
        <p class="small muted">Позиции будут видны в заявке. Контакты и личные документы сюда не добавляй.</p>
        <div data-estimate153 hidden>
          <label class="fieldset">Доставка, ₽<input type="number" name="corp_freight153" class="field" min="0" max="1000000000" step="0.01" inputmode="decimal" placeholder="Ещё неизвестна"></label>
          <label class="fieldset" data-rate153>Ставка НДС в цене товаров, %<input type="number" name="corp_tax153" class="field" min="0" max="100" step="0.01" inputmode="decimal" placeholder="Уточнить"></label>
          <small>Для личного расчёта. Продавцы увидят бюджет товаров без доставки.</small>
        </div>
        <p class="small" data-preview153 style="white-space:pre-line" aria-live="polite"></p></details>`
        );
        lazyScriptV138('lots-v153.js')
          .then(() => {
            window.lots153.bind(form);
            syncForm(form);
          })
          .catch(() => {
            box.querySelector('[data-preview153]').textContent = 'Список недоступен. Открой форму повторно.';
          });
      }
      const original = state?.editing ? info(state.id) : null;
      const el = form.elements;
      if (original?.full) {
        el.corp_on.checked = true;
        fillForm(form, { ...original, company_name: original.company, total: Number(state.original?.budget) });
        form.corpFilesV145.keep = Array.isArray(original.files) ? original.files.slice(0, 5) : [];
        el.corp_qty.readOnly = Number(state.original?.quantity) > 1;
      } else if (turnOn) el.corp_on.checked = true;
      drawFiles(form);
      syncForm(form);
      form.addEventListener('restore-corp-files', () => drawFiles(form));
      const refresh = () => queueMicrotask(() => syncForm(form));
      form.addEventListener('input', refresh);
      form.addEventListener('change', refresh);
      el.corp_inn.addEventListener('change', () => void lookupInn(form));
      el.corp_company.addEventListener('input', () => {
        delete el.corp_company.dataset.auto;
      });
      el.corp_on.addEventListener('change', () => {
        if (el.corp_on.checked) void prefillCompany(form);
      });
      holder.querySelector('[data-corp-files-v145]').addEventListener('change', async event => {
        const input = event.target,
          files = [...input.files];
        input.value = '';
        try {
          if (form.corpFilesV145.keep.length + form.corpFilesV145.add.length + files.length > 5)
            throw Error('Можно приложить не больше 5 файлов');
          for (const file of files)
            form.corpFilesV145.add.push({ file, kind: await checkFile(file, ['pdf', 'png', 'jpg', 'svg']) });
        } catch (error) {
          toast(error.message);
        }
        drawFiles(form);
        form.dispatchEvent(new Event('input', { bubbles: true }));
      });
      holder.addEventListener('click', event => {
        const key = event.target.closest?.('[data-corp-file-remove-v145]')?.dataset.corpFileRemoveV145;
        if (!key) return;
        const [kind, at] = key.split(':');
        form.corpFilesV145[kind].splice(Number(at), 1);
        drawFiles(form);
        form.dispatchEvent(new Event('input', { bubbles: true }));
      });
      if (el.corp_on.checked && !original) void prefillCompany(form);
    }
    async function prefillCompany(form) {
      if (!user || !ready() || form.corpPrefilledV145) return;
      form.corpPrefilledV145 = true;
      try {
        const { data } = await db.rpc('gimi_corp_profile_v145', { p_action: 'get', p_data: {} });
        if (data?.company && form.isConnected) {
          fillForm(form, {
            inn: data.company.inn,
            company_name: data.company.name,
            contact_name: data.company.contact_name,
            contact_role: data.company.contact_role
          });
          syncForm(form);
        }
      } catch {
        /* введут вручную */
      }
    }
    async function finishWish() {
      const p = pending;
      if (!p || p.saving || !user || user.id !== p.actor) return;
      p.saving = true;
      try {
        const { data: row } = await db
          .from('requests')
          .select('id')
          .eq('id', p.id)
          .eq('buyer_id', p.actor)
          .maybeSingle();
        if (!row) return; // желание ещё не опубликовано (например, открыт предпросмотр)
        for (const item of p.files.add) if (!item.done) item.done = await upload(item.file, item.kind, p.id, p.actor);
        const { total, unit, ...body } = p.data;
        const { error } = await db.rpc(body.lines ? 'gimmi_lots_v153' : 'gimi_corp_save_v145', {
          p_request: p.id,
          ...(body.lines ? { p_action: 'create' } : {}),
          p_data: { ...body, files: [...p.files.keep, ...p.files.add.map(x => x.done)] }
        });
        if (error) throw error;
        pending = null;
        await loadCorp([p.id]);
      } catch (error) {
        p.failed = true;
        toast(
          'Желание опубликовано, но сведения компании не сохранились: ' +
            (error.message || 'ошибка') +
            ' Открой желание и нажми «Изменить», чтобы повторить.'
        );
      } finally {
        if (pending === p) p.saving = false;
      }
    }
    /* Публикация идёт через несколько обёрток и не всегда возвращает обещание — поэтому ждём появления желания до 45 секунд. */
    async function chase() {
      const p = pending;
      if (!p) return;
      p.until = Date.now() + 45000; // каждое новое действие (подтверждение, обновление) продлевает ожидание
      if (p.chasing) return;
      p.chasing = true;
      while (Date.now() < p.until && pending === p && !p.failed) {
        if (!p.actor && user) p.actor = user.id;
        await finishWish();
        if (pending !== p) break;
        await new Promise(r => setTimeout(r, 1500));
      }
      p.chasing = false;
    }
    function stash(form) {
      const state = requestEditorState;
      if (!state || !form?.elements?.corp_on) return true;
      try {
        syncForm(form);
        const data = readForm(form);
        if (!data) {
          if (pending?.id === state.id) pending = null;
          return true;
        }
        if (form.elements.corp_lines153?.value.trim()) {
          if (!window.lots153) throw Error('Дождись загрузки списка позиций');
          data.lines = window.lots153.read(form.elements.corp_lines153.value).lines;
        }
        pending = { id: state.id, actor: user?.id || null, data, files: form.corpFilesV145, saving: false };
        return true;
      } catch (error) {
        toast(error.message);
        return false;
      }
    }
    /* У корпоративного заказа бюджет всегда общий, а цена за штуку считается из количества компании —
     поэтому обычная приписка «Бюджет указан за штуку» в описание не добавляется. */
    if (typeof requestDescription === 'function') {
      const baseDescription = requestDescription;
      requestDescription = function (formData, category) {
        if (!formData?.get?.('corp_on')) return baseDescription.apply(this, arguments);
        const copy = new FormData();
        for (const [key, value] of formData)
          if (key !== 'budget_unit' && !key.startsWith('corp_')) copy.append(key, value);
        return baseDescription.call(this, copy, category);
      };
    }
    if (typeof updateQuantityFormV55 === 'function') {
      const baseQuantity = updateQuantityFormV55;
      updateQuantityFormV55 = function (form) {
        const result = baseQuantity.apply(this, arguments);
        try {
          if (form?.elements?.corp_on?.checked) syncForm(form);
        } catch {
          /* форма без корпоративных полей */
        }
        return result;
      };
    }
    const baseEditor = openRequestEditor;
    openRequestEditor = function (id = null, prefill = {}) {
      const turnOn = !!(prefill && prefill.corpV145);
      if (turnOn) {
        prefill = { ...prefill };
        delete prefill.corpV145;
      }
      const result = baseEditor.call(this, id, prefill);
      const form = $('modal')?.querySelector('form');
      if (form?.elements?.title && form.elements.budget && requestEditorState)
        bindForm(form, requestEditorState, turnOn);
      return result;
    };
    const baseSubmit = submitRequestEditor;
    submitRequestEditor = async function (event) {
      const form = event?.target;
      if (form?.elements?.corp_on && !stash(form)) {
        event.preventDefault?.();
        return;
      }
      const result = await baseSubmit.apply(this, arguments);
      if (pending) {
        if (!pending.actor && user) pending.actor = user.id;
        const preview = document.getElementById('wishPreviewV42');
        if (preview && !preview.querySelector('.corp-preview-v145')) {
          const d = pending.data,
            p = document.createElement('p');
          p.className = 'corp-preview-v145';
          p.textContent = `🏢 Корпоративный заказ · ${d.quantity} шт. · ${rub(d.unit)} за шт., итого ${rub(d.total)} · нужно к ${dateRu(d.need_by)} · ${d.hide_company ? 'название компании скрыто до отклика' : d.company_name}`;
          if (d.lines) p.textContent += ' · ' + d.lines.map(x => x[0] + ' × ' + x[1]).join(' · ');
          preview.querySelector('article')?.append(p);
        }
        void chase();
      }
      return result;
    };
    if (typeof confirmWishV42 === 'function') {
      const baseConfirm = confirmWishV42;
      confirmWishV42 = async function () {
        const result = await baseConfirm.apply(this, arguments);
        void chase();
        return result;
      };
    }
    function openCorpWish() {
      if (typeof closeModal === 'function' && $('overlay')?.classList.contains('show')) closeModal();
      openRequestEditor(null, { corpV145: true });
    }
    window.openCorpWishV145 = openCorpWish;

    /* ── 2. Пометки в ленте и на странице желания ───────────────────────── */
    function chips(v) {
      return [
        v.need_invoice && 'Счёт',
        vatText(v.vat),
        v.need_upd && 'УПД',
        v.need_logo && 'Логотип',
        v.need_pack && 'Упаковка'
      ]
        .filter(Boolean)
        .map(t => `<span class="corp-doc-v145">${t}</span>`)
        .join('');
    }
    function cardMarkup(v, r) {
      const unit = r ? Math.round((Number(r.budget) / v.quantity) * 100) / 100 : null;
      return `<span class="corp-badge-v145">${uiIcon('building')}Корпоративный заказ · ${Number(v.quantity).toLocaleString('ru-RU')} шт.</span><span class="corp-line-v145">к ${esc(dateRu(v.need_by))}${unit ? ` · ${esc(rub(unit))} за шт.` : ''}</span><span class="corp-docs-v145">${chips(v)}</span>`;
    }
    function pageMarkup(v, r) {
      const unit = Math.round((Number(r.budget) / v.quantity) * 100) / 100,
        mine = r.buyer_id === user?.id;
      const files =
        v.full && Array.isArray(v.files) && v.files.length
          ? `<div class="corp-page-files-v145"><b>Вложения</b>${v.files.map(f => `<button type="button" class="mini-link" data-corp-download-v145="${esc(f.path)}" data-name="${esc(f.name)}">📎 ${esc(f.name)}</button>`).join('')}</div>`
          : '';
      return `<p class="corp-badge-v145">${uiIcon('building')}Корпоративный заказ · ${Number(v.quantity).toLocaleString('ru-RU')} шт.</p>
      <dl class="corp-dl-v145"><dt>Нужно к</dt><dd>${esc(dateRu(v.need_by))}</dd><dt>Бюджет</dt><dd>${esc(rub(unit))} за шт. · итого ${esc(rub(r.budget))}</dd>
      <dt>Компания</dt><dd>${v.company ? esc(v.company) : 'Название откроется после отклика'}</dd>
      ${v.full ? `<dt>ИНН</dt><dd>${esc(v.inn)}</dd><dt>Контакт</dt><dd>${esc(v.contact_name)}${v.contact_role ? ', ' + esc(v.contact_role) : ''}</dd>` : ''}</dl>
      <div class="corp-docs-v145">${chips(v) || '<span class="small muted">Особых требований к документам нет</span>'}</div>${files}
      ${v.full ? '' : '<p class="small muted">ИНН, контактное лицо и вложения видят продавцы, которые откликнулись.</p>'}
      ${mine ? `<p class="small muted">${v.hide_company ? 'Название компании скрыто — его видят только откликнувшиеся продавцы. ' : ''}ИНН и контакт видят только продавцы, которые откликнулись.</p><button type="button" class="btn ghost block" data-corp-compare-v145="${esc(r.id)}">${uiIcon('chart')}Сравнение для компании</button>` : ''}`;
    }
    function offerLine(x) {
      const d = [
        x.make_days != null && `изготовление ${x.make_days} дн.`,
        x.delivery_days != null && `доставка ${x.delivery_days} дн.`
      ]
        .filter(Boolean)
        .join(', ');
      return `<span class="corp-doc-v145">${vatText(x.vat)}</span>${d ? `<span class="corp-doc-v145">${esc(d)}</span>` : ''}${x.sample ? '<span class="corp-doc-v145">Пришлю образец</span>' : ''}${x.logo ? `<span class="corp-doc-v145">Логотип${x.logo_price != null ? ' +' + esc(rub(x.logo_price)) : ''}</span>` : ''}${x.pack ? '<span class="corp-doc-v145">Упаковка</span>' : ''}${x.file ? `<button type="button" class="mini-link" data-corp-download-v145="${esc(x.file.path)}" data-name="${esc(x.file.name)}">${uiIcon('clip')}Коммерческое предложение</button>` : ''}${x.comment ? `<span class="corp-comment-v145">${esc(x.comment)}</span>` : ''}`;
    }
    /* Сведения подгружаются сами: при первом показе, после смены аккаунта и не реже раза в две минуты. */
    // The settings affect only the seasonal accent here. Forms request them directly.
    const businessEntry = document.querySelector('.home-paths-v32 [data-corp-open-v145]');
    let bannerNear = !('IntersectionObserver' in window),
      bannerCheckedAt = 0;
    if (businessEntry && !bannerNear) {
      const observer = new IntersectionObserver(
        ([entry]) => {
          bannerNear = entry.isIntersecting;
          if (bannerNear) schedulePaint();
        },
        { rootMargin: '120px' }
      );
      observer.observe(businessEntry);
    }
    let loadedAt = 0,
      loading = false;
    function ensure(force = false) {
      if (!ready()) return;
      if (businessEntry && bannerNear && Date.now() - bannerCheckedAt >= 120000) {
        bannerCheckedAt = Date.now();
        void loadSettings().then(highlightBusiness);
      }
      // A guest with an empty feed has no cards to decorate. The catalog and
      // authenticated workflows still prepare the full corporate filter.
      if (loading || (!user && !requests.length && mode === 'home' && !document.querySelector('[data-wish-id]')))
        return;
      const key = (typeof user !== 'undefined' && user?.id) || 'guest';
      if (loadedFor === key && Date.now() - loadedAt < (force ? 15000 : 120000)) return;
      loading = true;
      loadedFor = key;
      loadedAt = Date.now();
      void loadCorp().finally(() => {
        loading = false;
        schedulePaint();
      });
    }
    function paint() {
      paintTimer = 0;
      if (typeof requests === 'undefined') return;
      ensure();
      for (const card of document.querySelectorAll('[data-wish-id]')) {
        const v = info(card.dataset.wishId),
          mark = card.querySelector(':scope [data-corp-card-v145]');
        if (!v) {
          mark?.remove();
          continue;
        }
        if (mark) continue;
        const box = document.createElement('div');
        box.dataset.corpCardV145 = '';
        box.className = 'corp-card-v145';
        box.innerHTML = cardMarkup(
          v,
          requests.find(r => r.id === card.dataset.wishId)
        );
        (card.querySelector('h3,h2,.wish-title-v64') || card.firstElementChild || card).after(box);
      }
      const host = document.getElementById('requestOffers'),
        id = host?.dataset.requestId;
      if (host && id) {
        const v = info(id),
          r = requests.find(x => x.id === id),
          panel = $('modal')?.querySelector('[data-corp-page-v145]');
        if (v && r && (!panel || panel.dataset.corpPageV145 !== id + ':' + (v.full ? 1 : 0))) {
          panel?.remove();
          const box = document.createElement('section');
          box.className = 'corp-page-v145';
          box.dataset.corpPageV145 = id + ':' + (v.full ? 1 : 0);
          box.innerHTML = pageMarkup(v, r);
          ($('modal').querySelector('.request-price-v49') || host.closest('section') || host).after(box);
          if (user && r.status === 'open')
            lazyScriptV138('lots-v153.js')
              .then(() => window.lots153.show(box, id))
              .catch(() => {});
        }
        const map = extras.get(id);
        if (v && map)
          for (const cardEl of host.querySelectorAll('[data-offer-id]')) {
            const x = map.get(cardEl.dataset.offerId);
            if (!x || cardEl.querySelector('[data-corp-offer-v145]')) continue;
            const o = offers.find(o => o.id === cardEl.dataset.offerId),
              line = document.createElement('p');
            line.dataset.corpOfferV145 = '';
            line.className = 'corp-offer-v145';
            line.innerHTML =
              (o ? `<b>${esc(rub(Math.round((Number(o.price) / v.quantity) * 100) / 100))} за шт.</b>` : '') +
              offerLine(x);
            (cardEl.querySelector('h3') || cardEl.firstElementChild).after(line);
          }
      }
      decorate();
    }
    function schedulePaint() {
      if (!paintTimer) paintTimer = setTimeout(paint, 60);
    }

    /* ГИММИ 159 (AUDIT-023): подписчик хука вместо обёртки showRequest.
     Свежие сведения: после отклика продавцу открываются ИНН и контакт. */
    gimmiCore.hooks.on(
      'request:shown',
      ({ id }) => {
        if (ready() && typeof id === 'string')
          void loadCorp([id]).then(() => {
            if (info(id) && user) void loadExtras(id);
          });
      },
      { order: 160, module: 'corp-v145' }
    );

    /* ── Фильтр каталога ────────────────────────────────────────────────── */
    const baseVisible = visibleCatalogRequests;
    visibleCatalogRequests = function () {
      const list = baseVisible.apply(this, arguments);
      return filter === 'corp'
        ? list.filter(r => corp.has(r.id))
        : filter === 'private'
          ? list.filter(r => !corp.has(r.id))
          : list;
    };
    function filterBar() {
      const host = document.getElementById('catalogRequests');
      if (!host || document.getElementById('corpFilterV145')) return;
      const bar = document.createElement('div');
      bar.id = 'corpFilterV145';
      bar.className = 'corp-filter-v145';
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', 'Кто покупает');
      bar.innerHTML = [
        ['', 'Все желания'],
        ['corp', '🏢 Только корпоративные'],
        ['private', 'Только частные']
      ]
        .map(
          ([value, label]) =>
            `<button type="button" class="corp-filter-btn-v145" data-corp-filter-v145="${value}" aria-pressed="${filter === value}">${uiIconLabel(label)}</button>`
        )
        .join('');
      host.before(bar);
    }

    /* ── 3. Отклик продавца на корпоративное желание ────────────────────── */
    function offerMarkup(v) {
      return `<fieldset class="fieldset corp-set-v145 corp-offer-form-v145" data-corp-offer-form-v145><legend class="fieldlabel">${uiIcon('building')}Условия для компании · ${v.quantity} шт.</legend>
      <p class="small muted">Цену укажи выше — за штуку; итог за ${v.quantity} шт. посчитается сам.</p>
      <div class="corp-seg-v145"><label><input type="radio" name="corp_ovat" value="with" required> Цена с НДС</label><label><input type="radio" name="corp_ovat" value="without" required> Без НДС</label></div>
      <div class="corp-two-v145"><label class="fieldset"><span class="fieldlabel">Изготовление, дней</span><input class="field" type="number" name="corp_make" min="0" max="365" step="1" inputmode="numeric"></label><label class="fieldset"><span class="fieldlabel">Доставка, дней</span><input class="field" type="number" name="corp_delivery" min="0" max="365" step="1" inputmode="numeric"></label></div>
      ${check('corp_sample', 'Могу прислать образец')}${check('corp_ologo', 'Нанесу логотип')}
      <label class="fieldset" data-corp-logo-price-v145 hidden><span class="fieldlabel">Цена нанесения за весь заказ, ₽ — если не входит в цену</span><input class="field" type="number" name="corp_logo_price" min="0" max="1000000000" step="0.01" inputmode="decimal"></label>
      ${check('corp_opack', 'Сделаю подарочную упаковку')}
      <label class="fieldset"><span class="fieldlabel">Комментарий для закупщика — необязательно</span><textarea class="field" name="corp_comment" maxlength="1000" placeholder="Минимальная партия, условия оплаты, что входит в цену"></textarea></label>
      <div class="fieldset"><span class="fieldlabel">Коммерческое предложение в PDF — необязательно, до 10 МБ</span><label class="g-file"><span>Прикрепить PDF</span><input type="file" name="corp_kp" accept="application/pdf,.pdf" aria-label="Коммерческое предложение в PDF"><span class="g-file-name" data-g-file-name></span></label></div>
      <p class="small muted">${v.need_invoice ? 'Покупателю нужен счёт. ' : ''}${v.vat === 'with' ? 'Нужна цена с НДС. ' : v.vat === 'without' ? 'Покупатель работает без НДС. ' : ''}${v.need_upd ? 'Нужны закрывающие документы (УПД). ' : ''}Документы и НДС — твоя с покупателем ответственность: ГИММИ не участвует в расчётах.</p></fieldset>`;
    }
    /* ГИММИ 159 (AUDIT-023): подписчик offer:opened вместо обёртки openOffer. */
    gimmiCore.hooks.on(
      'offer:opened',
      ({ id }) => {
        const v = info(id),
          form = $('modal')?.querySelector('form'),
          price = form?.elements?.price;
        if (!v || !price || form.querySelector('[data-corp-offer-form-v145]')) return;
        const holder = document.createElement('div');
        holder.innerHTML = offerMarkup(v);
        // Цена: штатное поле сайта «Цена за штуку» — итог за всё количество сайт считает и сохраняет сам (price-unit-v122).
        const unit = form.elements.offer_unit;
        if (unit && unit.value !== 'piece' && [...unit.options].some(o => o.value === 'piece')) {
          unit.value = 'piece';
          unit.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const box = form.querySelector('[data-unit-form-v122]') || price.closest('.fieldset') || price.parentNode;
        box.after(holder.firstElementChild);
        const sync = () => {
          form.querySelector('[data-corp-logo-price-v145]').hidden = !form.elements.corp_ologo.checked;
        };
        form.addEventListener('input', sync);
        form.addEventListener('change', sync);
        form.dataset.corpRequestV145 = id;
      },
      { order: 150, module: 'corp-v145' }
    );
    const baseSend = sendOffer;
    sendOffer = async function (event, id) {
      const form = event?.target,
        v = info(id);
      if (v && form?.dataset?.corpRequestV145 === id && form.elements.corp_ovat) {
        const el = form.elements,
          kp = el.corp_kp.files?.[0] || null;
        try {
          if (!el.corp_ovat.value) throw Error('Укажи, с НДС цена или без');
          offerPending = {
            request: id,
            actor: user?.id,
            kp: kp ? { file: kp, kind: await checkFile(kp, ['pdf']) } : null,
            data: {
              vat: el.corp_ovat.value,
              make_days: el.corp_make.value === '' ? null : Number(el.corp_make.value),
              delivery_days: el.corp_delivery.value === '' ? null : Number(el.corp_delivery.value),
              sample: el.corp_sample.checked,
              logo: el.corp_ologo.checked,
              logo_price:
                el.corp_ologo.checked && el.corp_logo_price.value !== '' ? Number(el.corp_logo_price.value) : null,
              pack: el.corp_opack.checked,
              comment: el.corp_comment.value.trim()
            }
          };
        } catch (error) {
          event.preventDefault();
          toast(error.message);
          return;
        }
      }
      const sentAt = Date.now() - 5000;
      const result = await baseSend.apply(this, arguments);
      const p = offerPending;
      if (p && p.request === id && !p.running) {
        p.running = true;
        void saveOfferTerms(p, sentAt);
      }
      return result;
    };
    /* Отправка отклика тоже идёт через несколько обёрток — ждём появления отклика до 45 секунд, затем сохраняем условия. */
    async function saveOfferTerms(p, since) {
      try {
        for (const end = Date.now() + 45000; Date.now() < end && offerPending === p; ) {
          if (!user || user.id !== p.actor) return;
          const { data: row } = await db
            .from('offers')
            .select('id')
            .eq('request_id', p.request)
            .eq('seller_id', p.actor)
            .gte('created_at', new Date(since).toISOString())
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (row?.id) {
            const file = p.kp ? await upload(p.kp.file, p.kp.kind, p.request, p.actor) : null;
            const { error } = await db.rpc('gimi_corp_offer_save_v145', {
              p_offer: row.id,
              p_data: { ...p.data, file }
            });
            if (error) throw error;
            if (offerPending === p) offerPending = null;
            void loadCorp([p.request]).then(() => loadExtras(p.request));
            return;
          }
          await new Promise(r => setTimeout(r, 1500));
        }
      } catch (error) {
        toast(
          'Предложение отправлено, но условия для компании не сохранились: ' +
            (error.message || 'ошибка') +
            ' Напиши их покупателю в чате.'
        );
      } finally {
        if (offerPending === p) offerPending = null;
      }
    }

    /* ── 4. Сравнение для компании ──────────────────────────────────────── */
    let compareSort = 'total';
    async function openCompare(id) {
      if (!requireAuth()) return;
      const r = requests.find(x => x.id === id),
        v = info(id);
      if (!r || !v || r.buyer_id !== user.id) return;
      const stamp = accountStampV29();
      if (typeof enterViewV50 === 'function') enterViewV50('corp-compare:' + id, () => openCompare(id));
      modal({
        title: 'Сравнение для компании',
        body: '<section id="corpCompareV145" data-workspace-private aria-busy="true">Собираем предложения…</section>'
      });
      const host = $('corpCompareV145'),
        list = offers.filter(o => o.request_id === id);
      const [map, verified] = await Promise.all([
        loadExtras(id),
        list.length
          ? db.rpc('gimi_verified_sellers_v140', { p_ids: [...new Set(list.map(o => o.seller_id))] }).then(
              x => new Set((x.data || []).map(String)),
              () => new Set()
            )
          : new Set()
      ]);
      if (typeof loadOfferReputations === 'function') {
        try {
          await loadOfferReputations(list);
        } catch {
          /* рейтинг необязателен */
        }
      }
      if (!accountCurrentV29(stamp) || !host.isConnected) return;
      host.setAttribute('aria-busy', 'false');
      const rows = () =>
        C.compareRows(
          list.map(o => ({
            ...(map.get(o.id) || {}),
            id: o.id,
            price: o.price,
            seller: (typeof offerReputation === 'function' && offerReputation(o)?.name) || 'Продавец',
            rating: typeof offerRatingText === 'function' ? offerRatingText(o) : '',
            verified: verified.has(o.seller_id)
          })),
          v.quantity,
          compareSort
        );
      const draw = () => {
        const data = rows();
        host.innerHTML = !data.length
          ? '<p class="empty">Предложений пока нет. Как только продавцы ответят, здесь появится таблица.</p>'
          : `<p>${esc(r.title)} · ${v.quantity} шт. · бюджет ${esc(rub(r.budget))}</p>
        <div class="corp-seg-v145" role="group" aria-label="Сортировка"><button type="button" class="corp-filter-btn-v145" data-corp-sort-v145="total" aria-pressed="${compareSort === 'total'}">По итогу</button><button type="button" class="corp-filter-btn-v145" data-corp-sort-v145="days" aria-pressed="${compareSort === 'days'}">По сроку</button></div>
        <div class="corp-table-wrap-v145" role="region" tabindex="0" aria-label="Таблица сравнения"><table class="corp-table-v145"><thead><tr><th>Продавец</th><th>Цена за шт.</th><th>Итог</th><th>НДС</th><th>Срок</th><th>Логотип</th><th>Упаковка</th><th>Образец</th><th>Рейтинг</th><th>Проверенный</th></tr></thead><tbody>
        ${data.map(x => `<tr><th scope="row">${esc(x.seller)}</th><td>${esc(rub(x.unit))}</td><td><b>${esc(rub(x.total))}</b></td><td>${x.vat ? vatText(x.vat) : '—'}</td><td>${x.days == null ? '—' : x.days + ' дн.'}</td><td>${x.vat ? (x.logo ? 'да' + (x.logo_price != null ? ', +' + esc(rub(x.logo_price)) : '') : 'нет') : '—'}</td><td>${x.vat ? (x.pack ? 'да' : 'нет') : '—'}</td><td>${x.vat ? (x.sample ? 'да' : 'нет') : '—'}</td><td>${esc(x.rating || '—')}</td><td>${x.verified ? '✓ да' : 'нет'}</td></tr>`).join('')}</tbody></table></div>
        <p class="small muted">Цены и сроки указали продавцы. Прочерк — продавец не заполнил условия для компании: уточни их в чате.</p>
        <button type="button" class="btn block" data-corp-csv-v145>⬇️ Скачать сравнение (CSV для Excel)</button><button type="button" class="btn ghost block" data-id="${esc(id)}" onclick="showRequest(this.dataset.id)">К предложениям</button>`;
      };
      host.onclick = event => {
        const sort = event.target.closest?.('[data-corp-sort-v145]')?.dataset.corpSortV145;
        if (sort) {
          compareSort = sort;
          draw();
          return;
        }
        if (event.target.closest?.('[data-corp-csv-v145]')) {
          const url = URL.createObjectURL(
              new Blob([C.csv(r.title, v.quantity, rows())], { type: 'text/csv;charset=utf-8' })
            ),
            link = document.createElement('a');
          link.href = url;
          link.download = 'gimmi-sravnenie-' + new Date().toISOString().slice(0, 10) + '.csv';
          document.body.append(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 60000);
        }
      };
      draw();
    }
    window.openCorpCompareV145 = openCompare;

    /* ── 3б. Продавец: «Работаю с юрлицами» и вкладка «Корпоративные заказы» ── */
    async function openSellerB2b() {
      if (!requireAuth()) return;
      const stamp = accountStampV29();
      modal({
        title: '🏢 Работа с юрлицами',
        body: '<section id="corpSellerV145" data-workspace-private aria-busy="true">Загрузка…</section>'
      });
      const host = $('corpSellerV145');
      try {
        const { data, error } = await db.rpc('gimi_corp_profile_v145', { p_action: 'get', p_data: {} });
        if (error) throw error;
        if (!accountCurrentV29(stamp) || !host.isConnected) return;
        const s = data.seller || {};
        host.setAttribute('aria-busy', 'false');
        host.innerHTML = `<form data-corp-seller-form-v145><p>Отметь, если продаёшь компаниям: выставляешь счёт и даёшь закрывающие документы. Новые корпоративные заказы в твоих категориях и городе будут приходить отдельным уведомлением.</p>
        <label class="corp-toggle-v145"><input type="checkbox" name="enabled" ${s.enabled ? 'checked' : ''}><span><b>Работаю с юрлицами</b><small>Категории и город берутся из твоих подписок на желания</small></span></label>
        <label class="fieldset"><span class="fieldlabel">НДС</span><select class="field" name="vat"><option value="both" ${s.vat === 'both' ? 'selected' : ''}>Могу и с НДС, и без</option><option value="with" ${s.vat === 'with' ? 'selected' : ''}>Работаю с НДС</option><option value="without" ${s.vat === 'without' ? 'selected' : ''}>Работаю без НДС</option></select></label>
        <p role="alert" class="small"></p><button type="submit" class="btn block">Сохранить</button></form>
        <button type="button" class="btn ghost block" data-corp-orders-v145>Открыть корпоративные заказы</button><button type="button" class="btn ghost block" onclick="openSubscriptionEditor()">Добавить подписку: категория и город</button>`;
      } catch (error) {
        if (host.isConnected) host.innerHTML = `<p role="alert">${esc(error.message || 'Не удалось загрузить')}</p>`;
      }
    }
    async function openOrders() {
      if (!requireAuth()) return;
      const stamp = accountStampV29();
      if (typeof enterViewV50 === 'function') enterViewV50('corp-orders', () => openOrders());
      modal({
        title: '🏢 Корпоративные заказы',
        body: '<section id="corpOrdersV145" data-workspace-private aria-busy="true">Загрузка…</section>'
      });
      const host = $('corpOrdersV145');
      try {
        const [{ data, error }, prof] = await Promise.all([
          db.rpc('gimi_corp_feed_v145'),
          db.rpc('gimi_corp_profile_v145', { p_action: 'get', p_data: {} })
        ]);
        if (error) throw error;
        if (!accountCurrentV29(stamp) || !host.isConnected) return;
        const list = Array.isArray(data) ? data : [],
          mine = list.filter(x => x.offer),
          open = list.filter(x => !x.offer && x.status === 'open').sort((a, b) => Number(b.match) - Number(a.match));
        const status = x =>
          x.offer.chosen
            ? '✓ Тебя выбрали'
            : x.offer.lost
              ? 'Выбран другой продавец'
              : x.status === 'open'
                ? 'Ждёт решения покупателя'
                : 'Заказ закрыт';
        const card = x =>
          `<article class="card corp-order-v145"><span class="corp-badge-v145">🏢 ${Number(x.quantity).toLocaleString('ru-RU')} шт. · к ${esc(dateRu(x.need_by))}</span>${x.match && !x.offer ? '<span class="chip green">Твоя категория и город</span>' : ''}<h3>${esc(x.title)}</h3><p class="small muted">${esc(x.category)} · ${esc(x.city)}</p><p>${esc(rub(Math.round((Number(x.budget) / x.quantity) * 100) / 100))} за шт. · итого ${esc(rub(x.budget))}</p><div class="corp-docs-v145">${chips(x)}</div>${x.offer ? `<p><b>Мой отклик: ${esc(rub(x.offer.price))}</b> · ${status(x)}</p>` : ''}<button type="button" class="btn ${x.offer ? 'ghost' : ''} block" data-id="${esc(x.id)}" onclick="showRequest(this.dataset.id)">${x.offer ? 'Открыть заказ' : 'Посмотреть и откликнуться'}</button></article>`;
        host.setAttribute('aria-busy', 'false');
        host.innerHTML = `${prof.data?.seller?.enabled ? '' : '<p class="notice small">Чтобы получать уведомления о новых корпоративных заказах, отметь «Работаю с юрлицами».</p><button type="button" class="btn ghost block" data-corp-seller-v145>Работаю с юрлицами</button>'}
        <h3>Открытые заказы</h3>${open.map(card).join('') || '<p class="empty">Сейчас открытых корпоративных заказов нет. Мы пришлём уведомление, когда появятся.</p>'}
        <h3>Мои отклики</h3>${mine.map(card).join('') || '<p class="empty">Откликов на корпоративные заказы пока нет</p>'}`;
      } catch (error) {
        if (host.isConnected) host.innerHTML = `<p role="alert">${esc(error.message || 'Не удалось загрузить')}</p>`;
      }
    }
    window.openCorpOrdersV145 = openOrders;

    /* ── 5. Настройки владельца ─────────────────────────────────────────── */
    async function openAdmin() {
      if (!requireAuth() || !isOwner) return toast('Доступ только владельцу');
      const s = (await loadSettings(true)) || {};
      modal({
        title: '🏢 Корпоративные заказы: настройки',
        body: `<form data-corp-admin-form-v145 data-workspace-private>
      <fieldset class="fieldset corp-set-v145"><legend class="fieldlabel">Подсветка иконки «Заказ для компании»</legend><label class="fieldset"><span class="fieldlabel">Выделять до даты включительно (время Екатеринбурга)</span><input class="field" type="date" name="banner_until" value="${esc(s.banner_until || '')}" required></label></fieldset>
      <fieldset class="fieldset corp-set-v145"><legend class="fieldlabel">Автозаполнение компании по ИНН (DaData)</legend>${check('inn_lookup', 'Ключ DaData добавлен в секреты функции — включить автозаполнение')}</fieldset>
      <fieldset class="fieldset corp-set-v145"><legend class="fieldlabel">Крупные заказы</legend>${check('min_enabled', 'На заказы от этой суммы откликаются только проверенные продавцы и продавцы с тарифом')}<label class="fieldset"><span class="fieldlabel">Минимальная сумма заказа, ₽</span><input class="field" type="number" name="min_amount" min="1" max="1000000000" step="1" value="${Number(s.min_sum?.amount || 300000)}" required></label><p class="small muted">Выключено — откликаться могут все продавцы.</p></fieldset>
      <p role="alert" class="small"></p><button type="submit" class="btn block">Сохранить</button></form>`
      });
      const form = $('modal').querySelector('form');
      form.elements.inn_lookup.checked = s.inn_lookup === true;
      form.elements.min_enabled.checked = s.min_sum?.enabled === true;
    }
    window.openCorpAdminV145 = openAdmin;

    /* Keep the business entry available year-round. The seasonal date only controls its accent. */
    function highlightBusiness() {
      document
        .querySelector('.home-paths-v32 [data-corp-open-v145]')
        ?.classList.toggle('corp-highlight', C.bannerActive(settings?.banner_until));
    }
    function decorate() {
      filterBar();
      const modalBox = $('modal');
      const hub = document.getElementById('growthPanel');
      if (
        hub &&
        hub.querySelector('[onclick="openBusinessPlans()"]') &&
        !hub.querySelector('[data-corp-orders-v145]')
      ) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn ghost block';
        b.dataset.corpOrdersV145 = '';
        b.textContent = '🏢 Корпоративные заказы';
        hub.prepend(b);
      }
      const owner = document.getElementById('ownerContent');
      if (
        owner &&
        typeof isOwner !== 'undefined' &&
        isOwner &&
        owner.querySelector('.owner-grid') &&
        !owner.querySelector('[data-corp-admin-v145]')
      ) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn ghost block';
        b.style.margin = '12px 0';
        b.dataset.corpAdminV145 = '';
        b.textContent = '🏢 Корпоративные заказы: настройки';
        owner.querySelector('.owner-grid').after(b);
      }
      const shortcuts = document.querySelector('#profile .profile-shortcuts');
      if (shortcuts && !shortcuts.querySelector('[data-corp-open-v145]')) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = shortcuts.querySelector('button')?.className || 'btn ghost';
        b.dataset.corpOpenV145 = '';
        b.textContent = '🏢 Заказ для компании';
        shortcuts.append(b);
      }
      const compareHost =
        document.getElementById('offerComparisonDetails') || modalBox?.querySelector('.offer-comparison');
      if (
        compareHost &&
        typeof comparisonRequestId !== 'undefined' &&
        info(comparisonRequestId) &&
        !modalBox.querySelector('[data-corp-compare-v145]')
      ) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn ghost block';
        b.dataset.corpCompareV145 = comparisonRequestId;
        b.textContent = '📊 Таблица для компании: цена за шт., НДС, сроки';
        compareHost.before(b);
      }
      highlightBusiness();
    }
    const baseSettingsMenu = typeof openProfileSettingsV36 === 'function' ? openProfileSettingsV36 : null;
    if (baseSettingsMenu)
      openProfileSettingsV36 = function () {
        const result = baseSettingsMenu.apply(this, arguments),
          section = $('modal')?.querySelector('[data-workspace-private]');
        if (user && section && !section.querySelector('[data-corp-seller-v145]')) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn ghost block';
          b.dataset.corpSellerV145 = '';
          b.textContent = '🏢 Работа с юрлицами';
          (section.querySelector('.security-v144') || section.firstElementChild)?.after(b);
        }
        return result;
      };

    document.addEventListener('click', event => {
      const t = event.target;
      const dl = t.closest?.('[data-corp-download-v145]');
      if (dl) {
        event.preventDefault();
        void download(dl.dataset.corpDownloadV145, dl.dataset.name);
        return;
      }
      const cmp = t.closest?.('[data-corp-compare-v145]');
      if (cmp) {
        void openCompare(cmp.dataset.corpCompareV145);
        return;
      }
      const f = t.closest?.('[data-corp-filter-v145]');
      if (f) {
        filter = f.dataset.corpFilterV145;
        for (const b of document.querySelectorAll('[data-corp-filter-v145]'))
          b.setAttribute('aria-pressed', String(b.dataset.corpFilterV145 === filter));
        if (typeof renderCatalog === 'function') renderCatalog();
        return;
      }
      if (t.closest?.('[data-corp-open-v145]')) {
        openCorpWish();
        return;
      }
      if (t.closest?.('[data-corp-orders-v145]')) {
        void openOrders();
        return;
      }
      if (t.closest?.('[data-corp-seller-v145]')) {
        void openSellerB2b();
        return;
      }
      if (t.closest?.('[data-corp-admin-v145]')) {
        void openAdmin();
        return;
      }
    });
    document.addEventListener('submit', async event => {
      const form = event.target;
      if (form.matches?.('[data-corp-seller-form-v145]')) {
        event.preventDefault();
        const button = form.querySelector('[type=submit]'),
          alert = form.querySelector('[role=alert]');
        if (button.disabled) return;
        button.disabled = true;
        try {
          const { error } = await db.rpc('gimi_corp_profile_v145', {
            p_action: 'seller_save',
            p_data: { enabled: form.elements.enabled.checked, vat: form.elements.vat.value }
          });
          if (error) throw error;
          toast('Сохранено');
          alert.textContent = '';
        } catch (error) {
          alert.textContent = error.message || 'Не удалось сохранить';
        } finally {
          if (button.isConnected) button.disabled = false;
        }
      } else if (form.matches?.('[data-corp-admin-form-v145]')) {
        event.preventDefault();
        const button = form.querySelector('[type=submit]'),
          alert = form.querySelector('[role=alert]'),
          el = form.elements;
        if (button.disabled) return;
        button.disabled = true;
        try {
          const { data, error } = await db.rpc('gimi_corp_settings_set_v145', {
            p_data: {
              banner_until: el.banner_until.value,
              inn_lookup: el.inn_lookup.checked,
              min_sum: { enabled: el.min_enabled.checked, amount: Number(el.min_amount.value) }
            }
          });
          if (error) throw error;
          settings = data;
          settingsAt = Date.now();
          toast('Настройки сохранены');
          alert.textContent = '';
          highlightBusiness();
        } catch (error) {
          alert.textContent = error.message || 'Не удалось сохранить';
        } finally {
          if (button.isConnected) button.disabled = false;
        }
      }
    });

    /* ГИММИ 159 (AUDIT-023): подписчик refresh:done вместо обёртки refreshAll. */
    gimmiCore.hooks.on(
      'refresh:done',
      () => {
        ensure(true);
        void chase();
      },
      { order: 160, module: 'corp-v145' }
    );
    gimmiCore.dom.on(schedulePaint); // аудит, п. 090
    // Ссылка из меню, баннера и рекламы: ?business=1 сразу открывает форму с включённым переключателем.
    function landing() {
      const url = new URL(location.href);
      if (url.searchParams.get('business') !== '1') return;
      url.searchParams.delete('business');
      history.replaceState(null, '', url);
      const wait = setInterval(() => {
        if (typeof configured !== 'undefined' && (!configured || ready())) {
          clearInterval(wait);
          setTimeout(openCorpWish, 400);
        }
      }, 200);
      setTimeout(() => clearInterval(wait), 15000);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', landing);
    else landing();
  })();
