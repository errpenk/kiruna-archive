import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import express from 'express';
import { ArchiveStore } from '../server/database.js';
import { Imports } from '../server/imports.js';
import { workspace } from '../server/workspace.js';
import { loadArchiveData } from '../lib/archive-data.mjs';
import { calendarEntries } from '../lib/import-data.mjs';
import { searchArchiveIndex } from '../lib/archive-search.mjs';
import { loadArchiveChunks } from '../server/archive.js';

const data = await loadArchiveData();
const located = {file:'Survey.csv',row:2,title:'Aurora Observatory',year:1898,latitude:0,longitude:0,description:'Observed the winter sky.'};
const document = {file:'Meeting.xlsx',row:8,title:'北城规划文献',year:2037};
function checkCalendar(snapshot, inside, outside) {
  const events = calendarEntries(snapshot.inside.EVENTS, snapshot.outside.DOCS);
  assert.equal(events.length,data.inside.EVENTS.length+2);
  assert.deepEqual(events.slice(0,2).map(e=>[e.id,e.year,e.cat,!!e.outside]),[
    [inside.id,1898,'imported',false],[outside.id,2037,'imported',true]
  ]);
  assert.equal(snapshot.inside.EVENTS.some(e=>e.id===outside.id),false);
}

const headers = {'Content-Type':'application/json','X-Kiruna-Workspace':'1'};

test('import preview, duplicate detection, origin checks, rollback, persistence and map transfers',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'kiruna-import-'));
  const file=join(folder,'catalogue.sqlite');
  let store=new ArchiveStore(file,data);
  let imports=new Imports(store.db,data);
  store.includeImports();
  let current=imports.snapshot(), fail=false;
  const app=express().use(express.json()).use(workspace(store,'',imports.router(snapshot=>{
    if (fail) throw new Error('test failure');
    return ()=>{current=snapshot;};
  })));
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    server.close();
    store.db.close();
    await rm(folder,{recursive:true,force:true});
  });
  const url='http://127.0.0.1:'+server.address().port+'/imports';
  const post=(rows,path='',method='POST',extra={})=>fetch(url+path,{method,headers:{...headers,...extra},body:JSON.stringify({rows})});
  assert.deepEqual(await fetch(url).then(r=>r.json()),[]);
  assert.equal((await post([located],'','POST',{Origin:'https://example.org'})).status,403);
  const bad=[{title:''},{year:null},{latitude:''},{latitude:91},{longitude:-181}].map((change,i)=>({...located,row:i+3,...change}));
  const preview=await (await post([located,document,located,...bad],'/preview')).json();
  assert.equal(preview.valid.length,2);
  assert.equal(preview.duplicates,1);
  assert.equal(preview.errors.length,bad.length);
  assert.match(preview.errors[0],/row 3.*Name/);
  assert.equal((await post([located,...bad])).status,422);
  fail=true;
  assert.equal((await post([located])).status,422);
  fail=false;
  assert.deepEqual(imports.list(),[]);
  assert.deepEqual(await (await post([located,document,located])).json(),{saved:2,duplicates:1});
  assert.deepEqual(await (await post([located])).json(),{saved:0,duplicates:1});
  const [outside,inside]=imports.list();
  checkCalendar(current,inside,outside);
  assert.equal(store.suggestionIndex().find(r=>r.id===outside.id).title,document.title);
  assert.equal(store.catalog({source:'inside',from:1800,to:2199,page:1,q:'Aurora Observatory'}).total,1);
  assert.equal(current.inside.EVENTS.at(-1).id,inside.id);
  assert.equal(current.outside.DOCS.at(-1).id,outside.id);
  assert.equal(current.inside.RANGE.start,1898);
  assert.equal(current.inside.RANGE.end,2037);
  const index=await loadArchiveChunks(current);
  assert.equal(searchArchiveIndex('Aurora Observatory',index)[0].eventId,inside.id);
  assert.equal(searchArchiveIndex('北城规划文献',index)[0].docIdx,outside.id);
  assert.equal((await post([{...inside,latitude:null,longitude:null}],'/'+inside.id,'PUT')).status,200);
  assert.equal(current.inside.EVENTS.length,data.inside.EVENTS.length);
  assert.ok(current.outside.DOCS.some(d=>d.id===inside.id));
  assert.equal((await post([],'/'+outside.id,'DELETE')).status,200);
  assert.equal((await post([],'/'+data.inside.EVENTS[0].id,'DELETE')).status,422);
  assert.equal(searchArchiveIndex('北城规划文献',await loadArchiveChunks(current)).length,0);
  store.db.close();
  store=await ArchiveStore.open(file,()=>assert.fail("unexpected reseed"));
  imports=new Imports(store.db,store.snapshot());
  assert.deepEqual(imports.snapshot(),current);
  assert.equal(imports.list().length,1);
  assert.deepEqual(store.snapshot(),data);
});

test('temporary imports are scoped to one tab and use the same validation, maps and search as SQLite',async t=>{
  const {previewSession,changeSession,readSession}=await import('../src/session-imports.ts');
  const {withImports,buildInsideEventEntries,buildTimelineOutsideEntries}=await import('../lib/import-data.mjs');
  const {createArchiveIndex}=await import('../lib/archive-search.mjs');
  const tab=()=>{const map=new Map();return {
    getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)
  };};
  const first=tab();
  const previous=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,writable:true,value:first});
  t.after(()=>{if(previous) Object.defineProperty(globalThis,'sessionStorage',previous); else delete globalThis.sessionStorage;});
  const invalid={...located,longitude:null};
  assert.equal(previewSession([invalid]).errors.length,1);
  assert.throws(()=>changeSession([located,invalid]),/both coordinates/);
  assert.deepEqual(readSession(),[]);
  assert.deepEqual(changeSession([located,document,located]),{saved:2,duplicates:1});
  assert.equal(previewSession([document]).duplicates,1);
  const [outside,inside]=readSession();
  const snapshot=withImports(data,readSession());
  checkCalendar(snapshot,inside,outside);
  const index=createArchiveIndex([...buildInsideEventEntries(snapshot.inside),...buildTimelineOutsideEntries(snapshot.outside)]);
  assert.equal(searchArchiveIndex('Aurora Observatory',index)[0].eventId,inside.id);
  assert.equal(searchArchiveIndex('北城规划文献',index)[0].docIdx,outside.id);
  assert.equal(snapshot.inside.RANGE.start,1898);
  assert.equal(data.inside.RANGE.start,1900);
  globalThis.sessionStorage=tab();
  assert.deepEqual(readSession(),[]);
  globalThis.sessionStorage=first;
  changeSession([{...located,latitude:null,longitude:null}],inside.id);
  assert.equal(withImports(data,readSession()).inside.EVENTS.length,data.inside.EVENTS.length);
  changeSession([],inside.id,true);
  changeSession([],outside.id,true);
  assert.deepEqual(readSession(),[]);
});
