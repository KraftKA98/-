// Сверка полной синтетической базы после pg_dump/pg_restore и после контролируемых подмен объектов.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const db = process.env.STAND_DB || 'gimi_ci';
assert(/^[a-z][a-z0-9_]*$/.test(db));
assert(['127.0.0.1','localhost','::1'].includes(process.env.PGHOST || '127.0.0.1'), 'Только локальный стенд');
for(const key of ['PGHOSTADDR','PGSERVICE','PGSERVICEFILE']) assert(!process.env[key], 'Локальный тест: не задавать '+key);
const env = {...process.env, PGHOST:process.env.PGHOST || '127.0.0.1'};
const run = (cmd,args,opts={}) => spawnSync(cmd,args,{encoding:'utf8',env,maxBuffer:16*1024*1024,...opts});
function must(cmd,args,opts={}) {
  const r=run(cmd,args,opts); assert.equal(r.status,0,`${cmd} завершился с ошибкой: ${r.stderr}`); return r.stdout;
}
const sql=(name,query)=>must('psql',['-XAt','-v','ON_ERROR_STOP=1','-d',name,'-c',query]);
// Тесты должны запускаться только на БД, построенной make-stand.sh (функция stand-tools отсутствует в production).
assert.equal(sql(db,"select to_regprocedure('public.stand_select_offer(uuid,numeric,text)') is not null").trim(),'t','Требуется синтетический тестовый стенд');
assert.match(sql(db,'show server_version').trim(),/^17\./);
const target='gimi_move_rehearsal_'+process.pid;
const scratch=mkdtempSync(join(tmpdir(),'gimmi-move-full-'));
const srcFiles=join(scratch,'source'), dstFiles=join(scratch,'restored');
mkdirSync(srcFiles); mkdirSync(dstFiles); writeFileSync(join(srcFiles,'пример'), 'синтетический файл'); copyFileSync(join(srcFiles,'пример'),join(dstFiles,'пример'));
const compare=()=>run('scripts/move-compare-v164.sh',[db,target,srcFiles,dstFiles]);
const clean=()=>{ const r=compare(); assert.equal(r.status,0,r.stderr); assert.match(r.stdout,/Сверка пройдена/); return r.stdout; };
const manifest=name=>must('psql',['-XAt','-v','ON_ERROR_STOP=1','-d',name,'-f','scripts/move-manifest-v164.sql']);
const tamper=(name,cmd,undo,expected)=>{
  sql(target,cmd);
  const m=manifest(target); assert.notEqual(m,baseManifest,`не замечено: ${name}`);
  if(expected) assert(m.split('\n').filter(l=>l.startsWith(expected)).join('\n')!==baseManifest.split('\n').filter(l=>l.startsWith(expected)).join('\n'),`не то различие: ${name}`);
  sql(target,undo); assert.equal(manifest(target),baseManifest,`не восстановлено: ${name}`);
  console.log('ok: обнаружено отличие — '+name);
};
let baseManifest;
const fixture=`create schema gimmi_move_fixture;
create extension btree_gin with schema gimmi_move_fixture;
create type gimmi_move_fixture.state as enum('new','done');
create table gimmi_move_fixture.rows(id int primary key, removed int, state gimmi_move_fixture.state);
alter table gimmi_move_fixture.rows drop column removed;
insert into gimmi_move_fixture.rows values(1,'new');
grant select on gimmi_move_fixture.rows to authenticated;
grant all on gimmi_move_fixture.rows to postgres;
alter table gimmi_move_fixture.rows enable row level security;
create policy read_fixture on gimmi_move_fixture.rows for select using(true);
create function gimmi_move_fixture.touch() returns trigger language plpgsql as $$begin return new; end$$;
create trigger fixture_touch before update on gimmi_move_fixture.rows for each row execute function gimmi_move_fixture.touch();
create view gimmi_move_fixture.read_rows with (security_invoker=true) as select * from gimmi_move_fixture.rows;
create function gimmi_move_fixture.event() returns event_trigger language plpgsql as $$begin return; end$$;
create event trigger gimmi_move_fixture_event on ddl_command_end execute function gimmi_move_fixture.event();
do $$begin if not exists(select from pg_publication where pubname='supabase_realtime') then execute 'create publication supabase_realtime'; end if; end$$;
alter publication supabase_realtime add table gimmi_move_fixture.rows;
do $$begin if not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='hochu_direct_chats_v237') then alter publication supabase_realtime add table public.hochu_direct_chats_v237; end if; end$$;`;
try {
  sql(db,fixture);
  const start=Date.now();
  must('pg_dump',['-Fc','-d',db,'-f',join(scratch,'full.dump')]);
  must('createdb',['--template=template0',target]);
  must('pg_restore',['-e','-d',target,join(scratch,'full.dump')]);
  const roleSettings=must('scripts/role-settings-v164.sh',['sql',db]);
  must('psql',['-X','-v','ON_ERROR_STOP=1','-d',target],{input:roleSettings});
  // make-stand.sh устанавливает search_path всей БД. pg_restore без -C не переносит его в БД с новым именем.
  const path=sql(db,"select quote_literal(current_setting('search_path'))").trim();
  sql(target,`do $$begin perform set_config('search_path',${path},true); execute format('alter database %I set search_path from current',current_database()); end$$`);
  // Функции, таблицы и строки всех миграций, а не только фикстура.
  baseManifest=manifest(db); assert.equal(manifest(target),baseManifest);
  const report=clean(); console.log(report.trim());
  console.log(`Полная синтетическая репетиция (выгрузка, восстановление, сверка): ${Math.ceil((Date.now()-start)/1000)} с`);
  tamper('право на чтение','revoke select on gimmi_move_fixture.rows from authenticated','grant select on gimmi_move_fixture.rows to authenticated','table|gimmi_move_fixture.rows|');
  tamper('политика','drop policy read_fixture on gimmi_move_fixture.rows','create policy read_fixture on gimmi_move_fixture.rows for select using(true)','policy|gimmi_move_fixture.rows.read_fixture|');
  tamper('триггер','drop trigger fixture_touch on gimmi_move_fixture.rows','create trigger fixture_touch before update on gimmi_move_fixture.rows for each row execute function gimmi_move_fixture.touch()','trigger|gimmi_move_fixture.rows.fixture_touch|');
  tamper('публикация чатов','alter publication supabase_realtime drop table public.hochu_direct_chats_v237','alter publication supabase_realtime add table public.hochu_direct_chats_v237','publication-table|supabase_realtime.public.hochu_direct_chats_v237|');
  tamper('публикация целиком','drop publication supabase_realtime','create publication supabase_realtime for table gimmi_move_fixture.rows,public.hochu_direct_chats_v237','publication|supabase_realtime|');
  tamper('расширение','drop extension btree_gin','create extension btree_gin with schema gimmi_move_fixture','extension|btree_gin|');
  tamper('режим репликации','alter table gimmi_move_fixture.rows replica identity full','alter table gimmi_move_fixture.rows replica identity default','table|gimmi_move_fixture.rows|');
  tamper('security_invoker','alter view gimmi_move_fixture.read_rows reset (security_invoker)','alter view gimmi_move_fixture.read_rows set (security_invoker=true)','table|gimmi_move_fixture.read_rows|');
  tamper('событийный триггер','drop event trigger gimmi_move_fixture_event','create event trigger gimmi_move_fixture_event on ddl_command_end execute function gimmi_move_fixture.event()','event-trigger|gimmi_move_fixture_event|');
  // Добавленное значение enum необратимо без пересоздания типа; проверка последняя на одноразовой БД.
  sql(target,"alter type gimmi_move_fixture.state add value 'extra'");
  assert.notEqual(manifest(target),baseManifest); assert.notEqual(manifest(target).split('\n').find(l=>l.startsWith('type|gimmi_move_fixture.state|')),baseManifest.split('\n').find(l=>l.startsWith('type|gimmi_move_fixture.state|')));
  const failed=compare(); assert.equal(failed.status,1,failed.stderr); assert.match(failed.stderr,/type\|gimmi_move_fixture\.state\|/);
  console.log('ok: обнаружено отличие — допустимое значение enum; полной сверке запрещено продолжать');
} finally {
  run('dropdb',['--if-exists',target]); rmSync(scratch,{recursive:true,force:true});
}
