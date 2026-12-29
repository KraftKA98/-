import { readdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const dir = new URL('../migrations/', import.meta.url);
for (const name of readdirSync(dir).filter(n=>n.endsWith('.sql') && n > '20270130153100_gimmi_runtime_addresses.sql')) {
  const sql=readFileSync(new URL(name,dir),'utf8');
  assert(!/https:\/\/(?:kraftka98\.github\.io|xn--c1akap\.xn--p1ai|vpgzqrwjttyasympoxjm\.supabase\.co)\b/i.test(sql), 'Fixed endpoint in new migration: '+name);
}
console.log('New migrations use runtime endpoint settings');
