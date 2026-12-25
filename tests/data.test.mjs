import { section } from './view-source.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cp, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import vm from 'node:vm';
import { DATA_DIR, dateParts, readCollection, validateCollection, loadArchiveData, archiveSummary } from '../lib/archive-data.mjs';
import { routeState, withWorkspace } from '../lib/route-state.mjs';
import { buildModelInput, generateArchiveHitAnswer } from '../server/answer.js';
import { decodeDuckDuckGoUrl } from '../server/web.js';
import { safeDomain } from '../server/shared.js';
const run=promisify(execFile);

test('data validation rejects invalid dates, duplicate IDs, unsafe URLs and misspelled fields',async()=>{
  assert.throws(()=>dateParts('2025-02-29'),/Invalid calendar date/);
  assert.equal(dateParts('2024-02-29').day,29);
  const inside=await readCollection('inside');
  for(const [mutate,expected] of [
    [data=>data.records.push({...data.records[0]}),/duplicate or invalid ID/],
    [data=>data.records[0].latitude=91,/latitude/],
    [data=>data.records[0].sources=[{title:'Bad source',url:'javascript:alert(1)'}],/HTTP/],
    [data=>data.records[0].titel='Typo',/unknown field/]
  ]){
    const copy=structuredClone(inside);mutate(copy);assert.throws(()=>validateCollection('inside',copy),expected);
  }
  const outside=await readCollection('outside');outside.records[0].field='Unknown';
  assert.throws(()=>validateCollection('outside',outside),/unknown field/);
  const discourse=await readCollection('discourse');discourse.charts['xp-sent-donut'].datasets[0].data.pop();
  assert.throws(()=>validateCollection('discourse',discourse),/lengths must match/);
});

test('maintenance commands validate before atomic writes and never reuse deleted IDs',async()=>{
  const directory=await mkdtemp(path.join(tmpdir(),'kiruna-data-'));
  try{
    await cp(DATA_DIR,directory,{recursive:true});
    const command=(...args)=>run(process.execPath,['scripts/data.mjs',...args],{cwd:new URL('..',import.meta.url),env:{...process.env,KIRUNA_DATA_DIR:directory}});
    const initial=await readCollection('inside',directory);
    const record={...initial.records[0],date:'2040-01-02',title:'Maintenance test record'};delete record.id;
    const input=path.join(directory,'input.json');await writeFile(input,JSON.stringify(record));
    await command('add','inside','--file',input);
    const added=await readCollection('inside',directory);
    assert.equal(added.records.at(-1).id,initial.nextId);
    const normalized=await loadArchiveData(directory);
    assert.equal(normalized.inside.RANGE.end,2040);
    assert.equal(normalized.inside.EVENTS.at(-1).year,2040);
    const lookup=await command('list','inside','--query','Maintenance test');
    assert.match(lookup.stdout,/Maintenance test record/);
    const shown=JSON.parse((await command('show','inside',String(initial.nextId))).stdout);
    assert.equal(shown.title,record.title);
    await writeFile(input,JSON.stringify({title:'Edited test record'}));
    await command('update','inside',String(initial.nextId),'--file',input);
    const file=path.join(directory,'inside.json');const before=await readFile(file,'utf8');
    await writeFile(input,JSON.stringify({latitude:1000}));
    await assert.rejects(command('update','inside',String(initial.nextId),'--file',input),/latitude/);
    assert.equal(await readFile(file,'utf8'),before);
    await writeFile(file+'.lock','test lock');
    await assert.rejects(command('update','inside',String(initial.nextId),'--file',input),/being edited/);
    await rm(file+'.lock');
    await assert.rejects(command('delete','inside',String(initial.nextId)),/--confirm/);
    await command('delete','inside',String(initial.nextId),'--confirm');
    await writeFile(input,JSON.stringify(record));
    await command('add','inside','--file',input);
    const result=await readCollection('inside',directory);
    assert.equal(result.records.at(-1).id,initial.nextId+1);
    assert.equal(result.records.length,initial.records.length+1);
    await command('validate');
  }finally{await rm(directory,{recursive:true,force:true});}
});

test('cleaned texts, scored subsets and platform copies stay separate',async()=>{
  const data = await loadArchiveData();
  const summary = archiveSummary(data);
  assert.equal(summary.discourseTotal,'4,332');
  assert.equal(summary.discourseScored,'3,714');
  for(const [id,source,total,original,translated] of [['xp',341,153,148,5],['xr',2029,2028,734,801],['rp',131,119,102,7],['rr',2038,2032,1788,129]]){
    const scored=original+translated;
    assert.equal(data.discourse.coverage[id+'Original'],original);
    assert.equal(data.discourse.coverage[id+'Translated'],translated);
    assert.equal(data.discourse.coverage[id+'Source'],source);
    assert.equal(summary[id+'Total'],total);
    assert.equal(summary[id+'Scored'],scored);
    assert.equal(summary[id+'Translated'],translated.toLocaleString('en-US'));
    assert.equal(summary[id+'Unscored'],total-scored);
  }
  assert.equal(data.discourse.tables.rrTopicData.Relocation.records,252);
  assert.equal(data.discourse.tables.rrTopicData.Relocation.total,245);
  assert.equal(data.discourse.charts['rr-topic-bar'].datasets[0].data.reduce((a,b)=>a+b),1064);
  const collection=await readCollection('discourse');
  collection.coverage.xrTranslated++;
  assert.throws(()=>validateCollection('discourse',collection),/counts disagree/);
  collection.coverage.xrTranslated--;
  collection.coverage.rrTotal=907;
  assert.throws(()=>validateCollection('discourse',collection),/counts disagree/);
});

test('the public Reddit topic charts reproduce Figure 44 without changing the workbook results', async () => {
  const window = {};
  vm.runInNewContext(await readFile(new URL('../public/js/generated/data.js',import.meta.url),'utf8'), {window});
  const {charts,tables}=window.KirunaDiscourseData;
  const topics=Object.entries(tables.rrTopicData);
  assert.equal(topics.length,8);
  assert.equal(topics.reduce((n,[,row])=>n+row.total,0),907);
  for (const [i,[name,row]] of topics.entries()) {
    assert.equal(row.pos+row.neg+row.neu,row.total);
    assert.equal(charts['rr-topic-bar'].labels[i],name);
    assert.equal(charts['rr-topic-bar'].datasets[0].data[i],row.total);
    assert.equal(charts['rr-compound-bar'].labels[i],name);
    assert.equal(charts['rr-compound-bar'].datasets[0].data[i],row.compound);
  }
  const {pos,neu,neg,compound}=tables.rrTopicData.Relocation;
  assert.deepEqual([pos,neu,neg,compound],[25,82,145,-0.315]);
  const data=await loadArchiveData();
  assert.equal(data.discourse.tables.rrTopicData.Relocation.compound,0.175);
  const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
  assert.match(html,/mean compound score of <strong>−0\.315/);
  const replyPanel=html.split('id="dc-panel-rreply"')[1].split('<!-- /rreply -->')[0];
  assert.doesNotMatch(replyPanel,/<details|0\.175|1,917|2,032|current pipeline/);
  const sentiment=replyPanel.split('id="dc-sec-rreply-sentiment"')[1].split('id="dc-sec-rreply-language"')[0];
  assert.match(sentiment,/907 replies in Figure 44/);
  assert.match(sentiment,/Positive 24\.5%[\s\S]*Neutral 51\.7%[\s\S]*Negative 23\.8%/);
  assert.deepEqual(Array.from(charts['rr-sent-donut'].datasets[0].data),[222,469,216]);
  assert.deepEqual(Array.from(charts['rr-likes-bar'].datasets[0].data),[25.14,15.22,17.13]);
  assert.equal(window.KirunaDiscourseData.words['rr-top-bars'][0].c,164);
});

test('comparison statistics and generated page summaries use chart data',async()=>{
  const data=await loadArchiveData();const summary=archiveSummary(data);
  assert.equal(summary.xrPositivePercent, (726/1535*100).toFixed(1));
  assert.equal(summary.insideCount,data.inside.EVENTS.length);
  const context={window:{KirunaDiscourseData:data.discourse,addEventListener(){}},
    document:{getElementById:()=>null,querySelectorAll:()=>[],addEventListener(){}},setTimeout(){}};
  vm.runInNewContext(await section('support/compare','datasets'),context);
  const row=context.window.CMP_MODULES.Sentiment.sections[0].rows.find(item=>item.name==='X Replies');
  assert.equal(row.val,summary.xrPositivePercent+'%');
  const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
  assert.ok(html.includes('All '+summary.insideCount+' events'));
  const lead=html.match(/<p class="dc-hero-lead">([^<]+)<\/p>/)?.[1] ?? '';
  assert.match(lead,/^It uses VADER.*X and Reddit.*M2M100/);
  assert.doesNotMatch(lead,/Chapter 5|Figure 44|[0-9],[0-9]{3}/);
  assert.ok(html.includes('href="https://github.com/errpenk/text-analysis-toolkit"'));
  assert.ok(withWorkspace(html,'').includes('href="/workplace">Workplace</a>'));
  assert.ok(withWorkspace(html,'https://kirunas.space').includes('href="https://kirunas.space/workplace">Workplace</a>'));
  assert.ok(!withWorkspace(html).includes('Analyse your own data in'));
  assert.doesNotMatch(html,/\{\{archive\./);
});

test('canonical URLs reject unsafe IDs, retain base paths and extend to new data years',()=>{
  const routes=routeState('https://archive.test/kiruna-archive/',{start:1900,end:2040,calendarYears:35});
  for(const id of [0,-1,'abc','8/../../chat',Number.MAX_SAFE_INTEGER+1]){
    assert.equal(routes.format({page:'archive',event:id}),'/kiruna-archive/map');
    assert.equal(routes.format({page:'gallery',item:id}),'/kiruna-archive/gallery');
  }
  const path='/kiruna-archive/time/inside/calendar5?event=122';
  assert.equal(routes.format(routes.parse(new URL(path,'https://archive.test'))),path);
  assert.equal(routes.isKnown(new URL('/kiruna-archive/no-such-page','https://archive.test')),false);
  assert.equal(routes.format(routes.parse(new URL('/kiruna-archive/time/outside/year?event=0','https://archive.test'))),'/kiruna-archive/time/outside/overview');
});

test('AI prompt construction and web URL handling preserve their contracts',()=>{
  assert.match(buildModelInput('What is the latest Kiruna news?',[],[]),/recent or current information/);
  assert.doesNotMatch(buildModelInput('Kiruna in 2024',[],[]),/explicitly asks for recent or current/);
  for (const [question, language] of [['Chiesa di Kiruna', 'Italian'], ['基律纳教堂', 'Chinese'], ['Kiruna church', 'English']]) {
    assert.ok(buildModelInput(question,[],[]).includes('Answer in ' + language), question);
  }
  const target='https://archive.example/a%2Fb?q=100%25';
  const wrapped='https://duckduckgo.com/l/?uddg='+encodeURIComponent(target);
  assert.equal(decodeDuckDuckGoUrl(wrapped),target);
  assert.equal(safeDomain('javascript://example.com/alert(1)'), '');
  assert.equal(safeDomain('https://www.example.com/archive'),'example.com');
});

test('archive-only answer generation preserves source locators and missing-result behavior', async()=>{
  const result=generateArchiveHitAnswer('A local record',[{heading:'A local record',text:'Local archive description.',sourceType:'event',pageId:'page-archive',eventId:8,year:2004}]);
  assert.equal(result.used_ai,false);
  assert.equal(result.sources[0].locator.eventId,8);
  assert.match(result.answer,/Local archive description/);
  const missing=generateArchiveHitAnswer('Unknown',[]);
  assert.equal(missing.mode,'archive-missing');
});

test('each legacy data URL supplies globals required when cached HTML loads current bundles',async()=>{
  for(const file of ['outside-data.js','archive-data.js']) {
    const context={window:{}};
    vm.runInNewContext(await readFile(new URL('../public/js/'+file,import.meta.url),'utf8'),context);
    assert.equal(context.window.KirunaText.escape('<title>'),'&lt;title&gt;');
    assert.ok(context.window.KirunaArchiveData.RANGE);
    assert.ok(context.window.KirunaOutsideData.RAW.length);
    assert.ok(context.window.KirunaOutsideData.DOCS.length);
    assert.ok(context.window.KirunaDiscourseData.charts['rr-sent-donut']);
  }
});

test('sentiment keyword views distinguish shared words and preserve source frequencies', async()=>{
  const {transpile, ModuleKind, ScriptTarget} = await import('typescript');
  const source = await readFile(new URL('../src/site/discourse/keyword-phrasing.ts',import.meta.url),'utf8');
  const js = transpile(source, {target:ScriptTarget.ES2022, module:ModuleKind.ESNext});
  const {keywordPhrase} = await import('data:text/javascript,' + encodeURIComponent(js));
  assert.equal(keywordPhrase('move','pos'), 'Fresh start');
  assert.equal(keywordPhrase('move','neg'), 'Displacement');
  assert.equal(keywordPhrase('unlisted','pos'), 'unlisted');
  const {discourse} = await loadArchiveData();
  const context = {window:{KirunaDiscourseData:discourse}};
  vm.runInNewContext(await section('support/compare','datasets'),context);
  const [all,pos,neg] = context.window.CMP_MODULES.Keywords.sections;
  assert.equal(all.tone, undefined);
  assert.equal(pos.tone, 'pos');
  assert.equal(neg.tone, 'neg');
  for(const [index,id] of ['xp','xr','rp','rr'].entries()){
    const cloud = discourse.keywords[id+'-kw-cloud'];
    const labels = (words,tone) => words.map(({w})=>keywordPhrase(w,tone));
    for(const [section,words] of [[pos,cloud.Positive],[neg,cloud.Negative]]){
      assert.deepEqual(section.sets[index].words, words.slice(0,6));
      assert.deepEqual(discourse.words[id+'-'+section.tone+'-words'], words);
    }
    const positive = new Set(labels(cloud.Positive,pos.tone));
    assert.deepEqual(labels(cloud.Negative,neg.tone).filter(label=>positive.has(label)),[]);
  }
});
