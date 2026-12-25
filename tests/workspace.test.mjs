import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import express from 'express';
import { ArchiveStore } from '../server/database.js';
import { workspace } from '../server/workspace.js';
import { loadArchiveData } from '../lib/archive-data.mjs';

const data = await loadArchiveData();
const all = {source:'', from:1800, to:2199, q:'', page:1};
test('SQLite survives restarts, ignores new seeds and preserves legacy studies', async t => {
  const folder = await mkdtemp(join(tmpdir(),'kiruna-db-'));
  const path = join(folder,'test.sqlite');
  let store = new ArchiveStore(path,data);
  t.after(async () => {
    store.db.close();
    await rm(folder,{recursive:true,force:true});
  });
  assert.deepEqual(store.snapshot(),data);
  assert.equal(store.catalog(all).total,data.inside.EVENTS.length+data.outside.DOCS.length);
  assert.equal(store.catalog({...all,q:"' OR 1=1 --"}).total,0);
  assert.equal(store.catalog({...all,source:'outside'}).total,data.outside.DOCS.length);
  assert.equal(store.db.prepare("SELECT name FROM sqlite_master WHERE name='saved_studies'").get(),undefined);
  store.db.exec("CREATE TABLE saved_studies(id INTEGER PRIMARY KEY, summary TEXT); INSERT INTO saved_studies VALUES(1,'legacy')");
  store.db.prepare("UPDATE archive_records SET title=? WHERE source='inside' AND id=?")
    .run("Revised title",data.inside.EVENTS[0].id);
  store.db.close();
  store = await ArchiveStore.open(path,()=>assert.fail("seed was loaded on restart"));
  assert.equal(store.snapshot().inside.EVENTS[0].title,'Revised title');
  assert.equal(store.catalog({...all,q:'REVISED TITLE'}).total,1);
  assert.equal(store.db.prepare('SELECT summary FROM saved_studies WHERE id=1').get().summary,'legacy');
  store.db.exec('DELETE FROM archive_records');
  store.db.close();
  store = new ArchiveStore(path,data);
  assert.equal(store.catalog(all).total,0);
  assert.deepEqual(store.snapshot().discourse,data.discourse);
});

test('legacy metadata migration keeps existing rows, seed failure rolls back', async t=>{
  const folder=await mkdtemp(join(tmpdir(),'kiruna-db-'));
  const file=join(folder,'test.sqlite');
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const duplicate=structuredClone(data);
  duplicate.inside.EVENTS.push(duplicate.inside.EVENTS[0]);
  assert.throws(()=>new ArchiveStore(file,duplicate),/UNIQUE/);
  const old=new ArchiveStore(file,data);
  old.db.exec("DROP TABLE archive_state; DELETE FROM archive_records WHERE source='outside'");
  old.db.close();
  const migrated=await ArchiveStore.open(file);
  assert.equal(migrated.snapshot().outside.DOCS.length,0);
  assert.deepEqual(migrated.snapshot().inside,data.inside);
  migrated.db.close();
});

async function serve(t, app) {
  const server = app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => server.close());
  return 'http://127.0.0.1:' + server.address().port;
}
const headers = {'X-Kiruna-Workspace':'1','Content-Type':'application/octet-stream'};
const upload = {method:'POST',headers,body:'text\nhello'};
test('Standard mode supports search without Python and has no study history', async t => {
  const store = new ArchiveStore(':memory:',data);
  t.after(() => store.db.close());
  const base = await serve(t,express().use(workspace(store,'')));
  assert.deepEqual(await fetch(base+'/status').then(r=>r.json()),{research:false});
  assert.equal((await fetch(base+'/analyze?fmt=csv',upload)).status,503);
  for (const q of ['from=2010&to=1900','year=1799','year=2200','year=1900&year=1901','year=1900&from=1900','source=invalid','page=0','q=x&q=y']) {
    assert.equal((await fetch(base+'/records?'+q)).status,400);
  }
  const page = await fetch(base+'/records?source=inside&page=2').then(r=>r.json());
  assert.equal(page.total,data.inside.EVENTS.length);
  assert.equal(page.page,2);
  const year = data.inside.EVENTS[0].year;
  const single = await fetch(base+'/records?source=inside&year='+year).then(r=>r.json());
  assert.equal(single.total,data.inside.EVENTS.filter(r=>r.year===year).length);
  assert.ok(single.rows.every(r=>r.year===year && r.source==='inside'));
  const range = await fetch(base+'/records?source=inside&from='+year+'&to='+year).then(r=>r.json());
  assert.deepEqual(single,range);
  assert.equal((await fetch(base+'/studies')).status,404);
});

test('Research returns results without caching, saving or exposing legacy studies', async t => {
  const store = new ArchiveStore(':memory:',data);
  t.after(() => store.db.close());
  const worker = express().use(express.raw());
  worker.get('/health',(_req,res)=>res.json({ok:true}));
  worker.post('/analyze',(req,res)=>{
    if (req.body.toString() !== upload.body || req.query.title) return res.sendStatus(400);
    res.json(req.query.column ? {summary:{total:1},rows:[{row:2}]} : {headers:['text'],total:1});
  });
  const workerUrl = await serve(t,worker);
  const base = await serve(t,express().use(workspace(store,workerUrl)));
  assert.equal((await fetch(base+'/status').then(r=>r.json())).research,true);
  const url = base+'/analyze?fmt=csv';
  assert.equal((await fetch(url,{...upload,headers:{}})).status,403);
  const before = store.db.prepare('SELECT total_changes() AS n').get().n;
  const inspect = await fetch(url, upload);
  assert.equal(inspect.headers.get('cache-control'),'no-store');
  assert.deepEqual(await inspect.json(),{headers:['text'],total:1});
  for (const [path,options] of [
    [url+'&column=text&title=foo',upload],
    [url,{...upload, headers:{...headers,'X-Kiruna-Column':'text'}}]
  ]) {
    const response = await fetch(path,options);
    assert.equal(response.status,200);
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.deepEqual(await response.json(),{summary:{total:1},rows:[{row:2}]});
  }
  assert.equal((await fetch(url,{...upload,headers:{...headers,'X-Kiruna-Column':'%'}})).status,400);
  assert.equal((await fetch(base+'/studies')).status,404);
  assert.equal((await fetch(base+'/studies/1',{method:'DELETE',headers})).status,404);
  assert.equal(store.db.prepare('SELECT total_changes() AS n').get().n,before);
});

test('catalogue suggestions match the complete index, including partial years and collections', async t => {
  const {readFile} = await import('node:fs/promises');
  const {transpile, ModuleKind, ScriptTarget} = await import('typescript');
  const source = await readFile(new URL('../src/workspace/suggestions.ts', import.meta.url),'utf8');
  const js = transpile(source, {target: ScriptTarget.ES2022, module: ModuleKind.ESNext});
  const {suggestions} = await import('data:text/javascript,' + encodeURIComponent(js));
  const store = new ArchiveStore(':memory:',data);
  t.after(() => store.db.close());
  const base = await serve(t,express().use(workspace(store,'')));
  const index = await fetch(base+'/suggestions').then(r=>r.json());
  assert.equal(index.length,store.catalog(all).total);
  const suggest = (q='', year='', source='') => suggestions(index,{q,year,source});
  assert.deepEqual(suggest(), {titles:[],years:[]});
  assert.deepEqual(suggest('unknown-no-such-title','202'), {titles:[],years:[]});
  const {titles} = suggest('  lKaB ');
  assert.ok(titles[0].title.toLowerCase().startsWith('lkab'));
  assert.ok(titles.length <= 8);
  assert.ok(titles.some(row=>!row.title.toLowerCase().includes('lkab')));
  const years = suggest('', '202').years;
  assert.ok(years.length>1);
  assert.equal(new Set(years.map(row=>row.year)).size,years.length);
  assert.equal(years.reduce((sum,row)=>sum+row.count,0),store.catalog({...all,from:2020,to:2029}).total);
  for (const {year,count} of years) {
    assert.equal(count,store.catalog({...all,from:year,to:year}).total);
  }
  const filtered = suggest('church','202','outside');
  assert.ok(filtered.titles.length);
  assert.ok(filtered.titles.every(row=>row.source==='outside' && String(row.year).startsWith('202')));
  assert.equal(filtered.years.reduce((sum,row)=>sum+row.count,0),
    store.catalog({...all,q:'church',from:2020,to:2029,source:'outside'}).total);
});

test('Archive and Workplace keep independent positions and reject unrelated return URLs', async t => {
  const {savePosition,readPosition} = await import('../src/visit-position.ts');
  const storage = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  t.after(() => {
    if(original) Object.defineProperty(globalThis,'sessionStorage',original);
    else delete globalThis.sessionStorage;
  });
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
    setItem:(key,value)=>storage.set(key,value),getItem:key=>storage.get(key)
  }});
  assert.equal(readPosition('archive'),undefined);
  savePosition('archive','/discourse/reddit/replies?compare=keywords',1588);
  savePosition('workplace','analysis',532);
  assert.deepEqual(readPosition('archive'),{path:'/discourse/reddit/replies?compare=keywords',top:1588});
  savePosition('archive','/map?type=urban',257,[67.856,20.31,15]);
  assert.deepEqual(readPosition('archive'),{path:'/map?type=urban',top:257,camera:[67.856,20.31,15]});
  assert.deepEqual(readPosition('workplace'),{path:'analysis',top:532});
  for (const path of ['//example.org','https://example.org','javascript:alert(1)','/workplace','/api/workspace']) {
    savePosition('archive',path,0);
    assert.equal(readPosition('archive'),undefined);
  }
  Object.defineProperty(globalThis,'sessionStorage',{get(){throw new Error('Storage disabled');}});
  assert.doesNotThrow(()=>savePosition('archive','/',0));
  assert.equal(readPosition('archive'),undefined);
});
