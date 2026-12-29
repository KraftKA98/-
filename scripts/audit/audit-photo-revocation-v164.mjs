// Аудит 16 (AUDIT-115): проверка текущего правила доступа и модели публичных ссылок.
// Запуск из корня: node scripts/audit-photo-revocation-v164.mjs [--strict]
// Только синтетические записи в PGlite (память), никаких запросов к рабочему проекту.
// --strict: код 2, если архитектура постоянной публичной ссылки остаётся открытой.
// Это не HTTP-тест Storage/CDN; финальный сценарий см. docs/wish-photo-revocation-v164.md.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const root = process.cwd();
const read = path => readFileSync(join(root, path), 'utf8');
const ref = read('supabase/tests/ci/reference-data.sql');
const match = ref.match(/insert into "storage"\."buckets"[^\n]*?\$ref\$(\[.*?\])\$ref\$/);
assert(match, 'Не удалось прочитать fixture корзин; проверь формат справочника стенда.');
const bucket = JSON.parse(match[1]).find(row => row.id === 'hochu-request-images');
assert(bucket, 'Корзина фото желаний отсутствует в справочнике.');
const migrations = readdirSync(join(root, 'supabase/migrations')).filter(f => f.endsWith('.sql')).sort();
let source;
for (const file of migrations) {
  const sql = read('supabase/migrations/' + file);
  const fn = sql.match(/create or replace function public\.gimmi_request_file_readable\(p_name text\)[\s\S]*?\$\$;/i)?.[0];
  if (fn) source = fn;
}
assert(source, 'Не найдено определение gimmi_request_file_readable; обнови проверку.');
// Текущие потребители постоянного адреса; не ищем и не открываем настоящие фото.
const directPath = '/storage/v1/object/public/hochu-request-images/';
const direct = ['photos-v70.js', 'wish-early-v164.js'].filter(file => read(file).includes(directPath));
const pg = new PGlite();
const buyer = '00000000-0000-4000-8000-000000000001';
const wish = '00000000-0000-4000-8000-000000000002';
const seller = '00000000-0000-4000-8000-000000000003';
const object = buyer + '/' + wish + '/audit-example.webp';
let checks = 0;
const eq = (actual, expected, what) => { assert.equal(actual, expected, what); checks++; console.log('OK: ' + what); };
const viewer = async uid => pg.query("select set_config('app.audit_uid', $1, false)", [uid]);
const allowed = async () => (await pg.query('select public.gimmi_request_file_readable($1) as allowed', [object])).rows[0].allowed;
const set = async change => pg.query('update public.requests set ' + change + ' where id=$1', [wish]);
try {
  await pg.exec(`
    create schema auth;
    create schema hochu_deletion_private;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('app.audit_uid', true), '')::uuid
    $$;
    create function hochu_deletion_private.allowed() returns boolean language sql stable as $$ select true $$;
    create table public.requests (
      id uuid primary key, buyer_id uuid, status text, is_hidden boolean,
      image_paths text[], expires_at timestamptz, expired_at timestamptz
    );
  ` + source);
  await pg.query("insert into public.requests values ($1,$2,'open',false,array[$3],now()+interval '1 day',null)", [wish,buyer,object]);
  await viewer('');
  eq(await allowed(), true, 'Гость может получить разрешённое фото открытого желания.');
  await viewer(seller);
  eq(await allowed(), true, 'Вошедший продавец может получить разрешённое фото.');
  await set('is_hidden=true');
  await viewer('');
  eq(await allowed(), false, 'После скрытия правило чтения запрещает гостю новую ссылку.');
  await viewer(seller);
  eq(await allowed(), false, 'После скрытия сторонний пользователь теряет право чтения.');
  await viewer(buyer);
  eq(await allowed(), true, 'Автор не теряет фото скрытого желания.');
  // Открытый URL Storage обходит RLS; файл может физически сохраняться для истории.
  // Модель соответствует документации Storage access-control; не результат HTTP-запроса.
  const modelPublicRead = bucket.public === true;
  await viewer('');
  if (modelPublicRead && direct.length)
    console.log('BLOCKER: в fixture public=true; при сохранённом объекте старый public URL доступен по модели Storage независимо от RLS.');
  await set("is_hidden=false,status='closed'");
  eq(await allowed(), false, 'После закрытия гость не получает новое разрешение.');
  await viewer(buyer);
  eq(await allowed(), true, 'После закрытия фото остаётся доступно автору.');
  await set("status='open',expires_at=now()-interval '1 minute',expired_at=now()-interval '1 minute'");
  await viewer('');
  eq(await allowed(), false, 'После истечения срока гость не получает новое разрешение.');
  await viewer(buyer);
  eq(await allowed(), true, 'Автор сохраняет доступ к фото истёкшего желания.');
  await set("expires_at=now()+interval '1 day',expired_at=null,image_paths='{}'::text[]");
  await viewer('');
  eq(await allowed(), false, 'После удаления ссылки на фото из желания гость не получает новую ссылку.');
  await viewer(seller);
  eq(await allowed(), false, 'После удаления ссылки сторонний продавец не получает разрешение.');
  // Целевая схема: закрытая корзина + шлюз проверяет право при каждом запросе.
  // Ни старый public URL, ни сохранённый клиентом URL шлюза не дают обхода.
  await set("image_paths=array['" + object + "'],is_hidden=false");
  await viewer('');
  eq(await allowed(), true, 'Целевая модель: запрос гостя к шлюзу при открытом желании разрешён.');
  await set('is_hidden=true');
  eq(await allowed(), false, 'Целевая модель: сохранённый URL шлюза после скрытия не проходит текущую проверку.');
  console.log('Проверок SQL/модели: ' + checks);
  console.log('fixture public=' + bucket.public + '; постоянный адрес используется в: ' + (direct.join(', ') || 'не найден'));
  console.log('Открытый bucket / CDN / фактические HTTP-ответы на рабочем сервере НЕ проверялись.');
  if (process.argv.includes('--strict') && (modelPublicRead || direct.length)) process.exitCode = 2;
} finally {
  await pg.close();
}
