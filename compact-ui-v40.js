const sectionsV40 = [
  // Аудит 116, п. 693: второе — имя значка из набора, те же рисунки, что в нижнем меню.
  ['home', 'home', 'Главная'],
  ['catalog', 'grid', 'Каталог'],
  ['social', 'people', 'Лента и сообщества'],
  ['crowd', 'bag', 'Совместные покупки'],
  ['activity', 'heart', 'Мои дела'],
  ['inbox', 'chat', 'Чаты'],
  ['profile', 'user', 'Профиль']
];
function openSectionsV40() {
  modal({
    title: 'Все разделы',
    body: `<div class="sections-grid-v40">${sectionsV40.map(([id, icon, label]) => `<button class="btn ${mode === id ? '' : 'ghost'}" ${mode === id ? 'aria-current="page"' : ''} data-icon="${icon}" data-on-click="closeModal();navigate('${id}')">${label}</button>`).join('')}</div>`
  });
}
async function phoneRpcV39(action, data = {}) {
  const { data: result, error } = await db.rpc('hochu_phone_v39', { p_action: action, p_data: data });
  if (error) throw error;
  return result;
}
function callToolsV38(kind, id) {
  return `<button type="button" class="btn ghost block" data-action="call-history" data-kind="${kind}" data-id="${id}">${uiIcon('phone')}История звонков</button><button type="button" class="btn ghost block" data-on-click="openCommunicationV40()">Связь и приватность</button>`;
}
/* Аудит 116, п. 690: «Связь и приватность» — те же строки, слова и сохранение, что в «Настройках» (settings-v164.js, по требованию). */
function openCommunicationV40() {
  if (!requireAuth()) return;
  modal({ title: 'Связь и приватность', body: '<section class="g-set" data-workspace-private data-contacts-v165><p class="loader" role="status">Загружаем настройки…</p></section>' });
  const host = document.querySelector('#modal [data-contacts-v165]');
  gimmiCore.lazy('settings-v164.js', () => window.gimmiSettings).then(
    list => host.isConnected && list.contacts(host),
    e => {
      gimmiCore.report('contacts', 'compact-ui-v40', e);
      host.innerHTML = '<p role="alert">Настройки не загрузились. Проверь интернет.</p><button class="btn ghost" data-on-click="openCommunicationV40()">Повторить загрузку</button>';
    }
  );
}
