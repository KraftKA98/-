// ГИММИ 164.3.79 (аудит, пп. 113 и 142): права клиентов на серверные функции = то, что вызывает сайт.
//  1) функция public, доступная гостю или вошедшему, либо упоминается в коде сайта, серверных функций или заданий, либо записана ниже с причиной;
//  2) у каждой функции, доступной гостю, есть назначение в docs/guest-functions.md, и лишних строк там нет.
// Запуск: STAND_DB=<база> node supabase/tests/client_rpc_v164_test.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_ci' };
const sql = text => execFileSync('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', text], { env, encoding: 'utf8' }).trim().split('\n').filter(Boolean);

/* Сайт их не называет, но право нужно: правила доступа к таблицам и файлам и функции с правами вызывающего. */
const REASONS = {
  gimmi_photo_hidden: 'правило доступа к скрытому модератором фото', gimmi_moderation_photo: 'правило доступа модератора к фото разбираемого материала',
  gimi_photo_marked_v147: 'правило доступа к отметкам фото', gimmi_photo_flagged_v156: 'правило доступа к отметкам фото',
  gimmi_demand_doc_access_v151: 'правило доступа к документам сделки', gimmi_offer_visible_v151: 'правило видимости предложений',
  gimmi_offered_v158: 'правило видимости предложений', gimmi_request_file_readable: 'правило доступа к фото желаний', gimmi_avatar_readable: 'правило доступа к фото профиля',
  gimmi_wish_search: 'каталог (права вызывающего): поиск по индексу', gimmi_wish_total: 'каталог (права вызывающего): общее число желаний',
  gimmi_photo_slot: 'правило вставки фото в хранилище: вид имени и число файлов',
  hochu_account_active_v10: 'правила записи: аккаунт не ограничен', hochu_can_post_v10: 'правила записи: можно публиковать',
  gimi_product_match_v138: 'каталог (права вызывающего)', gimmi_due_v149: 'каталог (права вызывающего)', gimmi_match_v149: 'каталог (права вызывающего)',
  gimmi_match_ready: 'каталог (права вызывающего)', gimmi_words_v149: 'каталог (права вызывающего)', gimmi_priority_v153: 'каталог (права вызывающего)', gimmi_offer_counts_v158: 'каталог (права вызывающего)',
  // П. 982: старая опубликованная сборка и совместимый откат ещё используют список запретов.
  gimmi_seo_hidden_v157: 'совместимость со старой сборкой и откатом п. 982 (новый сайт использует список разрешённых)',
  gimmi_corp_catalog_mark: 'каталог (права вызывающего): публичный признак заказа компании', gimmi_request_owner: 'каталог (права вызывающего)', gimmi_request_on_review_v151: 'изменение желания (права вызывающего)'
};
let failed = 0;
const check = (name, bad) => { if (bad.length) failed++; console.log((bad.length ? 'FAIL ' : 'ok   ') + name + (bad.length ? ': ' + bad.join(', ') : '')); };

const files = ['.', 'scripts', 'scripts/ci', '.github/workflows'].flatMap(d => readdirSync(ROOT + d, { withFileTypes: true }).filter(f => f.isFile()).map(f => d + '/' + f.name))
  .concat(readdirSync(ROOT + 'supabase/functions', { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => (f.parentPath || f.path).slice(ROOT.length) + '/' + f.name))
  .filter(f => /\.(js|mjs|cjs|ts|html|yml)$/.test(f) && !/^\.\/(bundle-|index\.html)/.test(f));
const words = new Set(files.flatMap(f => readFileSync(ROOT + f, 'utf8').match(/\b(?:gimi|gimmi|hochu)_[a-z0-9_]+/g) || []));
// Проверка здоровья вынесена из YAML в Python. Учитываем только буквальные вызовы rpc(), не комментарии и не имена из тестов.
for (const [,name] of readFileSync(ROOT+'scripts/ci/gimmi-health-v149.py','utf8').matchAll(/\brpc\(\s*['"]((?:gimi|gimmi|hochu)_[a-z0-9_]+)['"]\s*[,) ]/g)) words.add(name);

const open = sql(`select distinct p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prorettype <> 'trigger'::regtype
  and p.proname ~ '^(gimi|gimmi|hochu)_' and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')) order by 1`);
check(`клиенту доступны только функции, которые вызывает сайт (${open.length})`, open.filter(f => !words.has(f) && !REASONS[f]));
check('в списке причин нет лишнего', Object.keys(REASONS).filter(f => !open.includes(f) || words.has(f)));

const guest = sql(`select distinct p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prorettype <> 'trigger'::regtype
  and p.proname ~ '^(gimi|gimmi|hochu)_' and has_function_privilege('anon', p.oid, 'execute') order by 1`);
const doc = [...readFileSync(ROOT + 'docs/guest-functions.md', 'utf8').matchAll(/^\| `([a-z0-9_]+)` \| (.{15,}?) \|/gm)].map(m => m[1]);
check(`у каждой гостевой функции записано назначение (${guest.length})`, guest.filter(f => !doc.includes(f)));
check('в перечне гостевых функций нет лишних строк', doc.filter(f => !guest.includes(f)));
process.exit(failed ? 1 : 0);
