/* ГИММИ 164.3 (аудит, п. 088): экраны «Сообщества» и соц-профиля — по требованию. Вход — заглушки в social-tools.js. */
function socialCard(item) {
  return `<article class="card social-post"><div class="row between"><button class="mini-link" data-on-click="openSocialProfile('${item.author_id}')">${esc(item.author_name)}</button><span class="small muted">${esc(new Date(item.created_at).toLocaleString('ru-RU'))}</span></div><h3>${esc(item.title)}</h3><p class="small muted">${esc(item.category || '')}${item.city ? ' · ' + esc(item.city) : ''}</p><p class="qa-text">${esc(item.body)}</p>${item.price != null ? `<p class="price">${money(item.price)}</p>` : ''}${item.media_path ? `<div data-social-media="${esc(item.media_path)}">Загрузка вложения…</div>` : ''}${item.kind === 'story' ? '<span class="chip">Stories · 24 часа</span>' : ''}<div class="workspace-actions"><button class="btn ghost" data-on-click="openSocialDiscussion('${item.kind === 'wish' ? 'wish' : 'post'}','${item.id}')">Реакции и обсуждение · ${Number(item.reactions) || 0}</button>${item.kind === 'wish' ? `<button class="btn ghost" data-on-click="growthOpenRequest('${item.id}')">Открыть желание</button>` : ''}${item.author_id === user?.id && item.kind !== 'wish' ? `<button class="btn gray" data-on-click="socialHidePost('${item.id}',this)">Удалить публикацию</button>` : ''}</div></article>`;
}
async function loadSocialMedia(host) {
  const actor = user?.id;
  await Promise.allSettled(
    [...host.querySelectorAll('[data-social-media]')].map(async target => {
      const path = target.dataset.socialMedia;
      const { data, error } = await db.storage.from('hochu-social-v27').createSignedUrl(path, 300);
      if (!target.isConnected || user?.id !== actor) return;
      if (error) {
        target.textContent = 'Вложение недоступно';
        return;
      }
      const video = /\.(mp4|webm)$/.test(path);
      target.innerHTML = video
        ? `<video controls playsinline preload="metadata" src="${esc(data.signedUrl)}"></video>`
        : `<img loading="lazy" src="${esc(data.signedUrl)}" alt="Вложение к публикации">`;
    })
  );
}
function socialFeedControls() {
  return `<div class="social-modes">${[
    ['all', 'Для тебя'],
    ['following', 'Подписки'],
    ['popular', 'Популярное'],
    ['stories', 'Stories']
  ]
    .map(
      ([value, label]) =>
        `<button class="btn ${socialFilter.mode === value ? '' : 'ghost'}" data-action="social-mode" data-mode="${value}">${label}</button>`
    )
    .join(
      ''
    )}</div><select class="field" data-action-change="social-category"><option value="">Все интересы</option>${categoryTree.map(([, name]) => `<option ${socialFilter.category === name ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select><div class="workspace-actions"><button class="btn" data-on-click="openSocialComposer('post')">Написать публикацию</button><button class="btn ghost" data-on-click="openSocialComposer('story')">Добавить Stories</button><button class="btn ghost" data-on-click="openSocialComposer('purchase')">Рассказать о покупке</button><button class="btn ghost" data-on-click="openCommunities()">Сообщества</button><button class="btn ghost" data-on-click="openSocialSettings()">Профиль и интересы</button></div>`;
}
/* Имя с суффиксом: глобальный loadSocialFeed оборачивает launch-v65.js (гостевой экран) — его нельзя переопределять. */
window.loadSocialFeedImplV164 = async function () {
  if (!requireAuth()) return;
  const actor = user.id,
    host = $('socialContent');
  if (!host) return;
  const sequence = (host.sequence || 0) + 1;
  host.sequence = sequence;
  host.innerHTML = '<p class="loader">Загрузка ленты…</p>';
  const f = { ...socialFilter };
  try {
    const data = await socialRpc('feed', f);
    if (!host.isConnected || user?.id !== actor || host.sequence !== sequence) return;
    host.innerHTML =
      socialFeedControls() +
      '<p class="small muted">Лента учитывает подписки, выбранные интересы, сообщества, реакции и свежесть. Реклама не повышает оценку публикации. В ней только добровольно включённые социальные профили.</p>' +
      data.items.map(socialCard).join('') +
      (data.items.length
        ? ''
        : '<p class="empty">Публикаций пока нет. Подпишись на участников или создай первую.</p>') +
      `<div class="row between"><button class="btn ghost" ${f.offset === 0 ? 'disabled' : ''} data-action="social-page" data-step="-20">← Назад</button><span class="small">Всего: ${Number(data.total)}</span><button class="btn ghost" ${f.offset + 20 >= data.total ? 'disabled' : ''} data-action="social-page" data-step="20">Дальше →</button></div>`;
    loadSocialMedia(host);
  } catch (e) {
    if (host.sequence === sequence && user?.id === actor)
      host.innerHTML = `<p class="notice">${esc(workspaceError(e))}</p>`;
  }
};
async function openSocialProfile(id) {
  setTimeout(() => gimmiCore.hooks.run('view:address', { name: 'social', value: id }), 0); // п. 401: адрес окна — ?social=
  const view = await growthView(
    'Социальный профиль',
    () => Promise.all([socialRpc('profile', { user_id: id }), socialRpc('feed', { author_id: id, offset: 0 })]),
    ([p, f]) =>
      `<h3>${esc(p.name)}</h3>${presenceMarkupV41(id)}<span class="chip">${{ buyer: 'Покупатель', seller: 'Продавец', expert: 'Эксперт · указано пользователем' }[p.persona] || 'Участник'}</span><button class="btn ghost" data-on-click="shareSocialProfile('${id}')">Поделиться профилем</button><p class="small muted">${esc(p.city || 'Город не указан')}</p><p class="qa-text">${esc(p.about || '')}</p><p>Подписчиков: ${Number(p.followers)}</p>${p.is_own ? '<button class="btn ghost" data-on-click="openSocialSettings()">Настройки профиля</button>' : `<button class="btn" data-on-click="socialDo(this,'follow_set',{user_id:'${id}',follow:${!p.following}},()=>openSocialProfile('${id}'))">${p.following ? 'Отписаться' : 'Подписаться'}</button>`}<h3>Публичные желания и публикации</h3>${f.items.map(socialCard).join('') || '<p class="empty">Публикаций нет</p>'}`
  );
  if (view) loadSocialMedia(view.host);
}
function openSocialSettings() {
  return growthView(
    'Социальный профиль и приватность',
    () => socialRpc('settings'),
    s =>
      `<p class="notice small">Включение профиля публикует имя, город, описание и выбранные тобой публикации для пользователей ГИММИ Личные сделки, контакты, чаты и список подписок не публикуются.</p><form data-on-submit="socialMutate(event,'settings_save',f=>({enabled:f.get('enabled')==='on',presence:f.get('presence')==='on',topics:f.getAll('topic'),persona:f.get('persona')}),()=>{toast('Настройки сохранены');openSocialSettings()})"><label class="growth-check"><input name="enabled" type="checkbox" ${s.enabled ? 'checked' : ''}> Включить социальный профиль</label><label class="growth-check"><input name="presence" type="checkbox" ${s.presence ? 'checked' : ''}> Показывать примерный статус активности</label><p class="small muted">Точное время последней активности отдельно настраивается в разделе «Связь и приватность». По умолчанию оно скрыто.</p><label class="fieldlabel">Роль, указанная мной</label><select class="field" name="persona">${[
        ['buyer', 'Покупатель'],
        ['seller', 'Продавец'],
        ['expert', 'Эксперт (без независимой проверки)']
      ]
        .map(([v, l]) => `<option value="${v}" ${s.persona === v ? 'selected' : ''}>${l}</option>`)
        .join(
          ''
        )}</select><h3>Мои интересы</h3><div class="workspace-categories">${categoryTree.map(([, name]) => `<label><input type="checkbox" name="topic" value="${esc(name)}" ${s.topics.includes(name) ? 'checked' : ''}> ${esc(name)}</label>`).join('')}</div>${growthAlert()}<button class="btn block" type="submit">Сохранить приватность</button></form><button class="btn ghost block" data-on-click="openSocialFollowing()">Мои подписки</button><button class="btn ghost block" data-on-click="openOwnSocialPosts()">Мои публикации и удаление</button>`
  );
}
function openSocialFollowing() {
  return growthView(
    'Мои подписки',
    () => socialRpc('following'),
    rows =>
      rows
        .map(
          p =>
            `<article class="card"><b>${p.available ? esc(p.name) : 'Профиль недоступен'}</b>${p.available ? `<button class="btn ghost" data-on-click="openSocialProfile('${p.target_id}')">Открыть</button>` : ''}<button class="btn gray" data-on-click="socialDo(this,'follow_set',{user_id:'${p.target_id}',follow:false},()=>openSocialFollowing())">Отписаться</button></article>`
        )
        .join('') || '<p class="empty">Подписок нет</p>'
  );
}
function openCommunities() {
  return growthView(
    'Сообщества по интересам',
    () => socialRpc('communities'),
    rows =>
      rows
        .map(
          c =>
            `<article class="card"><b>${esc(c.category)}</b><p class="small muted">Участников: ${Number(c.members)}</p><div class="row"><button class="btn ghost" data-c="${esc(c.category)}" data-on-click="socialDo(this,'community_set',{category:this.dataset.c,join:${!c.joined}},()=>openCommunities())">${c.joined ? 'Выйти' : 'Вступить'}</button><button class="btn ghost" data-c="${esc(c.category)}" data-action="social-community">Лента сообщества</button></div></article>`
        )
        .join('')
  );
}
function openSocialDiscussion(kind, id) {
  return growthView(
    'Реакции и комментарии',
    () => socialRpc('target', { kind, id }),
    s =>
      `<button class="btn ghost" data-on-click="openSocialProfile('${s.author_id}')">Профиль автора</button><div class="social-modes">${[
        ['want', 'Тоже хочу'],
        ['interesting', 'Интересно'],
        ['bought', 'Уже купил']
      ]
        .map(
          ([value, label]) =>
            `<button class="btn ${s.reaction === value ? '' : 'ghost'}" ${s.own ? 'disabled' : ''} data-on-click="socialDo(this,'react',{kind:'${kind}',id:'${id}',reaction:${s.reaction === value ? 'null' : `'${value}'`}},()=>openSocialDiscussion('${kind}','${id}'))">${label} · ${Number(s[value])}</button>`
        )
        .join(
          ''
        )}</div><p class="small muted">«Уже купил» — реакция пользователя, а не подтверждение сделки. Телефон и адрес обсуждай в личном чате.</p>${kind === 'wish' ? `<button class="btn ghost" data-on-click="createSimilarWish('${id}')">Создать собственное «Тоже хочу»</button>` : ''}<h3>Комментарии</h3>${s.comments.map(c => `<article class="card"><button class="mini-link" data-on-click="openSocialProfile('${c.author_id}')">${esc(c.name)}</button><p class="qa-text">${esc(c.body)}</p>${c.can_hide ? `<button class="mini-link" data-on-click="socialDo(this,'comment_hide',{id:'${c.id}'},()=>openSocialDiscussion('${kind}','${id}'))">Скрыть</button>` : ''}<button class="mini-link" data-on-click="openSocialReport('comment','${c.id}')">Пожаловаться</button></article>`).join('') || '<p class="empty">Пока без комментариев</p>'}<form data-on-submit="socialMutate(event,'comment_add',f=>({kind:'${kind}',id:'${id}',body:f.get('body')}),()=>openSocialDiscussion('${kind}','${id}'))">${growthField('Публичный комментарий', 'body', 'textarea', 'minlength="2" maxlength="1000" required')}${growthAlert()}<button type="submit" class="btn block">Опубликовать комментарий</button></form><button class="btn gray block" data-on-click="openSocialReport('${kind}','${id}')">Пожаловаться на публикацию</button>`
  );
}
async function createSimilarWish(id) {
  const actor = user?.id;
  try {
    let r = requests.find(x => x.id === id);
    if (!r) {
      await growthOpenRequest(id);
      r = requests.find(x => x.id === id);
    }
    if (user?.id === actor && r)
      openRequest({ title: r.title, category: r.category, city: r.city, budget: r.budget, description: '' });
  } catch (e) {
    toast(workspaceError(e));
  }
}
function openSocialComposer(kind = 'post') {
  return growthView(
    kind === 'story' ? 'Новая ГИММИ Stories' : kind === 'purchase' ? 'История моей покупки' : 'Новая публикация',
    () =>
      Promise.all([
        socialRpc('settings'),
        kind === 'purchase'
          ? growthRpc('archive', { role: 'buyer', status: 'completed', offset: 0 })
          : Promise.resolve({ items: [] })
      ]),
    ([s, a]) =>
      !s.enabled
        ? '<p class="notice">Сначала включи социальный профиль.</p><button class="btn" data-on-click="openSocialSettings()">Настроить профиль</button>'
        : `<form data-on-submit="submitSocialPost(event,'${kind}')"><select class="field" name="category" required><option value="">Сообщество</option>${categoryTree.map(([, name]) => `<option>${esc(name)}</option>`).join('')}</select>${kind === 'purchase' ? `<label class="fieldlabel">Моя завершённая покупка</label><select class="field" name="deal_id" required>${a.items.map(d => `<option value="${d.id}">${esc(d.title)}</option>`).join('')}</select><p class="small muted">Публикуется только твой текст. Цена и детали архива автоматически не раскрываются.</p>` : ''}${growthField('Текст публикации', 'body', 'textarea', 'minlength="4" maxlength="2000" required')}${growthField(kind === 'story' ? 'Фото или короткое видео' : 'Фото или видео (необязательно)', 'media', 'file', `accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" ${kind === 'story' ? 'required' : ''}`)}<p class="small muted">До 20 МБ. Рекомендуемое видео — до 30 секунд. Stories исчезают из ленты через 24 часа. Файл физически не удаляется автоматически.</p><label class="growth-check"><input type="checkbox" required> Публикую этот материал для пользователей ГИММИ Личных данных в нём нет.</label>${growthAlert()}<button class="btn block" type="submit">Опубликовать</button></form>`
  );
}
async function submitSocialPost(event, kind) {
  return workspaceAction(event, async (actor, form) => {
    const f = new FormData(form),
      file = form.elements.media.files[0];
    let media_path = null,
      posted = false;
    try {
      /* п. 562: фото в ленту уходит без места съёмки и данных телефона (files-v164.js); видео — как раньше */
      if (file && /^image\//.test(file.type)) media_path = (await (await gimmiCore.lazy('files-v164.js', () => window.gimmiFiles)).send('hochu-social-v27', actor + '/', file)).path;
      else if (file) {
        const ext = {
          'image/jpeg': 'jpg',
          'image/png': 'png',
          'image/webp': 'webp',
          'video/mp4': 'mp4',
          'video/webm': 'webm'
        }[file.type];
        if (!ext || file.size > 20971520) throw Error('Фото или видео до 20 МБ');
        media_path = actor + '/' + crypto.randomUUID() + '.' + ext;
        const { error } = await db.storage
          .from('hochu-social-v27')
          .upload(media_path, file, { contentType: file.type, upsert: false });
        if (error) throw error;
      }
      if (user?.id !== actor) return;
      await socialRpc('post_create', {
        kind,
        body: f.get('body'),
        category: f.get('category'),
        deal_id: f.get('deal_id'),
        media_path
      });
      posted = true;
      if (form.isConnected) {
        closeModal();
        navigate('social');
      }
    } finally {
      if (media_path && !posted) await db.storage.from('hochu-social-v27').remove([media_path]);
    }
  });
}
function socialHidePost(id, button) {
  if (!confirm('Убрать публикацию из ленты и удалить своё вложение?')) return;
  return workspaceBusy(button, async actor => {
    const result = await socialRpc('post_hide', { id });
    if (result.media_path?.startsWith(actor + '/'))
      await db.storage.from('hochu-social-v27').remove([result.media_path]);
    if (user?.id === actor) {
      closeModal();
      navigate('social');
    }
  });
}
function openSocialReport(kind, id) {
  modal({
    title: 'Жалоба на социальный контент',
    body: `<form data-workspace-private data-on-submit="socialMutate(event,'report',f=>({kind:'${kind}',id:'${id}',reason:f.get('reason')}),()=>{closeModal();toast('Жалоба отправлена')})">${growthField('Причина', 'reason', 'textarea', 'minlength="4" maxlength="500" required')}${growthAlert()}<button class="btn block" type="submit">Отправить модератору</button></form>`
  });
}
function openSocialModeration() {
  return growthView(
    'Жалобы на социальный контент',
    () => socialRpc('report_queue'),
    rows =>
      rows
        .map(
          r =>
            `<article class="card"><p class="qa-text">${esc(r.body || 'Контент недоступен')}</p><p>Жалоба: ${esc(r.reason)}</p><form data-on-submit="socialMutate(event,'report_resolve',f=>({id:'${r.id}',hide:f.get('hide')==='on',note:f.get('note')}),()=>openSocialModeration())"><label class="growth-check"><input type="checkbox" name="hide"> Скрыть контент</label>${growthField('Обоснование решения', 'note', 'textarea', 'minlength="10" maxlength="500" required')}${growthAlert()}<button class="btn block" type="submit">Рассмотреть</button></form></article>`
        )
        .join('') || '<p class="empty">Новых жалоб нет</p>'
  );
}

function openOwnSocialPosts() {
  return growthView(
    'Мои публикации',
    () => socialRpc('own_posts'),
    rows =>
      rows
        .map(
          p =>
            `<article class="card"><p class="qa-text">${esc(p.body)}</p><p class="small muted">${p.hidden ? 'Скрыта' : p.expires_at && new Date(p.expires_at) < new Date() ? 'Stories истекла' : 'Опубликована'}</p><button class="btn gray" data-on-click="socialHidePost('${p.id}',this)">Удалить публикацию и своё вложение</button></article>`
        )
        .join('') || '<p class="empty">Публикаций нет</p>'
  );
}
async function shareSocialProfile(id) {
  const u = new URL(location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('social', id);
  try {
    await navigator.clipboard.writeText(u.href);
    toast('Ссылка на профиль скопирована');
  } catch {
    gimmiCore.ask({ title: 'Ссылка на профиль', value: u.href, readonly: true, ok: 'Закрыть', cancel: null });
  }
}
window.socialScreensV164 = true;
/* 164.3.84 (п. 135): действия вместо встроенных обработчиков. */
gimmiCore.actions.on('social-mode', el => { socialFilter.mode = el.dataset.mode; socialFilter.offset = 0; loadSocialFeed(); });
gimmiCore.actions.on('social-category', el => { socialFilter.category = el.value; socialFilter.offset = 0; loadSocialFeed(); });
gimmiCore.actions.on('social-page', el => { socialFilter.offset = Math.max(0, socialFilter.offset + Number(el.dataset.step)); loadSocialFeed(); });
gimmiCore.actions.on('social-community', el => { socialFilter.category = el.dataset.c; socialFilter.offset = 0; closeModal(); navigate('social'); });
