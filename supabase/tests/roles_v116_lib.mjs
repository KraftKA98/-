import { execFileSync } from 'node:child_process';
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_full' };
export const q = t => "'" + String(t).replace(/'/g, "''") + "'";
export const admin = sql => execFileSync('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const as = uid => uid ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid, role: 'authenticated' }))}, false);` : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
// Выполнить SQL от имени роли. Возвращает {ok, out} или {ok:false, err}.
export function run(uid, sql) {
  try { const out = execFileSync('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', `${as(uid)} ${sql};`], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim().split('\n').slice(1).join('\n'); return { ok: true, out }; }
  catch (e) { return { ok: false, err: String(e.stderr || e).replace(/^.*?ERROR:\s*/s, '').split('\n')[0] }; }
}
export const mkUser = name => { const id = admin(`insert into auth.users (email) values (${q(name + '-' + Date.now() + Math.random() + '@test.local')}) returning id`); admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + name)}, 'Екатеринбург') on conflict (id) do nothing`); return id; };
