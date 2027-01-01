/* Гимми 122 — понятная единица цены: за штуку, за комплект, за час, за всю работу.
   Где хранится. Предложение — строками в блоке «Условия предложения:» описания (как остальные условия):
     «Единица цены: …», «Цена за единицу, ₽: …», «Количество единиц: …», «Согласовано часов: …», «Состав комплекта: …»,
     «Дополнительные услуги: …», «Стоимость дополнительных услуг, ₽: …».
   Желание — пометкой «Бюджет указан за …» в первом блоке описания (рядом с прежними «за месяц» и «за сутки»).
   Сумма предложения (offers.price) и бюджет желания (requests.budget), как и раньше, указаны ЗА ВСЁ количество:
   цена за единицу × количество считается один раз — при заполнении формы, сервер сверяет равенство в копейках.
   Желание на несколько штук (аудит 116, п. 656): в форме выбор «за 1 шт.» или «за все N» и итог словами; в базу идёт сумма за всё,
   пометки «Бюджет указан за штуку» у таких желаний нет. У прежних с пометкой автору показан вопрос — сами сумму не меняем.
   При показе сумма ни на что не умножается: рядом с ней выводится единица и расчёт из сохранённых строк.
   Старые записи без этих строк не дополняются догадками: «Единица цены требует уточнения».
   Чистые функции расчёта (CORE) работают без браузера: require('./price-unit-v122.js'). */
(() => {
  'use strict';

  /* ══════════════════ Расчёты без браузера ══════════════════ */
  const UNITS = { piece: 'за штуку', kit: 'за комплект', hour: 'за час', job: 'за всю работу' };
  const CODES = Object.fromEntries(Object.entries(UNITS).map(([code, label]) => [label, code]));
  const L = {
    unit: 'Единица цены',
    rate: 'Цена за единицу, ₽',
    count: 'Количество единиц',
    hours: 'Согласовано часов',
    duration: 'Оценка мастера, часов',
    kit: 'Состав комплекта',
    extras: 'Дополнительные услуги',
    extrasCost: 'Стоимость дополнительных услуг, ₽'
  };
  const UNKNOWN = 'Единица цены требует уточнения';
  const NBSP = ' ';
  const MAX = 100000000000; // 1 000 000 000 ₽ в копейках
  const WISH_NOTES = {
    'Бюджет указан за штуку': 'piece',
    'Бюджет указан за комплект': 'kit',
    'Бюджет указан за час': 'hour',
    'Бюджет указан за всю работу': 'job'
  };
  const OLD_NOTES = {
    'Бюджет указан за месяц': 'за месяц',
    'Бюджет указан за сутки': 'за сутки',
    'Зарплата указана за месяц': 'в месяц'
  };

  /* «1500», «1500.5», «1500.50» → копейки; иначе null. Число из базы (65000, '65000.00') тоже подходит. */
  function kop(value) {
    const text = String(value ?? '').trim();
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(text)) return null;
    const [whole, cents = ''] = text.split('.');
    return Number(whole) * 100 + Number((cents + '00').slice(0, 2));
  }
  const moneyText = minor =>
    String(Math.trunc(minor / 100)) + (minor % 100 ? '.' + String(minor % 100).padStart(2, '0') : '');
  function minorText(minor) {
    if (minor === null || minor === undefined || !Number.isFinite(Number(minor))) return '';
    const value = Math.round(Number(minor)),
      whole = Math.trunc(value / 100),
      cents = Math.abs(value % 100);
    return (
      String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP) +
      (cents ? ',' + String(cents).padStart(2, '0') : '') +
      NBSP +
      '₽'
    );
  }
  const hoursText = hours => String(hours).replace('.', ',') + NBSP + 'ч';
  const plural = gimmiCore.pluralWord; // аудит, п. 099: общий помощник ядра
  const normal = text => String(text ?? '').replace(/\r\n/g, '\n');
  /* Ориентировочная длительность — информационное условие, не влияет на цену или согласованные часы. */
  const durationOf = raw => /^\d{1,5}(\.[05]0*)?$/.test(raw) && Number(raw) >= 0.5 && Number(raw) <= 10000 ? Number(raw) : null;
  function block(description) {
    const text = normal(description);
    return text.startsWith('Условия предложения:\n') ? text.split('\n\n')[0].split('\n') : [];
  }
  function line(lines, label) {
    const found = lines.find(x => x.startsWith(label + ':'));
    return found === undefined ? null : found.slice(label.length + 1).trim();
  }

  /* Единица и состав цены. Повторяет серверную gimi_v122_private.unit(): те же правила и те же сообщения. */
  function parse(price, description, quantity = null) {
    const lines = block(description),
      get = label => line(lines, label);
    const unit = get(L.unit),
      rate = get(L.rate),
      count = get(L.count),
      hours = get(L.hours),
      kit = get(L.kit),
      extras = get(L.extras),
      extrasCost = get(L.extrasCost);
    const priceKop = kop(typeof price === 'number' ? price.toFixed(2) : price) ?? 0;
    let error = null,
      rateKop = null,
      extrasKop,
      baseKop = null,
      n = null,
      h = null;
    for (const label of Object.values(L).filter(x=>x!==L.duration))
      if (lines.filter(x => x.startsWith(label + ':')).length > 1) error = `Условие «${label}» указано дважды`;
    if (extras !== null) extrasKop = null; // услуги названы, стоимость пока неизвестна
    if (!error && extrasCost !== null) {
      extrasKop = kop(extrasCost);
      if (extras === null) error = 'Опиши дополнительные услуги, для которых указана стоимость';
      else if (extrasKop === null || extrasKop > MAX)
        error = 'Стоимость дополнительных услуг — от 0 до 1 000 000 000 ₽, копейки — не больше двух знаков';
    }
    if (!error && extras !== null && (extras.length < 3 || extras.length > 200))
      error = 'Дополнительные услуги — от 3 до 200 символов';
    const wide = Number.isInteger(quantity) && quantity > 1 ? quantity : null;
    if (unit === null) {
      if (!error && [rate, count, hours, kit].some(x => x !== null))
        error = 'Укажи единицу цены: за штуку, за комплект, за час или за всю работу';
      return {
        declared: false,
        unit: null,
        label: null,
        priceKop,
        baseKop: priceKop,
        rateKop: null,
        count: null,
        hours: null,
        kit: null,
        extras,
        extrasKop,
        estimated: false,
        open: false,
        lot: wide,
        error
      };
    }
    const code = CODES[unit] || null;
    const durationLine = get(L.duration);
    const duration = (code === 'hour' || code === 'job') && lines.filter(x => x.startsWith(L.duration + ':')).length === 1 ? durationOf(durationLine ?? '') : null;
    if (!error && !code) error = 'Единица цены — за штуку, за комплект, за час или за всю работу';
    if (!error && code !== 'job') {
      rateKop = kop(rate);
      if (rate === null || rate === '') error = 'Укажи цену за единицу';
      else if (rateKop === null) error = 'Цена за единицу — число, копейки — не больше двух знаков';
      else if (rateKop < 1) error = 'Цена за единицу должна быть больше нуля';
      else if (rateKop > MAX) error = 'Цена за единицу — не больше 1 000 000 000 ₽';
    }
    if (!error && (code === 'piece' || code === 'kit')) {
      if (hours !== null) error = 'Часы указываются только для цены за час';
      else if (count === null || !/^\d{1,5}$/.test(count) || Number(count) < 1 || Number(count) > 10000)
        error = 'Количество единиц — целое число от 1 до 10 000';
      else {
        n = Number(count);
        if (code === 'piece' && kit !== null) error = 'Состав комплекта указывается только для цены за комплект';
        else if (code === 'piece' && quantity !== null && n !== quantity)
          error = 'Количество штук должно совпадать с количеством в желании: ' + quantity;
        else if (code === 'kit' && (kit === null || kit.length < 3 || kit.length > 300))
          error = 'Опиши состав комплекта — от 3 до 300 символов';
        else {
          baseKop = rateKop * n;
          if (baseKop !== priceKop)
            error = `Стоимость не сходится: ${moneyText(rateKop)} ₽ × ${n} = ${moneyText(baseKop)} ₽, а указано ${moneyText(priceKop)} ₽`;
        }
      }
    } else if (!error && code === 'hour') {
      if (count !== null || kit !== null) error = 'Для цены за час укажи только ставку и, если они согласованы, часы';
      else if (hours === null) {
        if (rateKop !== priceKop) error = 'Пока часы не согласованы, сумма предложения равна ставке за час';
      } else if (!/^\d{1,5}(\.[05])?$/.test(hours) || Number(hours) < 0.5 || Number(hours) > 10000)
        error = 'Часы — от 0,5 до 10 000 с шагом 0,5';
      else {
        h = Number(hours);
        const halves = Math.round(h * 2);
        if ((rateKop * halves) % 2) error = 'Ставка × часы должна давать сумму в целых копейках';
        else {
          baseKop = (rateKop * halves) / 2;
          if (baseKop !== priceKop)
            error = `Стоимость не сходится: ${moneyText(rateKop)} ₽ × ${hours} ч = ${moneyText(baseKop)} ₽, а указано ${moneyText(priceKop)} ₽`;
        }
      }
    } else if (!error && code === 'job') {
      if ([rate, count, hours, kit].some(x => x !== null))
        error = 'Для цены за всю работу указывается только общая сумма';
      else baseKop = priceKop;
    }
    const open = code === 'hour' && h === null;
    return {
      declared: true,
      unit: code,
      label: unit,
      priceKop,
      baseKop: open ? null : (baseKop ?? priceKop),
      rateKop,
      count: n,
      hours: h,
      duration,
      kit,
      extras,
      extrasKop,
      estimated: code === 'hour' && h !== null,
      open,
      lot: null,
      error
    };
  }

  /* Из заполненной формы — сумма за всё и строки условий. Здесь (и только здесь) цена за единицу умножается на количество. */
  function compose({ unit, unitPrice, count, hours, duration, kit, quantity = 1, extras = '', extrasCost = '' } = {}) {
    const fail = (field, error) => ({ error, field });
    if (!UNITS[unit]) return fail('unit', 'Выбери, за что указана цена');
    const rateKop = kop(unitPrice);
    if (String(unitPrice ?? '').trim() === '') return fail('price', 'Укажи цену');
    if (rateKop === null) return fail('price', 'Цена — число, копейки — не больше двух знаков');
    if (rateKop < 1) return fail('price', 'Цена должна быть больше нуля');
    if (rateKop > MAX) return fail('price', 'Цена — не больше 1 000 000 000 ₽');
    const lines = [[L.unit, UNITS[unit]]];
    let priceKop = rateKop,
      n = null,
      h = null;
    if (unit === 'piece' || unit === 'kit') {
      n = unit === 'piece' ? Number(quantity) : Number(String(count ?? '').trim());
      if (
        !Number.isInteger(n) ||
        n < 1 ||
        n > 10000 ||
        (unit === 'kit' && !/^\d{1,5}$/.test(String(count ?? '').trim()))
      )
        return fail(
          'count',
          unit === 'kit'
            ? 'Количество комплектов — целое число от 1 до 10 000'
            : 'Количество — целое число от 1 до 10 000'
        );
      priceKop = rateKop * n;
      lines.push([L.rate, moneyText(rateKop)], [L.count, String(n)]);
      if (unit === 'kit') {
        const text = String(kit ?? '').trim();
        if (text.length < 3 || text.length > 300 || /[\r\n]/.test(text))
          return fail('kit', 'Опиши состав комплекта — одна строка от 3 до 300 символов');
        lines.push([L.kit, text]);
      }
    } else if (unit === 'hour') {
      lines.push([L.rate, moneyText(rateKop)]);
      const raw = String(hours ?? '')
        .trim()
        .replace(',', '.');
      if (raw !== '') {
        if (!/^\d{1,5}(\.[05]0*)?$/.test(raw) || Number(raw) < 0.5 || Number(raw) > 10000)
          return fail('hours', 'Часы — от 0,5 до 10 000 с шагом 0,5');
        h = Number(raw);
        const halves = Math.round(h * 2);
        if ((rateKop * halves) % 2) return fail('hours', 'Ставка × часы должна давать сумму в целых копейках');
        priceKop = (rateKop * halves) / 2;
        lines.push([L.hours, String(h)]);
      }
    }
    const rawDuration = String(duration ?? '').trim().replace(',', '.');
    let estimate = null;
    if ((unit === 'hour' || unit === 'job') && rawDuration) {
      estimate = durationOf(rawDuration);
      if (estimate === null) return fail('duration', 'Оценка длительности — от 0,5 до 10 000 часов с шагом 0,5');
      lines.push([L.duration, String(estimate)]);
    }
    if (priceKop > MAX) return fail('price', 'Итоговая сумма — не больше 1 000 000 000 ₽');
    const more = String(extras ?? '').trim(),
      cost = String(extrasCost ?? '').trim();
    let extrasKop;
    if (more) {
      if (more.length < 3 || more.length > 200 || /[\r\n]/.test(more))
        return fail('extras', 'Дополнительные услуги — одна строка от 3 до 200 символов');
      lines.push([L.extras, more]);
      extrasKop = null;
      if (cost !== '') {
        extrasKop = kop(cost);
        if (extrasKop === null || extrasKop > MAX)
          return fail(
            'extrasCost',
            'Стоимость дополнительных услуг — от 0 до 1 000 000 000 ₽, копейки — не больше двух знаков'
          );
        lines.push([L.extrasCost, moneyText(extrasKop)]);
      }
    } else if (cost !== '') return fail('extras', 'Опиши дополнительные услуги, для которых указана стоимость');
    return {
      unit,
      rateKop,
      priceKop,
      count: n,
      hours: h,
      duration: estimate,
      lines,
      open: unit === 'hour' && h === null,
      extrasKop,
      price: moneyText(priceKop)
    };
  }

  /* Вписать строки в блок условий описания (свободный текст не меняется). value === null убирает строку. */
  function setLines(description, pairs) {
    const text = normal(description),
      has = text.startsWith('Условия предложения:\n');
    const head = has ? text.split('\n\n')[0] : '',
      body = has ? text.slice(head.length).replace(/^\n+|\n+$/g, '') : text;
    const out = [],
      seen = new Set();
    for (const x of has ? head.split('\n').slice(1) : []) {
      const pair = pairs.find(([label]) => x.startsWith(label + ':'));
      if (!pair) {
        out.push(x);
        continue;
      }
      if (!seen.has(pair[0]) && typeof pair[1] === 'string') out.push(pair[0] + ': ' + pair[1]);
      seen.add(pair[0]);
    }
    for (const [label, value] of pairs)
      if (!seen.has(label) && typeof value === 'string') {
        out.push(label + ': ' + value);
        seen.add(label);
      }
    return out.length ? 'Условия предложения:\n' + out.join('\n') + (body ? '\n\n' + body : '') : body;
  }

  /* Доставка по строкам условий — те же правила, что у offerShippingCost(). */
  function shipping(description) {
    const lines = block(description),
      delivery = line(lines, 'Получение товара'),
      pay = line(lines, 'Оплата доставки'),
      cost = line(lines, 'Стоимость доставки, ₽');
    if (!delivery) return { state: 'unset', kop: null, delivery: null };
    if (delivery === 'Самовывоз') return { state: 'pickup', kop: 0, delivery };
    if (!delivery.toLowerCase().includes('доставка')) return { state: 'unset', kop: null, delivery };
    if (pay === 'Бесплатно') return { state: 'free', kop: 0, delivery };
    if (pay === 'Фиксированная стоимость' && cost !== null && /^\d{1,10}$/.test(cost))
      return { state: 'fixed', kop: Number(cost) * 100, delivery };
    return { state: 'unknown', kop: null, delivery };
  }

  /* Итог: базовая стоимость, отдельно известные доставка и услуги, отдельно — что не уточнено. Сумма не умножается на количество. */
  function totals(info, ship, { goods = true } = {}) {
    const unknown = [];
    const baseKop = info.open ? null : info.baseKop;
    if (info.open) unknown.push('количество часов');
    let shippingKop = 0;
    if (goods) {
      if (ship.kop === null) {
        shippingKop = null;
        unknown.push('стоимость доставки');
      } else shippingKop = ship.kop;
    }
    let extrasKop = 0;
    if (info.extras !== null && info.extras !== undefined) {
      if (info.extrasKop === null || info.extrasKop === undefined) {
        extrasKop = null;
        unknown.push('стоимость дополнительных услуг');
      } else extrasKop = info.extrasKop;
    }
    const knownKop = (baseKop ?? 0) + (shippingKop ?? 0) + (extrasKop ?? 0);
    return { baseKop, shippingKop, extrasKop, unknown, knownKop, totalKop: unknown.length ? null : knownKop };
  }

  /* Короткая подпись возле суммы. */
  function unitText(info) {
    if (info.declared && !info.error) return info.label;
    if (!info.declared && info.lot) return `за ${info.lot}${NBSP}шт.`;
    return UNKNOWN;
  }
  /* Расчёт базовой стоимости словами: «1 500 ₽ за штуку × 3 шт. = 4 500 ₽». */
  function calcText(info) {
    if (!info.declared || info.error) return info.lot ? `за всё количество: ${info.lot}${NBSP}шт.` : UNKNOWN;
    const duration = info.duration == null ? '' : ' · оценка мастера: ' + hoursText(info.duration) + ' (не согласовано)';
    if (info.unit === 'job') return 'за всю работу' + duration;
    if (info.unit === 'hour')
      return (info.open
        ? `${minorText(info.rateKop)} за час · количество часов не согласовано`
        : `${minorText(info.rateKop)} за час × ${hoursText(info.hours)} = ${minorText(info.baseKop)} · предполагаемая сумма`) + duration;
    const what = info.unit === 'piece' ? 'шт.' : plural(info.count, 'комплект', 'комплекта', 'комплектов');
    return info.count === 1
      ? `${minorText(info.rateKop)} ${info.label}`
      : `${minorText(info.rateKop)} ${info.label} × ${info.count}${NBSP}${what} = ${minorText(info.baseKop)}`;
  }
  /* Количество словами. */
  function countText(info, quantity = 1) {
    if (info.declared && !info.error) {
      if (info.unit === 'piece') return `${info.count}${NBSP}шт.`;
      if (info.unit === 'kit')
        return `${info.count}${NBSP}${plural(info.count, 'комплект', 'комплекта', 'комплектов')}`;
      if (info.unit === 'hour') return info.open ? 'часы не согласованы' : hoursText(info.hours);
      return 'вся работа';
    }
    return quantity > 1 ? `${quantity}${NBSP}шт.` : 'не уточнено';
  }

  /* Единица бюджета желания. own — пометка этой версии; old — прежние пометки («за месяц», «за сутки»). */
  function wishUnit(description, quantity = 1) {
    const lines = normal(description).split('\n\n')[0].split('\n');
    const own = lines.find(x => WISH_NOTES[x]),
      old = lines.find(x => OLD_NOTES[x]);
    const n = Number.isInteger(quantity) && quantity >= 1 ? quantity : 1;
    if (own) {
      const code = WISH_NOTES[own];
      const label =
        code === 'piece'
          ? n > 1
            ? `за ${n}${NBSP}шт.`
            : UNITS.piece
          : code === 'kit'
            ? n > 1
              ? `за ${n}${NBSP}${plural(n, 'комплект', 'комплекта', 'комплектов')}`
              : UNITS.kit
            : UNITS[code];
      return { code, declared: true, own: true, label, note: n > 1 ? (code === 'kit' ? 'Бюджет указан ' + label : '') : own };
    }
    if (old) return { code: 'period', declared: true, own: false, label: OLD_NOTES[old], note: old };
    if (n > 1) return { code: 'lot', declared: true, own: false, label: `за ${n}${NBSP}шт.`, note: null };
    return { code: null, declared: false, own: false, label: UNKNOWN, note: null };
  }
  /* Убрать пометку единицы из описания желания (null) или поставить нужную. Свободный текст не меняется. */
  function setWishNote(description, code) {
    const blocks = normal(description).split('\n\n');
    const first = blocks[0].split('\n').filter(x => !WISH_NOTES[x]);
    const hadNote = first.length !== blocks[0].split('\n').length;
    const structured = hadNote || first.some(x => OLD_NOTES[x] || /^[^:\n]{2,40}: \S/.test(x));
    const note = code && UNITS[code] ? 'Бюджет указан ' + UNITS[code] : null;
    let rest = blocks.slice(1),
      head = first.filter(x => x !== '' || first.length > 1);
    if (!structured) {
      rest = [blocks[0], ...rest].filter((x, i) => i > 0 || x !== '');
      head = [];
    }
    if (note) head = [...head, note];
    return [head.join('\n'), ...rest].filter((x, i) => i > 0 || x !== '').join('\n\n');
  }

  /* «Было → стало» по двум наборам условий. Возвращает только изменившиеся строки. */
  function diff(before, after, { goods = true, quantity = 1 } = {}) {
    const a = parse(before.price, before.description),
      b = parse(after.price, after.description);
    const sa = shipping(before.description),
      sb = shipping(after.description);
    const ta = totals(a, sa, { goods }),
      tb = totals(b, sb, { goods });
    const ship = s =>
      s.state === 'pickup'
        ? 'самовывоз'
        : s.state === 'free'
          ? 'бесплатно'
          : s.state === 'fixed'
            ? minorText(s.kop)
            : 'нужно согласовать';
    const extra = i =>
      i.extras === null || i.extras === undefined
        ? 'нет'
        : i.extras +
          ' · ' +
          (i.extrasKop === null || i.extrasKop === undefined ? 'стоимость уточняется' : minorText(i.extrasKop));
    const total = t => (t.totalKop === null ? 'не определён: ' + t.unknown.join(', ') : minorText(t.totalKop));
    const term = (text, label) => line(block(text), label) || 'не указано';
    const rows = [
      ['Единица цены', unitText(a), unitText(b)],
      ['Количество', countText(a, before.quantity ?? quantity), countText(b, after.quantity ?? quantity)],
      ['Расчёт цены', calcText(a), calcText(b)],
      [
        'Цена',
        a.open ? 'ставка ' + minorText(a.rateKop) + ' за час' : minorText(a.baseKop),
        b.open ? 'ставка ' + minorText(b.rateKop) + ' за час' : minorText(b.baseKop)
      ],
      ['Состав комплекта', a.kit || 'нет', b.kit || 'нет'],
      ...(goods ? [['Доставка', ship(sa), ship(sb)]] : []),
      ['Дополнительные услуги', extra(a), extra(b)],
      ['Итого', total(ta), total(tb)],
      ['Получение', term(before.description, 'Получение товара'), term(after.description, 'Получение товара')],
      ['Срок передачи', term(before.description, 'Срок передачи'), term(after.description, 'Срок передачи')],
      [
        'Наличие',
        before.availability ?? term(before.description, 'Наличие'),
        after.availability ?? term(after.description, 'Наличие')
      ],
      ['Цена действует до', before.validUntil || 'без срока', after.validUntil || 'без срока']
    ];
    return rows.filter(([, was, now]) => was !== now).map(([label, was, now]) => ({ label, was, now }));
  }

  /* Прикидка использует целые часы 1–168. Порог сравниваем в копейках, без округления дробной границы. */
  function hourlyBoundary(fixedKop, rateKop, extrasKop = 0) {
    if (![fixedKop, rateKop, extrasKop].every(Number.isFinite) || rateKop <= 0) return '';
    const delta = Math.round(fixedKop) - Math.round(extrasKop);
    const floor = Math.floor(delta / rateKop), equal = delta % rateKop === 0;
    if (delta < rateKop) return 'При 1 ч и больше дешевле цена за всю работу.';
    if (floor > 168 || (floor === 168 && !equal)) return 'При 1–168 ч дешевле почасовая оплата.';
    const last = equal ? floor - 1 : floor;
    return [
      last >= 1 ? (last === 1 ? 'При 1 ч' : 'При 1–' + last + ' ч') + ' дешевле почасовая оплата' : '',
      equal ? 'при ' + floor + ' ч цены равны' : '',
      floor < 168 ? 'с ' + (floor + 1) + ' ч дешевле цена за всю работу' : ''
    ].filter(Boolean).join(', ').replace(/^./, c=>c.toUpperCase()) + '.';
  }
  /* Цену предложения сравниваем с бюджетом только в одной единице: ставку — с бюджетом за час, сумму за всё — с бюджетом за всё.
     Возвращает запас в копейках (минус — выше бюджета) или null: сравнивать не с чем. Подходит и запись, и расчёт из формы. */
  function budgetGap(info, wish, budgetKop) {
    if (!budgetKop || !info || info.error) return null;
    if (wish?.code === 'hour') return info.unit === 'hour' ? budgetKop - info.rateKop : null;
    return info.open ? null : budgetKop - info.priceKop;
  }
  /* Все варианты — за час: часы у каждого свои, поэтому дешевле тот, у кого ниже ставка, а не сумма. С доп. услугами ставки не сравнить. */
  const hourly = o => { const i = parse(o?.price, o?.description); return i.declared && !i.error && i.unit === 'hour' ? i : null; };
  const byRate = list => list.length > 1 && list.every(hourly);
  const rateOf = o => { const i = hourly(o); return !i || i.extras != null ? null : i.rateKop / 100; };
  const rateText = o => minorText(hourly(o).rateKop) + ' за час';
  const hoursSum = o => { const i = hourly(o); return i && !i.open ? `≈ ${minorText(i.priceKop)} за ${hoursText(i.hours)}` : ''; };
  /* Бюджет желания за всё количество по данным формы. */
  const wishBudget = data => Number(data.get('budget')) * (data.get('budget_for') === 'one' ? Number(data.get('quantity')) : 1);

  // Цена сделки хранит ставку в рублях, пока число часов не согласовано.
  // Не подменяем её оценкой мастера или текущим (уже изменившимся) предложением.
  const dealRate = d => {
    const info = parse(d?.offer_price ?? d?.price, d?.offer_description ?? d?.description);
    return info?.declared && !info.error && info.open ? info.rateKop : null;
  };
  const dealPriceText = (d, unknown = false) => {
    const rate = dealRate(d);
    return rate != null ? minorText(rate) + ' за час' + (unknown ? ' · итог не указан' : '') : gimmiCore.money(d?.offer_price ?? d?.price);
  };

  const CORE = {
    wishBudget,
    budgetGap,
    wordsOf: text => setLines(text, Object.values(L).map(label => [label, null])), // без строк расчёта: цена уже показана
    hourly,
    byRate,
    rateOf,
    rateText,
    hoursSum,
    hourlyBoundary,
    dealRate,
    dealPriceText,
    offerBaseText(o) { const i = parse(o.price, o.description); return i?.declared && !i.error && i.open ? minorText(i.rateKop) + ' за час' : gimmiCore.money(o.price); },
    chatPrice(o, deals) { const d = deals.find(row => row.offer_id === o.id); return d?.offer_price != null ? dealPriceText(d) : this.offerBaseText(o); },
    UNITS,
    LABELS: L,
    UNKNOWN,
    kop,
    moneyText,
    rub: minorText,
    hoursText,
    block,
    line,
    parse,
    compose,
    setLines,
    shipping,
    totals,
    unitText,
    calcText,
    countText,
    wishUnit,
    setWishNote,
    diff
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = CORE;
  if (typeof document === 'undefined') return;
  window.gimiPriceUnitV122 = CORE;

  /* ══════════════════ Сайт ══════════════════ */
  const safe = gimmiCore.esc;
  const tpl = html => {
    const t = document.createElement('template');
    t.innerHTML = html;
    return t;
  };
  const requestOf = offer =>
    (typeof requests !== 'undefined' ? requests : []).find(r => r.id === offer?.request_id) || null;
  const quantityOf = request => {
    try {
      return typeof quantityForV55 === 'function' ? quantityForV55(request) : Number(request?.quantity) || 1;
    } catch {
      return 1;
    }
  };
  const isService = category => {
    try {
      return category === 'Услуги' || categoryGroup(category)?.[1] === 'Услуги';
    } catch {
      return false;
    }
  };
  const isGoods = category => {
    try {
      return !!offerGoodsCategory(category);
    } catch {
      return false;
    }
  };
  const infoOf = (offer, request = requestOf(offer)) => {
    const info = parse(offer?.price, offer?.description);
    if (!info.declared) info.lot = quantityOf(request) > 1 ? quantityOf(request) : null;
    return info;
  };
  CORE.infoOf = infoOf;
  /* Подпись возле суммы предложения: расчёт для новых записей, для старых — единица или «требует уточнения». */
  /* Рядом с самой суммой (переписка): цену не повторяем — «27 500 ₽» + «за штуку · 1 шт.». */
  const besideText = info => {
    if (!info.declared || info.error || info.unit === 'job') return nearText(info);
    if (info.unit === 'hour') return info.open ? 'за час · часы не согласованы' : `${minorText(info.rateKop)} за час × ${hoursText(info.hours)} · предполагаемая сумма`;
    return info.count === 1 ? `${info.label} · ${countText(info)}` : `${minorText(info.rateKop)} ${info.label} × ${countText(info)}`;
  };
  const nearText = info => (info.declared && !info.error ? calcText(info) : unitText(info));

  /* ---------- Форма предложения ---------- */
  const typedPrice = input => {
    try {
      return window.gimiMoneyV121 ? window.gimiMoneyV121.typed(input) : input.value;
    } catch {
      return input.value;
    }
  };
  const nativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  /* Новый аудит, п. 500: форма предложения на одном экране. */
  gimmiCore.style('offer-form-v164', `
.offer-wish-v164{display:flex;justify-content:space-between;gap:12px;margin:0 0 8px;font-size:14px}
.offer-wish-v164>b{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.offer-wish-v164>span{white-space:nowrap;color:var(--g-muted)}
.offer-price-v164{display:grid;align-items:start;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px}
.offer-price-v164 .fieldset{display:block;margin:0 0 8px}
.offer-price-v164 .money-hint-v121:not(.bad){display:none}
.offer-price-v164 .field{height:56px;margin:0;padding:0 12px}
.offer-price-v164 .fieldlabel{display:block;margin:0 0 8px}
.offer-price-v164 [name=price]{font-size:22px;font-weight:600}
.unit-form-v122:not(:has(>:not([hidden],:empty))){display:none}
.unit-total-v122:empty{display:none}
.offer-quick-v164{display:grid;gap:8px;margin:0 0 12px}
.offer-quick-v164>div{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.offer-quick-v164>div>span{flex:0 0 64px;font-size:14px;color:var(--g-muted)}
.offer-quick-v164 .chip{padding-inline:9px;font-size:14px}
@media(max-width:400px){.offer-quick-v164>div{gap:5px}.offer-quick-v164>div>span{flex-basis:62px;font-size:13px}.offer-quick-v164 .chip{padding-inline:7px}}
.offer-quick-v164>label:not([hidden]){display:flex;align-items:center;gap:8px;font-size:14px;color:var(--g-muted)}
.offer-quick-v164>label .field{flex:1;min-width:0;margin:0}
.offer-quick-v164>.mini-link{justify-self:start;text-align:start}
@media(max-width:359px){.offer-price-v164 select.field{font-size:14px}}
.offer-acts-v164{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:-4px 0 12px}
.offer-acts-v164>.offer-photo-preview-v54{flex:1 1 100%}
.terms-fold-v87>:not(summary,.offer-terms-form){margin-inline:16px}
.terms-fold-v87 .offer-terms-form>h3{display:none}`, 'screens');
  function unitFormMarkup(request) {
    const wish = wishUnit(request?.description, quantityOf(request));
    const preset = wish.own ? wish.code : isService(request?.category) ? 'job' : 'piece';
    const order = isService(request?.category) ? ['job', 'hour', 'piece', 'kit'] : ['piece', 'kit', 'job', 'hour'];
    return `<section class="unit-form-v122" data-unit-form-v122 aria-label="Единица цены">
      <label class="fieldset"><span class="fieldlabel">Цена указана</span><select class="field" name="offer_unit" data-unit-select-v122 aria-describedby="unitTotalV122">${order.map(code => `<option value="${code}"${code === preset ? ' selected' : ''}>${UNITS[code]}</option>`).join('')}</select></label>
      <label class="fieldset" data-unit-row-v122="count" hidden><span class="fieldlabel">Количество комплектов</span><input class="field" name="offer_unit_count" type="number" inputmode="numeric" min="1" max="10000" step="1" value="1" disabled></label>
      <label class="fieldset" data-unit-row-v122="kit" hidden><span class="fieldlabel">Состав комплекта</span><input class="field" name="offer_unit_kit" maxlength="300" placeholder="Например: телефон, чехол, зарядное устройство" disabled></label>
      <label class="fieldset" data-unit-row-v122="hours" hidden><span class="fieldlabel">Количество часов — если уже согласовано</span><input class="field" name="offer_unit_hours" type="number" inputmode="decimal" min="0.5" max="10000" step="0.5" placeholder="Пусто — часы пока не согласованы" disabled><span class="small muted">Без часов покупатель увидит ставку, а не итоговую сумму.</span></label>
      ${isService(request?.category) ? '<label class="fieldset" data-unit-row-v122="duration" hidden><span class="fieldlabel">Предполагаемая длительность работы, ч</span><input class="field" name="offer_unit_duration" type="number" inputmode="decimal" min="0.5" max="10000" step="0.5" disabled><span class="small muted">Необязательно. Это оценка мастера, не согласованные часы, цену не меняет.</span></label>' : ''}
      <p class="unit-total-v122" id="unitTotalV122" data-unit-total-v122 role="status" aria-live="polite"></p>
      <details class="unit-extras-v122"><summary>Дополнительные услуги и расходы</summary>
        <label class="fieldset"><span class="fieldlabel">Что предлагается дополнительно — необязательно</span><input class="field" name="offer_extras" maxlength="200" placeholder="Например: подъём на этаж, установка"></label>
        <label class="fieldset"><span class="fieldlabel">Стоимость дополнительных услуг, ₽</span><input class="field" name="price_extras" type="number" min="0" max="1000000000" step="0.01"><span class="small muted">Показывается отдельно от цены. Пусто — стоимость уточняется и в итог не входит.</span></label>
      </details>
    </section>`;
  }
  function readPlan(form, request) {
    const el = form.elements,
      unit = el.offer_unit?.value;
    return compose({
      unit,
      unitPrice: el.price?.value,
      count: el.offer_unit_count?.value,
      hours: el.offer_unit_hours?.value,
      duration: el.offer_unit_duration?.disabled ? '' : el.offer_unit_duration?.value,
      kit: el.offer_unit_kit?.value,
      quantity: quantityOf(request),
      extras: el.offer_extras?.value,
      extrasCost: el.price_extras?.value
    });
  }
  function syncOfferForm(form) {
    const box = form?.querySelector('[data-unit-form-v122]');
    if (!box) return;
    const request =
      (typeof requests !== 'undefined' ? requests : []).find(r => r.id === form.dataset.unitRequestV122) || null;
    const unit = form.elements.offer_unit.value,
      n = quantityOf(request),
      price = form.elements.price;
    for (const row of box.querySelectorAll('[data-unit-row-v122]')) {
      const on =
        (row.dataset.unitRowV122 === 'hours' && unit === 'hour') ||
        (row.dataset.unitRowV122 === 'duration' && (unit === 'hour' || unit === 'job')) ||
        (unit === 'kit' && ['count', 'kit'].includes(row.dataset.unitRowV122));
      row.hidden = !on;
      row.querySelector('input').disabled = !on;
      row.querySelector('input').required = on && ['count', 'kit'].includes(row.dataset.unitRowV122);
    }
    const caption = {
      piece: 'Цена за штуку, ₽',
      kit: 'Цена за комплект, ₽',
      hour: 'Ставка за час, ₽',
      job: 'Цена за всю работу, ₽'
    }[unit];
    if (price) {
      price.setAttribute('aria-label', caption); // рядом стоит «Цена указана: за …»
      if (price.getAttribute('step') !== '0.01') price.setAttribute('step', '0.01');
      if (price.getAttribute('min') !== '0.01') price.setAttribute('min', '0.01');
    }
    const status = box.querySelector('[data-unit-total-v122]'),
      plan = readPlan(form, request),
      wish = wishUnit(request?.description, n);
    let text = '',
      bad = false;
    if (plan.error) {
      if (
        String(form.elements.price?.value || typedPrice(form.elements.price) || '').trim() !== '' &&
        plan.field !== 'price'
      ) {
        text = plan.error;
        bad = true;
      }
    } else if (unit === 'piece')
      text =
        n > 1
          ? `Итого за ${n}${NBSP}шт.: ${minorText(plan.priceKop)} без доставки`
          : `${minorText(plan.priceKop)} без доставки`;
    else if (unit === 'kit')
      text = `${minorText(plan.rateKop)} × ${plan.count}${NBSP}${plural(plan.count, 'комплект', 'комплекта', 'комплектов')} = ${minorText(plan.priceKop)} без доставки`;
    else if (unit === 'hour')
      text = plan.open
        ? 'Итоговая сумма не определена: часы не согласованы. Покупатель увидит ставку за час.'
        : `Предполагаемая сумма: ${minorText(plan.rateKop)} × ${hoursText(plan.hours)} = ${minorText(plan.priceKop)}`;
    else text = `Вся работа: ${minorText(plan.priceKop)}`;
    if (!plan.error && plan.duration != null) text += ' · оценка мастера: ' + hoursText(plan.duration) + ' (не согласовано)';
    const limit = kop(price?.getAttribute('max'));
    if (!plan.error && limit !== null && limit < MAX && plan.priceKop > limit) {
      text = `Итого ${minorText(plan.priceKop)} — выше допустимого: не больше ${minorText(limit)} за всё.`;
      bad = true;
    }
    /* Быстрые суммы и сравнение с бюджетом считаются от бюджета за всё: при цене за единицу с множителем они вводили бы в заблуждение. */
    const multiplied =
      (unit === 'piece' && n > 1) ||
      (unit === 'kit' && Number(form.elements.offer_unit_count.value) > 1) ||
      (unit === 'hour' && wish.code !== 'hour');
    const limitKop = kop(Number(request?.budget || 0).toFixed(2)), gap = budgetGap(plan, wish, limitKop);
    const rated = !plan.error && !bad && unit === 'hour' && wish.code === 'hour' && limitKop > 0;
    if (rated) {
      const top = `${minorText(limitKop)} за час`;
      text = `${minorText(plan.rateKop)} за час — ${gap < 0 ? `на ${minorText(-gap)} выше бюджета (${top})` : `в бюджете (до ${top})`}; ` +
        (plan.open ? 'часы не согласованы, покупатель увидит ставку' : `за ${hoursText(plan.hours)} ≈ ${minorText(plan.priceKop)}`) +
        (plan.duration != null ? ' · оценка мастера: ' + hoursText(plan.duration) + ' (не согласовано)' : '');
    } else if (!plan.error && !bad && !multiplied && gap !== null)
      text += gap ? ` · на ${minorText(Math.abs(gap))} ${gap > 0 ? 'меньше' : 'больше'} бюджета` : ' · ровно в бюджет';
    const budget =
      request && !rated && wish.declared && (multiplied || wish.code !== unit || unit === 'hour')
        ? `Бюджет покупателя: ${minorText(limitKop)} ${wish.label}${n > 1 && wish.code !== 'kit' ? `, это ${minorText(limitKop / n)} за штуку` : ''}.`.replace('..', '.')
        : '';
    const full = [text, budget].filter(Boolean).join(' ');
    if (status.textContent !== full) status.textContent = full;
    status.classList.toggle('bad', bad);
    for (const row of form.querySelectorAll('.quick-v91')) row.hidden = multiplied || (wish.code === 'hour' && unit !== 'hour');
    /* Кнопка называет сумму, которую увидит покупатель. Пока форма отправляется или догружает фото, её подпись не трогаем. */
    const send = form.querySelector(':scope > [type=submit]');
    if (send && form.getAttribute('aria-busy') !== 'true' && !form.offerMediaV54?.id) {
      const name = plan.error ? 'Отправить предложение' : `Предложить ${minorText(plan.priceKop)}${plan.open ? ' за час' : ''}`;
      if (send.textContent !== name) send.textContent = name;
    }
  }
  function mountOfferForm(id) {
    const form = document.querySelector('#modal form[data-on-submit*="sendOffer"]');
    if (!form || form.querySelector('[data-unit-form-v122]')) return;
    const price = form.querySelector('[name=price]'),
      anchor = price?.closest('.fieldset');
    if (!anchor) return;
    const request = (typeof requests !== 'undefined' ? requests : []).find(r => r.id === id) || null;
    form.dataset.unitRequestV122 = id;
    const row = anchor.parentElement, limit = Number(request?.budget) || 0, round = v => (v >= 1000 ? Math.round(v / 100) * 100 : Math.round(v));
    row.insertAdjacentHTML('afterend', unitFormMarkup(request));
    const box = form.querySelector('[data-unit-form-v122]'),
      fold = form.querySelector('.terms-fold-v87');
    row.append(box.querySelector('label')); // единица — рядом с суммой
    fold.append(box.querySelector('.unit-extras-v122'));
    /* Новый аудит, п. 500: цена от бюджета в одно касание. */
    if (limit)
      row.insertAdjacentHTML('afterend', `<div class="quick-v91" role="group" aria-label="Быстрый выбор цены">${[[limit, 'В бюджет'], [round(limit * 0.95), '−5 %'], [round(limit * 0.9), '−10 %']]
        .map(([v, text]) => `<button type="button" data-quick-v91="${v}">${text}</button>`).join('')}</div>`);
    form.addEventListener('click', e => {
      const v = e.target.closest('[data-quick-v91]')?.dataset.quickV91;
      if (!v) return;
      price.value = v;
      price.dispatchEvent(new Event('input', { bubbles: true }));
      price.dispatchEvent(new Event('change', { bubbles: true }));
    });
    /* Незаполненное поле под свёрнутыми условиями: раскрываем их, иначе подсказку браузера не видно. */
    form.addEventListener('invalid', e => { for (let d = e.target.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; }, true);
    form.addEventListener('input', () => syncOfferForm(form));
    form.addEventListener('change', () => syncOfferForm(form));
    syncOfferForm(form);
    /* Условия торгов и черновик приходят позже; заполненные условия из черновика показываем сразу. */
    for (const delay of [300, 1200])
      setTimeout(() => {
        if (!form.isConnected) return;
        syncOfferForm(form);
        fold.open ||= [...fold.querySelectorAll('select,input:not([type=checkbox],[type=radio]),textarea')].some(x => x.value) || !!fold.querySelector(':checked:not(option)');
      }, delay);
  }
  /* ГИММИ 159 (AUDIT-023): подписчик offer:opened вместо обёртки openOffer. */
  gimmiCore.hooks.on('offer:opened', ({ id }) => mountOfferForm(id), { order: 140, module: 'price-unit-v122' });
  let activePlan = null; // расчёт отправляемой формы: его строки попадут в описание
  if (typeof offerDescription === 'function') {
    const base = offerDescription;
    offerDescription = function (formData, category) {
      const text = base.apply(this, arguments);
      if (!activePlan) return text;
      const out = setLines(text, activePlan.lines);
      if (out.length > 2000) throw Error('Сократи описание и условия: вместе допускается 2000 символов');
      return out;
    };
  }
  function planError(form, plan) {
    const map = {
      unit: 'offer_unit',
      price: 'price',
      count: 'offer_unit_count',
      kit: 'offer_unit_kit',
      hours: 'offer_unit_hours',
      duration: 'offer_unit_duration',
      extras: 'offer_extras',
      extrasCost: 'price_extras'
    };
    const field = form.elements[map[plan.field] || 'price'];
    try {
      for (let fold = field?.closest('details'); fold; fold = fold.parentElement?.closest('details')) fold.open = true;
      if (field && typeof fieldErrorV54 === 'function') fieldErrorV54(field, plan.error);
      field?.focus();
    } catch {
      /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
    }
    if (typeof toast === 'function') toast(plan.error);
  }
  if (typeof sendOfferWithPhotosV54 === 'function') {
    const base = sendOfferWithPhotosV54;
    sendOfferWithPhotosV54 = async function (event, id) {
      const form = event?.target;
      if (!form?.querySelector?.('[data-unit-form-v122]') || form.offerMediaV54?.id) return base.apply(this, arguments);
      const request = (typeof requests !== 'undefined' ? requests : []).find(r => r.id === id) || null,
        price = form.elements.price;
      if (!form.checkValidity()) return base.apply(this, arguments); // прежняя проверка обязательных полей покажет, что заполнить
      const plan = readPlan(form, request);
      if (plan.error) {
        event.preventDefault();
        planError(form, plan);
        return;
      }
      const typed = typedPrice(price),
        swap = plan.priceKop !== plan.rateKop;
      activePlan = plan;
      /* Сайт отправляет сумму из поля цены. На время отправки в нём — сумма за всё; после ошибки возвращается введённая цена за единицу. */
      if (swap) price.value = plan.price;
      try {
        return await base.apply(this, arguments);
      } finally {
        activePlan = null;
        if (swap && form.isConnected && price.isConnected) {
          nativeValue.set.call(price, typed);
          try {
            window.gimiMoneyV121?.check(price);
          } catch (e) {
            reportError('caught_error', 'price-unit-v122', 'moneyCheck', e);
          }
        }
        if (form.isConnected) syncOfferForm(form);
      }
    };
  }

  /* Аудит 164.3.117, п. 753: цену успели снизить. Допустимую подставляем вслух и сразу пересчитываем кнопку и подсказку —
     сумма на них и в поле одна. Цена за штуку или час считается от общей: её человек правит сам. */
  gimmiCore.hooks.on('auction:form', ({ form, state, refused }) => {
    if (!refused) return;
    const price = form.elements.price, max = Number(state.max_next_price), say = form.querySelector('[data-submit-feedback-v52]');
    const plan = form.querySelector('[data-unit-form-v122]') ? readPlan(form, requests.find(r => r.id === form.dataset.unitRequestV122) || null) : null;
    const whole = !plan || plan.priceKop === plan.rateKop, sum = minorText(Math.round(max * 100));
    if (whole) price.value = max;
    if (say) say.textContent = `Цену успели снизить: теперь она должна быть не выше ${sum}${whole ? `. Подставили ${sum} — проверь и подтверди.` : ' за всё. Исправь свою цену.'}`;
    price.dispatchEvent(new Event('input', { bubbles: true }));
  }, { module: 'price-unit-v122' });

  /* ---------- Форма желания ---------- */
  const noteBlocked = (category, intent) => {
    try {
      return (
        categoryGroup(category)?.[1] === 'Работа' ||
        ['Снять на длительный срок', 'Снять посуточно'].includes(intent || '')
      );
    } catch {
      return false;
    }
  };
  if (typeof requestFormMarkup === 'function') {
    const base = requestFormMarkup;
    requestFormMarkup = function (prefill = {}) {
      const html = base.apply(this, arguments);
      try {
        const chosen = UNITS[prefill.priceUnitV122] ? prefill.priceUnitV122 : '',
          legacy = !!prefill.id && !chosen,
          many = quantityForV55(prefill) > 1;
        const select = `<span class="unit-wish-v122" data-unit-wish-v122><span class="small muted">Бюджет указан</span><select class="field" name="budget_unit" aria-label="За что указан бюджет"${chosen || legacy ? ' data-unit-touched-v122="1"' : ''}>${legacy ? '<option value="" selected>не указано</option>' : ''}${Object.entries(
          UNITS
        )
          .map(([code, label]) => `<option value="${code}"${code === chosen ? ' selected' : ''}>${label}</option>`)
          .join('')}</select><span class="corp-seg-v145" role="radiogroup" aria-label="За что бюджет" hidden>${['one', 'all']
          .map(v => `<label><input type="radio" name="budget_for" value="${v}" required disabled${many && v === 'all' && chosen !== 'piece' ? ' checked' : ''}> <span></span></label>`)
          .join('')}</span><span class="small" data-budget-total role="status"></span></span>`;
        return html.replace(/(<input class="field" type="number"[^>]*name="budget"[^>]*>)/, '$1' + select);
      } catch {
        return html;
      }
    };
  }
  if (typeof requestEditPrefill === 'function') {
    const base = requestEditPrefill;
    requestEditPrefill = function (request) {
      const unit = wishUnit(request?.description, 1);
      if (!unit.own) return base.apply(this, arguments);
      const result = base.call(this, { ...request, description: setWishNote(request.description, null) });
      result.priceUnitV122 = unit.code;
      return result;
    };
  }
  if (typeof requestDescription === 'function') {
    const base = requestDescription;
    requestDescription = function (formData, category) {
      const text = base.apply(this, arguments);
      const code = String(formData?.get?.('budget_unit') || '');
      if (!UNITS[code] || (code === 'piece' && Number(formData.get('quantity')) > 1) || noteBlocked(category, String(formData.get('detail_intent') || ''))) return text;
      const copy = new FormData();
      for (const [key, value] of formData) if (key !== 'description') copy.append(key, value);
      const head = base.call(this, copy, category),
        free = String(formData.get('description') || '').trim();
      const out = [[head, 'Бюджет указан ' + UNITS[code]].filter(Boolean).join('\n'), free]
        .filter(Boolean)
        .join('\n\n');
      if (out.length > 2000) throw Error('Сократи подробности: вместе с характеристиками допускается 2000 символов');
      return out;
    };
  }
  const unitPreset = category => window.gimmiWishQuestions?.(category)?.unit || (isService(category) ? 'job' : 'piece');
  function syncWishForm(form) {
    window.gimmiWishQuestionsSync?.(form);
    const box = form?.querySelector?.('[data-unit-wish-v122]'),
      select = form?.elements?.budget_unit;
    if (!box || !select) return;
    const category = form.elements.category?.value || '',
      policy = window.gimmiWishQuestions?.(category),
      preserve = select.dataset.unitTouchedV122 && requestEditorState?.editing && requestEditorState.original?.category===category,
      blocked = noteBlocked(category, form.elements.detail_intent?.value) || (policy?.unit === '' && !preserve);
    box.hidden = blocked;
    select.disabled = blocked;
    if (blocked) return;
    if (!select.dataset.unitTouchedV122) {
      const preset = unitPreset(category);
      if (select.value !== preset) select.value = preset;
    }
    const n =
        form.elements.quantity && !form.elements.quantity.disabled ? Number(form.elements.quantity.value) || 1 : 1,
      label = form.querySelector('[data-budget-label]');
    const caption = {
      piece: n > 1 ? `Общий бюджет за ${n} шт., ₽` : 'Бюджет за штуку до, ₽',
      kit:
        n > 1
          ? `Общий бюджет за ${n} ${plural(n, 'комплект', 'комплекта', 'комплектов')}, ₽`
          : 'Бюджет за комплект до, ₽',
      hour: 'Бюджет за час до, ₽',
      job: 'Бюджет за всю работу до, ₽'
    }[select.value];
    /* п. 656: несколько штук — «за 1 шт.» или «за все N». Сумму, набранную до количества, сами не толкуем: просим выбрать. */
    const el = form.elements,
      many = n > 1 && !el.corp_on?.checked && ['', 'piece'].includes(select.value),
      seg = box.querySelector('[role=radiogroup]'),
      sum = kop(el.budget.value);
    seg.hidden = !many;
    box.firstChild.hidden = select.hidden = many;
    seg.querySelectorAll('input').forEach((radio, i) => {
      radio.disabled = !many;
      radio.nextElementSibling.textContent = i ? `за все ${n}` : 'за 1 шт.';
    });
    if (many && !el.budget_for.value && !sum) el.budget_for.value = 'one';
    const one = el.budget_for.value === 'one',
      asks = many && !el.budget_for.value,
      lot = select.value === 'kit' ? plural(n, 'комплект', 'комплекта', 'комплектов') : 'шт.',
      text = many && one ? 'Бюджет за 1 шт. до, ₽' : asks ? 'Бюджет до, ₽' : many ? `Общий бюджет за ${n} шт., ₽` : caption;
    if (label && text && label.textContent !== text) label.textContent = text;
    box.lastChild.textContent =
      n < 2 || !sum || el.corp_on?.checked
        ? ''
        : asks
          ? `${minorText(sum)} — за штуку или за все ${n}? Выбери, чтобы продавцы поняли верно.`
          : many && one
            ? `${minorText(sum)} × ${n} шт. = ${minorText(sum * n)} за всё. Так увидят продавцы.`
            : `${minorText(sum)} за ${n} ${lot} — это ${minorText(sum / n)} за ${lot === 'шт.' ? 'штуку' : 'комплект'}.`;
  }
  if (typeof refreshRequestBudget === 'function') {
    const base = refreshRequestBudget;
    refreshRequestBudget = function (form) {
      const result = base.apply(this, arguments);
      try {
        syncWishForm(form);
      } catch (e) {
        reportError('caught_error', 'price-unit-v122', 'syncWishForm', e);
      }
      return result;
    };
  }
  document.addEventListener('change', event => {
    const select = event.target;
    if (!/^budget_(unit|for)$/.test(select?.name) || !select.closest('[data-unit-wish-v122]')) return;
    if (select.name === 'budget_unit') select.dataset.unitTouchedV122 = '1';
    if (select.form && typeof refreshRequestBudget === 'function') refreshRequestBudget(select.form);
  }, true); // раньше обработчика самой формы: её пересчёт без отметки «выбрано вручную» вернул бы единицу по умолчанию
  /* Черновик: единица в нём не та, что подставилась бы сама, — значит, её выбрал человек. */
  gimmiCore.hooks.on('draft:restore', ({ form, fields }) => {
    if (UNITS[fields.budget_unit] && fields.budget_unit !== unitPreset(fields.category) && form.elements.budget_unit)
      form.elements.budget_unit.dataset.unitTouchedV122 = '1';
  }, { module: 'price-unit-v122' });
  document.addEventListener('input', event => {
    const form = event.target?.form;
    if (form?.elements?.budget_unit && ['quantity', 'budget'].includes(event.target.name))
      setTimeout(() => {
        try {
          syncWishForm(form);
        } catch (e) {
          reportError('caught_error', 'price-unit-v122', 'syncWishForm', e);
        }
      }, 0);
  });
  gimmiCore.actions.on('budget-ask', el => {
    openRequestEditor(el.dataset.id);
    focusWishFieldV53($('modal').querySelector('form'), 'budget');
  });
  /* Пометка единицы в описании — отдельной строкой, как прежние «Бюджет указан за месяц»: для предпросмотра и списков. В окне
     желания единица стоит у цены, и decorate() эту строку убирает. */
  if (typeof requestDetailsMarkupV51 === 'function') {
    const base = requestDetailsMarkupV51;
    requestDetailsMarkupV51 = function (request) {
      const unit = wishUnit(request?.description, quantityOf(request));
      if (!unit.own) return base.apply(this, arguments);
      const html = base.call(this, { ...request, description: setWishNote(request.description, null) });
      const n = quantityOf(request),
        note = unit.note
          ? `<p class="budget-note-v51" data-unit-note-v122>${safe(unit.note)}</p>`
          : editableWish(request)
            ? `<p class="notice" data-budget-ask>${minorText(kop(request.budget))} — за штуку или за все ${n}? Продавцы видят эту сумму за ${n} шт. <button type="button" class="g-link" data-action="budget-ask" data-id="${request.id}">Уточнить</button></p>`
            : '';
      return /<section class="request-details-v51"[^>]*>/.test(html)
        ? html.replace(/(<section class="request-details-v51"[^>]*>)/, '$1' + note)
        : note + html.replace('<p class="small muted">Без описания</p>', '');
    };
  }
  if (typeof quantityMarkupV55 === 'function') {
    const base = quantityMarkupV55;
    quantityMarkupV55 = function (request, price = null) {
      const html = base.apply(this, arguments);
      try {
        if (!html) return html;
        if (price !== null) {
          const offer = (typeof offers !== 'undefined' ? offers : []).find(
            o => o.request_id === request?.id && Number(o.price) === Number(price)
          );
          if (offer && parse(offer.price, offer.description).declared) return '';
        } // у предложения с единицей расчёт показан точно, производное «за единицу» не нужно
        else if (wishUnit(request?.description, 1).code === 'kit')
          return html
            .replace('шт.', plural(quantityOf(request), 'комплект', 'комплекта', 'комплектов'))
            .replace('за штуку', 'за комплект');
      } catch (e) {
        reportError('caught_error', 'price-unit-v122', 'offerPriceText', e);
      }
      return html;
    };
  }

  /* ---------- Показ: итог, сверка с желанием, сортировка ---------- */
  if (typeof offerTotalText === 'function') {
    const base = offerTotalText;
    offerTotalText = function (offer, category = '') {
      try {
        const info = parse(offer?.price, offer?.description);
        if (info.error || (!info.declared && (info.extras === null || info.extras === undefined)))
          return base.apply(this, arguments);
        if (info.open) return `Ставка ${minorText(info.rateKop)} за час · итог зависит от часов`;
        const goods = !category || isGoods(category),
          ship = shipping(offer.description),
          t = totals(info, ship, { goods });
        if (goods && t.shippingKop === null) return base.apply(this, arguments);
        const tail = [
          goods ? (ship.state === 'pickup' ? 'самовывоз' : 'с доставкой') : '',
          t.extrasKop ? 'с доп. услугами' : '',
          info.estimated ? 'предполагаемая сумма' : ''
        ]
          .filter(Boolean)
          .join(' · ');
        return minorText(t.knownKop) + (tail ? ' · ' + tail : '') + (t.extrasKop === null ? ' · доп. услуги уточняются' : '');
      } catch {
        return base.apply(this, arguments);
      }
    };
  }
  if (typeof offerTotalV33 === 'function') {
    const base = offerTotalV33;
    offerTotalV33 = function (offer) {
      try {
        const info = parse(offer?.price, offer?.description);
        if (info.declared) {
          if (info.error || info.open) return null;
          const request = requests.find(r => r.id === offer.request_id);
          if (!request) return null;
          const total = totals(info, shipping(offer.description), { goods: isGoods(request.category) }).totalKop;
          return total == null ? null : total / 100;
        }
      } catch (e) {
        reportError('caught_error', 'price-unit-v122', 'offerTotal', e);
      }
      return base.apply(this, arguments);
    };
  }
  if (typeof offerFit === 'function') {
    const base = offerFit;
    offerFit = function (request, offer) {
      const fit = base.apply(this, arguments);
      try {
        const info = parse(offer?.price, offer?.description),
          wish = wishUnit(request?.description, quantityOf(request));
        const hourly = info.declared && !info.error && info.unit === 'hour',
          check = fit.checks.find(c => c.label === 'Цена продавца');
        if (check && (hourly || wish.code === 'hour')) {
          if (hourly && wish.code === 'hour') {
            check.label = 'Ставка за час';
            check.actual = moneyText(info.rateKop);
            check.state = info.rateKop <= (kop(Number(request.budget).toFixed(2)) ?? 0) ? 'match' : 'mismatch';
          } else if (!(hourly && !info.open && wish.code !== 'hour')) {
            check.label = hourly ? 'Цена — ставка за час, итог' : 'Цена и бюджет в разных единицах, сравнение';
            check.actual = '';
            check.state = 'unknown';
          }
          fit.mismatch = fit.checks.some(c => c.state === 'mismatch');
          fit.unknown = fit.checks.some(c => c.state === 'unknown');
        }
      } catch (e) {
        reportError('caught_error', 'price-unit-v122', 'offerFit', e);
      }
      return fit;
    };
  }

  /* ---------- Показ: карточка предложения и сводка условий ---------- */
  function unitRows(info) {
    const rows = [['Единица цены', unitText(info)]];
    if (info.declared && !info.error) {
      if (info.unit !== 'job') rows.push(['Расчёт цены', calcText(info)]);
      else if (info.duration != null) rows.push(['Длительность (оценка мастера)', hoursText(info.duration) + ' · не согласована']);
      if (info.kit) rows.push(['Состав комплекта', info.kit]);
    }
    if (info.extras !== null && info.extras !== undefined)
      rows.push([
        'Дополнительные услуги',
        info.extras +
          ' · ' +
          (info.extrasKop === null || info.extrasKop === undefined ? 'стоимость уточняется' : minorText(info.extrasKop))
      ]);
    return rows;
  }
  if (typeof offerSummaryV50 === 'function') {
    const base = offerSummaryV50;
    offerSummaryV50 = function (offer, category) {
      const html = base.apply(this, arguments);
      try {
        const info = infoOf(offer),
          t = tpl(html),
          box = t.content.querySelector('.offer-summary-v50'),
          list = box?.querySelector('dl');
        if (!list) return html;
        list.insertAdjacentHTML(
          'afterbegin',
          unitRows(info)
            .map(
              ([label, value]) =>
                `<div class="unit-row-v122"><dt>${safe(label)}</dt><dd${label === 'Единица цены' ? ` data-unit-v122="${info.declared && !info.error ? info.unit : 'unknown'}"` : ''}>${safe(value)}</dd></div>`
            )
            .join('')
        );
        const total = box.querySelector('.offer-summary-total-v50 > div');
        if (total && info.declared && !info.error) {
          const goods = isGoods(category),
            tt = totals(info, shipping(offer.description), { goods });
          if (info.open) {
            total.querySelector('span').textContent = 'Ставка за час';
            total.querySelector('strong').textContent = minorText(info.rateKop);
            box.insertAdjacentHTML(
              'beforeend',
              '<p class="small muted">Итоговая сумма не определена: количество часов не согласовано.</p>'
            );
          } else if (info.estimated && !goods) total.querySelector('span').textContent = 'Предполагаемая сумма';
          if (!info.open && tt.extrasKop) {
            total.querySelector('strong').textContent = minorText(tt.knownKop);
            total.querySelector('span').textContent += ' и доп. услугами';
          }
        }
        return t.innerHTML;
      } catch {
        return html;
      }
    };
  }
  /* Текст предложения в карточке: строки единицы и состава цены уже показаны отдельно (подпись у суммы и «Цена, доставка и другие условия»),
     поэтому в описании их не повторяем — иначе в «Что предлагается» попадает служебный блок целиком. Свободный текст и прежние условия не меняются. */
  if (typeof offerDescriptionMarkupV51 === 'function') {
    const base = offerDescriptionMarkupV51,
      labels = Object.values(L);
    offerDescriptionMarkupV51 = function (offer, category) {
      try {
        if (offer && block(offer.description).some(x => labels.some(label => x.startsWith(label + ':')))) {
          return base.call(
            this,
            {
              ...offer,
              description: setLines(
                offer.description,
                labels.map(label => [label, null])
              )
            },
            category
          );
        }
      } catch (e) {
        reportError('caught_error', 'price-unit-v122', 'offerLines', e);
      }
      return base.apply(this, arguments);
    };
  }
  if (typeof compactOfferCardV34 === 'function') {
    const base = compactOfferCardV34;
    compactOfferCardV34 = function (offer, request) {
      const html = base.apply(this, arguments);
      try {
        const info = infoOf(offer, request),
          t = tpl(html),
          card = t.content.firstElementChild,
          cell = card?.querySelector('.offer-brief-v59')?.children[1],
          strong = cell?.querySelector('strong');
        if (!strong) return html;
        strong.insertAdjacentHTML(
          'afterend',
          `<small class="unit-v122" data-unit-v122="${info.declared && !info.error ? info.unit : info.lot ? 'lot' : 'unknown'}">${safe(info.declared && !info.error ? nearText(info) : info.lot ? unitText(info) : 'Не указано, за что цена')}</small>`
        );
        if (info.declared && !info.error)
          for (const small of cell.querySelectorAll('small:not(.unit-v122)'))
            if (/^За всё количество:/.test(small.textContent)) small.remove();
        return t.innerHTML;
      } catch {
        return html;
      }
    };
  }

  /* ---------- Показ: сравнение предложений ---------- */
  const compareCell = offer => {
    const info = infoOf(offer);
    return info.declared && !info.error ? calcText(info) + (info.kit ? ' · состав: ' + info.kit : '') : unitText(info);
  };
  const extrasCell = offer => {
    const info = infoOf(offer);
    return info.extras === null || info.extras === undefined
      ? 'нет'
      : info.extras +
          ' · ' +
          (info.extrasKop === null || info.extrasKop === undefined ? 'стоимость уточняется' : minorText(info.extrasKop));
  };
  if (typeof comparisonRowsV54 === 'function') {
    const base = comparisonRowsV54;
    comparisonRowsV54 = function (request, selected) {
      const rows = base.apply(this, arguments);
      try {
        const per = rows.find(row => row.label === 'Товар за единицу без доставки');
        if (per)
          per.values = per.values.map((value, i) => {
            const info = infoOf(selected[i], request);
            return !info.declared || info.error
              ? value
              : info.unit === 'piece'
                ? minorText(info.rateKop)
                : 'см. единицу цены';
          });
        const at =
          Math.max(
            0,
            rows.findIndex(row => row.label === 'Цена предложения')
          ) + 1;
        const add = [{ label: 'Единица цены', values: selected.map(compareCell) }];
        if (
          selected.some(o => {
            const i = infoOf(o, request);
            return i.extras !== null && i.extras !== undefined;
          })
        )
          add.push({ label: 'Дополнительные услуги', values: selected.map(extrasCell) });
        rows.splice(at, 0, ...add);
      } catch (e) {
        reportError('caught_error', 'price-unit-v122', 'comparisonRows', e);
      }
      return rows;
    };
  }
  if (typeof detailedOfferComparisonMarkup === 'function') {
    const base = detailedOfferComparisonMarkup;
    detailedOfferComparisonMarkup = function (request, selected) {
      const html = base.apply(this, arguments);
      try {
        const row = `<tr class="unit-compare-row-v122"><th scope="row">Единица цены</th>${selected.map(o => `<td>${safe(compareCell(o))}</td>`).join('')}</tr>`;
        return html.replace(
          /(<tr class="[^"]*"><th scope="row">Цена продавца<\/th>(?:<td>.*?<\/td>)+<\/tr>)/s,
          '$1' + row
        );
      } catch {
        return html;
      }
    };
  }

  /* ---------- Показ: совместные покупки — цена за штуку и сумма на всех ---------- */
  if (typeof crowdPricePanelV44 === 'function') {
    const base = crowdPricePanelV44;
    crowdPricePanelV44 = function (c, full = false) {
      const html = base.apply(this, arguments);
      try {
        if (!full) return html;
        const best = c.best_price != null ? Number(c.best_price) : crowdPricingV201(c).best,
          members = Math.max(0, Number(c.members) || 0),
          each = best != null ? kop(Number(best).toFixed(2)) : null;
        const note =
          each !== null && members > 0
            ? `Цена указана за штуку — одинаковая для каждого участника. Сейчас участников: ${members}; на всех: ${minorText(each)} × ${members} = ${minorText(each * members)} без доставки.`
            : 'Цены в совместной покупке указаны за штуку — для каждого участника.';
        const t = tpl(html),
          box = t.content.querySelector('.crowd-prices-v44');
        if (!box) return html;
        box.insertAdjacentHTML(
          'beforeend',
          `<p class="small muted unit-crowd-v122" data-unit-crowd-v122>${safe(note)}</p>`
        );
        return t.innerHTML;
      } catch {
        return html;
      }
    };
  }

  /* ---------- Показ: подписи возле сумм в списках, переписке и карточках желаний ---------- */
  const note = (host, key, text, kind, where = 'beforeend') => {
    let node =
      host.parentElement?.querySelector(`:scope > [data-unit-near-v122="${key}"]`) ||
      host.querySelector(`:scope > [data-unit-near-v122="${key}"]`);
    if (!node) {
      node = document.createElement('span');
      node.className = 'unit-near-v122';
      node.dataset.unitNearV122 = key;
      where === 'afterend' ? host.after(' ', node) : host.append(node);
    }
    if (node.textContent !== text) node.textContent = text;
    if (node.dataset.unitV122 !== kind) node.dataset.unitV122 = kind;
  };
  const wishKind = unit => (unit.declared ? unit.code : 'unknown');
  /* Условия выбранной сделки (если их уже загрузил модуль сводки): в переписке показываются они, а не исходное предложение. */
  const dealTerms = offer => {
    try {
      return window.gimiSummaryV122?.termsForOffer(offer.id) || null;
    } catch {
      return null;
    }
  };
  /* Подпись у бюджета на карточке. Чужое желание без единицы (старая запись): в ленте пометку не показываем — она нужна
     автору и внутри желания. */
  gimmiCard.from('unit', request => {
    const unit = wishUnit(request.description, quantityOf(request));
    return !unit.declared && unit.label === UNKNOWN ? null : { label: unit.label, kind: wishKind(unit) };
  });
  function decorate() {
    try {
      const rows = typeof requests !== 'undefined' ? requests : [],
        list = typeof offers !== 'undefined' ? offers : [];
      const modalNode = document.querySelector('.overlay.show #modal');
      if (modalNode) {
        /* Номер желания — на самой строке цены: раздела предложений у гостя и после торгов в окне может не быть. */
        const price = modalNode.querySelector('.request-price-v49[data-unit-wish-id] .price'),
          request = price && rows.find(r => r.id === price.parentElement.dataset.unitWishId),
          unit = request && wishUnit(request.description, quantityOf(request));
        if (unit && (unit.declared || modalNode.querySelector('#requestOffers'))) {
          note(price, 'wish', unit.declared ? unit.label : 'Не указано, за что бюджет', wishKind(unit), 'afterend');
          /* Единица уже стоит у цены — ту же строку «Бюджет указан за …» под ней не повторяем. */
          if (unit.declared)
            for (const line of modalNode.querySelectorAll('.budget-note-v51')) {
              const box = line.parentElement;
              line.remove();
              if (box.matches('.request-details-v51') && !box.childElementCount) box.remove();
            }
        }
        for (const node of modalNode.querySelectorAll('.chat-offer-summary [data-auction-offer-price]')) {
          const offer = list.find(o => o.id === node.dataset.auctionOfferPrice);
          if (!offer) continue;
          const agreed = dealTerms(offer),
            info = agreed ? parse(agreed.price, agreed.description) : infoOf(offer);
          if (!info.declared && !agreed)
            info.lot = quantityOf(requestOf(offer)) > 1 ? quantityOf(requestOf(offer)) : null;
          const text =
            (agreed && agreed.changed
              ? `По условиям сделки: ${info.open ? 'ставка ' + minorText(info.rateKop) : minorText(info.priceKop)} · `
              : '') + (agreed?.changed ? nearText(info) : besideText(info));
          note(
            node,
            'offer',
            text,
            info.declared && !info.error ? info.unit : info.lot ? 'lot' : 'unknown',
            'afterend'
          );
        }
      }
    } catch (error) {
      console.warn('ГИММИ 122: подписи единицы цены', error);
    }
  }
  /* ГИММИ 158 (AUDIT-088): у предложения без единицы цены, доставки, срока и наличия — одна строка «Уточни у продавца»
     вместо четырёх отдельных пометок; у нового продавца «Пока без оценок» не дублирует значок «Новый продавец».
     Полные условия по-прежнему в «Подробнее об условиях». */
  function collapseUnknown(card) {
    const brief = card.querySelector(':scope > .offer-brief-v59');
    if (!brief) return;
    const cells = [...brief.children];
    /* 164.3.79: в своём предложении продавцу не предлагаем «спросить продавца» и не прячем кнопку «Указать наличие». */
    const offer = (typeof offers !== 'undefined' ? offers : []).find(o => o.id === card.dataset.offerId),
      own = !!offer && typeof user !== 'undefined' && offer.seller_id === user?.id;
    const found = [
      ['за что цена', brief.querySelector('small.unit-v122[data-unit-v122="unknown"]')],
      [
        'доставку',
        [...brief.querySelectorAll('small:not(.unit-v122)')].find(s =>
          /^Доставка:.*уточнить/i.test(s.textContent.trim())
        )
      ],
      [
        'срок',
        cells.find(
          d =>
            d.querySelector(':scope > span')?.textContent === 'Когда можно получить' &&
            /^Уточнить у продавца$/.test(d.querySelector(':scope > strong')?.textContent.trim() || '')
        )
      ],
      ['наличие', card.querySelector(':scope > .avail-v119[data-state="unknown"]')]
    ].filter(([, el]) => el && !own);
    const keep = new Set(found.length >= 2 ? found.map(([, el]) => el) : []);
    const rating = card.querySelector(':scope > [data-offer-rating]');
    if (
      rating &&
      /Пока без оценок/.test(rating.textContent) &&
      rating.nextElementSibling?.matches('.trust-chip-v151.tone-none')
    )
      keep.add(rating);
    for (const el of card.querySelectorAll('[data-hush-v158]')) if (!keep.has(el)) el.removeAttribute('data-hush-v158');
    for (const el of keep) if (!el.hasAttribute('data-hush-v158')) el.setAttribute('data-hush-v158', '');
    let ask = card.querySelector(':scope > [data-ask-v158]');
    if (found.length < 2) {
      ask?.remove();
      return;
    }
    const words = found.map(([w]) => w),
      text =
        'Уточни у продавца: ' +
        (words.length > 1 ? words.slice(0, -1).join(', ') + ' и ' + words[words.length - 1] : words[0]);
    if (!ask) {
      ask = document.createElement('p');
      ask.className = 'ask-v158';
      ask.dataset.askV158 = '';
      ask.innerHTML =
        '<span></span><button type="button" class="mini-link" data-action="offer-ask-v158">Спросить</button>';
      brief.after(ask);
    }
    ask.lastElementChild.dataset.offer = card.dataset.offerId || '';
    if (ask.firstElementChild.textContent !== text) ask.firstElementChild.textContent = text;
  }
  function collapseAll() {
    try {
      for (const card of document.querySelectorAll('.overlay.show #modal .detailed-offer[data-offer-id]'))
        collapseUnknown(card);
    } catch (e) {
      gimmiCore.report('collapse-unknown', 'price-unit-v122', e);
    }
  }
  gimmiCore.hooks.on('request:shown', ({ request }) => {
    const row = request && document.querySelector('#modal .request-price-v49');
    if (row) row.dataset.unitWishId = request.id;
    queue();
  }, { module: 'price-unit-v122' });
  let queued = false;
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      decorate();
      collapseAll();
    });
  };
  gimmiCore.dom.on(queue); // аудит, п. 090
  CORE.refresh = queue;
  queue();
})();
