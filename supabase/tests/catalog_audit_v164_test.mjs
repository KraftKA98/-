import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { noticeChanges } from '../../scripts/consent-revisions-v157.mjs';
const src = f => readFileSync(new URL('../../'+f,import.meta.url),'utf8');
const mb = src('seller-screens-v153.js');
const {codec,parseCatalogCSVImpl153:csv,normalizeCatalogRowsImpl153:normalize} = runInNewContext(mb.slice(mb.indexOf('const catalogImportCodecV164'),mb.indexOf('function openCatalogImportImpl153'))+'\n;({codec:catalogImportCodecV164,parseCatalogCSVImpl153,normalizeCatalogRowsImpl153})',{TextDecoder,URL,isKnownCategory:x=>x==='Электроника'});
const decode = bytes => codec.decode(bytes);
const sample='артикул;название;категория;бренд;цена;остаток;ссылка\nA1;Телефон;Электроника;;1500;5;https://example.invalid/a';
const cp = Buffer.from([...sample].map(c=>c.charCodeAt(0)<128?c.charCodeAt(0):c.charCodeAt(0)-0x410+0xc0));
assert.equal(decode(Buffer.from(sample)),sample);assert.equal(decode(cp),sample);
assert.equal(JSON.stringify(normalize(csv(decode(cp)))),JSON.stringify(normalize(csv(decode(Buffer.from(sample))))));
assert.throws(()=>normalize(csv('')),/Товаров в файле нет/);
assert.throws(()=>normalize(csv('another,column\n1,2')),/Товаров в файле нет/);
assert.throws(()=>normalize(csv(sample.replace('1500','bad'))),/Цена:/);
assert.throws(()=>normalize(csv(sample.replace(';5;',';;'))),/Остаток:/);
assert.equal(normalize(csv(sample))[0].title,'Телефон');
console.log('979 UTF-8/1251 CSV, decoding and field validation: 8 assertions passed');
const docs = JSON.parse(src('docs-src/docs.json')).docs;
assert.equal(noticeChanges().consent.revision,docs.find(d=>d.slug==='consent').revision);
assert.throws(()=>noticeChanges(docs.map(d=>d.slug==='consent'?{...d,revision:'2099-12-30'}:d)),/Нет описания изменений/);
assert.throws(()=>noticeChanges(docs.map(d=>d.slug==='consent'?{...d,noticeChanges:null}:d)),/Нет описания изменений/);
console.log('989 summary metadata revision guard: 3 assertions passed');
const ws=src('personal-tools.js'), storage=new Map(), reports=[], hooks=[], active='actor', ids=['10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000003'];
const groupKey='hochu_crowd_favorites_guest_v45', wishKey='hochu_favorites_guest';
const server = new Set([ids[0]]);
let undo;
const sandbox={
  localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  gimmiCore:{report:(...args)=>reports.push(args),plural:n=>String(n)},
  accountCurrentV29:s=>s===active,accountStampV29:()=>active,
  user:{id:active},favorites:new Set(),crowdSavedV45:new Set(),window:{},socialDraftTimer:null,clearTimeout:()=>{},$:()=>null,
  socialRpc:async(action,{id,saved}={})=>{if(action==='favorites')return [...server];if(id===ids[2])throw Error('offline');saved?server.add(id):server.delete(id);hooks.push(id)},
  syncCrowdFavoritesV45:async()=>[],
  crowdFavoritesRpcV45:async(action,{id})=>{if(id===ids[2])throw Error('offline');hooks.push(id)},
  includeRequestsV138:async()=>{},renderHomeFeed:()=>{},renderCatalog:()=>{},renderActivity:()=>{},paintCrowdFavoritesV45:()=>{},toast:()=>{},
  offerUndoV57:(_message,work)=>{undo=work},
  reportError:(...args)=>reports.push(args)
};
const api=runInNewContext(ws.slice(0,ws.indexOf('function socialBindDraft'))+'\n;gimmiFavoriteTransferV164',sandbox);
storage.set(groupKey,JSON.stringify(ids));const existing=new Set([ids[0]]);
const added=await api.mergeGroups(existing,active);
assert.deepEqual([...added],[ids[1]]);assert.deepEqual([...existing],ids.slice(0,2));assert.deepEqual(JSON.parse(storage.get(groupKey)),[ids[2]]);assert.equal(reports.length,1);
assert.deepEqual([...(await api.mergeGroups(existing,'stale'))],[]);assert.equal(hooks.length,1);
storage.set(wishKey,JSON.stringify(ids));
await api.sync();
assert.deepEqual([...server],ids.slice(0,2));
assert.deepEqual(JSON.parse(storage.get(wishKey)),[ids[2]]);
assert.equal(typeof undo,'function');await undo();
assert.deepEqual([...server],[ids[0]]);assert.deepEqual(JSON.parse(storage.get(wishKey)),[ids[2],ids[1]]);
console.log('973 transfer deduplication / offline / stale actor / undo: 11 assertions passed');
