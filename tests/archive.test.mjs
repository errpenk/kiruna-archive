import { section, discourseController } from './view-source.mjs';
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import { createServer, get as httpGet } from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import { loadArchiveChunks } from "../server/archive.js";
import { createArchiveIndex, searchArchiveIndex, archiveSourceFromHit, archiveExcerpts, localizeForQuestion, extractQuestionYears, selectArchiveExcerpt, isLocatableArchiveSource } from "../lib/archive-search.mjs";

test("chat lets each map open once and attaches the return control to the requested record",async()=>{
  let page='chat', mobile=false, reduced=false;
  const calls=[], anchors=[];
  const context={
    state:{panelOpen:false},archiveChanged:false,chatSourceReturnState:null,
    getCurrentPageName:()=>page, isAdaptiveTouchChatLayout:()=>mobile,
    clearChatSourceReturnAnchor(){}, setChatSourceReturnAnchor:anchor=>anchors.push(anchor.getElement()),
    getOutsideDocRow:id=>'row-'+id,
    window:{
      matchMedia:()=>({matches:reduced}),
      showPage(){assert.fail('Extra navigation interrupts the map transition');},
      selectEvent(id,options){
        calls.push([id,options.zoomIn]);
        options.onPopup({querySelector:()=> 'title-'+id});
      },
      async openOutsideSearchResult(id,year){
        calls.push([id,year]);
        await Promise.resolve();
        page='timeline2';
      }
    }
  };
  for(const name of ['02-search-tokens','06-source-highlights']){
    vm.runInNewContext(await section('chat',name),context);
  }
  const inside={locator:{type:'event',pageId:'page-archive',eventId:1}};
  context.navigateToArchiveSource(inside);
  mobile=true;
  context.navigateToArchiveSource(inside);
  mobile=false;
  reduced=true;
  context.navigateToArchiveSource(inside);
  reduced=false;
  await context.navigateToArchiveSource({locator:{type:'outside-doc',docIdx:46,year:2014}});
  assert.deepEqual(calls,[[1,true],[1,false],[1,false],[46,2014]]);
  assert.deepEqual(anchors,['title-1','title-1','title-1','row-46']);
});

test("chat uses AI with archive links, falls back to local excerpts on failure and asks before opening Google", async()=>{
  let healthChecks=0, indexLoads=0;
  const requests=[];
  const opened=[];
  const source={title:'Local budget',snippet:'The budget is 22.5B kr.',locator:{type:'text',pageId:'page-home',sectionId:'home-stats'}};
  const context={
    URL,isLocatableArchiveSource,localizeForQuestion,createArchiveIndex,searchArchiveIndex,archiveSourceFromHit,
    async loadArchiveIndex(){ indexLoads++; },
    state:{turns:[],requestInFlight:false},els:{},CHAT_MAX_TURNS:48,MAX_SOURCE_CARDS:6,
    CHAT_API_ENDPOINT:'/api/chat',window:{KirunaText:{escape:value=>value},open:(...args)=>opened.push(args)},
    clearChatActiveTurn(){},markChatThinking(){},startLoadingTimer(){},stopLoadingTimer(){},
    markChatResponseReady(){},scrollThreadToBottom(){},buildRequestHistory:()=>[]
  };
  vm.runInNewContext(await section('chat/api','requests'),context);
  for(const file of ['02-search-tokens','03-local-search','04-answers','10-rendering']){
    vm.runInNewContext(await section('chat', file),context);
  }
  context.renderChatViews=()=>{};
  context.searchLocalArchive=question=>question==='budget'?[source]:question==='no locator'?[{...source,locator:null}]:[];
  context.buildLocalAnswer=()=> 'The budget is 22.5B kr.';
  context.hasLiveChatApi=async()=>{healthChecks++;return true;};
  context.requestAssistantPayload=async(endpoint,body)=>{
    requests.push({endpoint,question:body.question});
    if(body.question==='budget') return {response:{ok:true},payload:{answer:'AI budget answer.',used_ai:true,mode:'archive',sources:[source]}};
    return {response:{ok:true},payload:{answer:'AI fallback answer.',used_ai:true,mode:'hybrid',sources:body.question==='no locator'?[{title:'External source',url:'https://example.com/kiruna'}]:[]}};
  };
  await context.submitQuestion('budget');
  assert.equal(healthChecks,1);
  assert.deepEqual(requests.splice(0),[{endpoint:'/api/chat',question:'budget'}]);
  assert.equal(context.state.turns.at(-1).text,'AI budget answer.');
  assert.equal(context.state.pendingEngineSearch,undefined);
  assert.equal(context.state.turns.at(-1).sources[0].locator.sectionId,'home-stats');
  await context.submitQuestion('unmatched question');
  assert.equal(healthChecks,2);
  assert.deepEqual(requests,[{endpoint:'/api/chat',question:'unmatched question'}]);
  const answer=context.state.turns.at(-1);
  assert.match(answer.text,/^AI fallback answer\.\n\nSearch Google for/);
  assert.equal(answer.actions[0].kind,'engine-search-choice');
  assert.equal(answer.sources.length,0);
  assert.equal(opened.length,0);
  await context.submitQuestion('No');
  assert.equal(opened.length,0);
  assert.equal(requests.length,1);
  assert.match(context.state.turns.find(turn=>turn.id===answer.id).text,/^AI fallback answer\./);

  await context.submitQuestion('no locator');
  const externalAnswer=context.state.turns.at(-1);
  assert.match(externalAnswer.text,/^AI fallback answer\.\n\nSearch Google for/);
  assert.doesNotMatch(externalAnswer.text,/external sources|Show them/);
  assert.equal(externalAnswer.sources.length,0);
  assert.equal(requests.length,2);
  await context.submitQuestion('Yes');
  assert.equal(requests.length,2);
  assert.equal(new URL(opened[0][0]).searchParams.get('q'),'Kiruna no locator');
  assert.equal(opened[0][2],'noopener,noreferrer');

  assert.equal(indexLoads,0);
  const citation={kind:'web',title:'Schedule',url:'https://example.com/kiruna'};
  for(const [mode,offer_google] of [['hybrid',false],['archive',true]]){
    context.requestAssistantPayload=async()=>({response:{ok:true},payload:{
      answer:'教堂曾因搬迁关闭。',used_ai:true,mode,offer_google,
      sources:[source,...(mode==='hybrid'?[citation,{...citation,url:'javascript:alert(1)'}]:[])]
    }});
    await context.submitQuestion('基律纳教堂现在开放吗？');
    const partial=context.state.turns.at(-1);
    assert.match(partial.text,/^教堂曾因搬迁关闭。\n\n.*Google/);
    assert.equal(partial.sources[0],source);
    assert.equal(partial.sources.length,mode==='hybrid'?2:1);
    if(mode==='hybrid') assert.equal(partial.sources[1],citation);
    await context.submitQuestion('不用了');
    assert.equal(opened.length,1);
    assert.equal(context.state.turns.at(-3).sources[0],source);
  }
  // Temporary imports must not disable AI or become part of a cloud request.
  context.window.KirunaSessionEntries=[{heading:'Budget',text:'Sensitive local note',imported:true,
    sourceType:'event',pageId:'page-archive',eventId:1234}];
  const sent=[];
  context.requestAssistantPayload=async(endpoint,body)=>{
    sent.push(JSON.parse(JSON.stringify(body)));
    return {response:{ok:true},payload:{answer:'AI answer.',used_ai:true,mode:'archive',
      sources:body.question==='budget'?[source]:[],offer_google:body.question!=='budget'}};
  };
  await context.submitQuestion('budget');
  const withLocal=context.state.turns.at(-1);
  assert.match(withLocal.text,/^AI answer.*[\s\S]*Workplace/);
  assert.equal(withLocal.sources[0].locator.eventId,1234);
  assert.equal(withLocal.sources[1],source);
  assert.equal(withLocal.actions,undefined);
  await context.submitQuestion('Cosa ne pensi di Kiruna?');
  assert.match(context.state.turns.at(-1).text,/^AI answer\.\n\nVuoi cercare/);
  assert.deepEqual(sent,[{question:'budget',history:[]},{question:'Cosa ne pensi di Kiruna?',history:[]}]);
  assert.equal(indexLoads,0);
  await context.submitQuestion('No, grazie');
  assert.equal(opened.length,1);
  assert.equal(sent.length,2);
  delete context.window.KirunaSessionEntries;

  context.requestAssistantPayload=async()=>{throw new Error('API unavailable');};
  await context.submitQuestion('budget');
  assert.equal(indexLoads,1);
  assert.match(context.state.turns.at(-1).text,/AI is unavailable.*\n\nThe budget is 22.5B kr.\n\nSearch Google for/);
  assert.equal(context.state.turns.at(-1).sources[0].locator.sectionId,'home-stats');
  await context.submitQuestion('failed request');
  assert.match(context.state.turns.at(-1).text,/Search Google for/);
  assert.equal(context.state.turns.at(-1).actions[0].kind,'engine-search-choice');
  context.requestAssistantPayload=async()=>({response:{ok:false,status:429}});
  await context.submitQuestion('budget');
  assert.match(context.state.turns.at(-1).text,/request limit[\s\S]*Search Google/);
  assert.equal(opened.length,1);
});

test("server-rendered Chat can reach AI even if the health probe is down", async()=>{
  const context={
    URL,AbortController,setTimeout,clearTimeout,
    document:{documentElement:{dataset:{chatProvider:'ark'}}},navigator:{onLine:true},
    window:{location:new URL('https://archive.example/chat')},
    fetch:async()=>{throw new Error('Health check unavailable');}
  };
  vm.runInNewContext(await section('chat/api','requests'),context);
  assert.equal(await context.hasLiveChatApi(),true);
  assert.equal(vm.runInNewContext('chatTimeoutMs',context),90000);
});

test("a failed health check does not disable AI for later turns", async()=>{
  let calls=0;
  const context={
    URL,AbortController,setTimeout,clearTimeout,
    document:{baseURI:'https://archive.example/'},navigator:{onLine:true},
    window:{location:new URL('https://archive.example/chat'),KirunaText:{escape:value=>value}},
    fetch:async()=>{
      if(++calls===1) throw new Error('Temporary outage');
      return {ok:true,json:async()=>({hasArkKey:true,hasArkModel:true})};
    }
  };
  vm.runInNewContext(await section('chat/api','requests'),context);
  assert.equal(await context.hasLiveChatApi(),false);
  assert.equal(await context.hasLiveChatApi(),true);
  assert.equal(await context.hasLiveChatApi(),true);
  assert.equal(calls,2);
});

test("external engine search opens only after consent and keeps the original query", async () => {
  const opened=[];
  let apiChecks=0;
  const context={
    URL,isLocatableArchiveSource,localizeForQuestion,
    state:{turns:[],requestInFlight:false}, els:{}, CHAT_MAX_TURNS:48, MAX_SOURCE_CARDS:6,
    window:{open:(...args)=>opened.push(args)},
    document:{documentElement:{classList:{contains:()=>false}}},
    clearChatActiveTurn(){},markChatThinking(){},startLoadingTimer(){},stopLoadingTimer(){},
    markChatResponseReady(){},saveTurns(){},scrollThreadToBottom(){},buildRequestHistory:()=>[],
    async loadArchiveIndex(){},
    hasLiveChatApi:async()=>{apiChecks++;return false;}
  };
  for(const file of ['02-search-tokens','03-local-search','10-rendering']){
    vm.runInNewContext(await section('chat', file),context);
  }
  context.renderChatViews=()=>{};
  context.searchLocalArchive=()=>[];
  await context.submitQuestion('kiruna 2000');
  const prompt=context.state.turns.at(-1);
  assert.match(prompt.text,/Search Google for "kiruna 2000"/);
  assert.equal(prompt.actions[0].kind,'engine-search-choice');
  assert.equal(opened.length,0);
  await context.submitQuestion('No');
  assert.equal(opened.length,0);
  assert.equal(context.state.pendingEngineSearch,null);
  assert.equal(prompt.id,context.state.turns.at(-3).id);
  assert.equal(context.state.turns.at(-3).actions.length,0);

  await context.submitQuestion('kiruna 2000');
  const checksBeforeConsent=apiChecks;
  await context.submitQuestion('Yes');
  assert.equal(opened.length,1);
  assert.equal(new URL(opened[0][0]).origin,'https://www.google.com');
  assert.equal(new URL(opened[0][0]).searchParams.get('q'),'kiruna 2000');
  assert.equal(opened[0][1],'_blank');
  assert.equal(opened[0][2],'noopener,noreferrer');
  assert.equal(apiChecks,checksBeforeConsent);
  assert.equal(context.state.pendingEngineSearch,null);

  const encoded=new URL(context.getExternalSearchUrl('2000年 教堂 & "旧城" #档案'));
  assert.equal(encoded.searchParams.get('q'),'Kiruna 2000年 教堂 & "旧城" #档案');
  assert.equal(encoded.hash,'');
  assert.equal([...encoded.searchParams].length,1);
  await context.submitQuestion('kiruna 2000');
  const stalePrompt=context.state.turns.at(-1);
  await context.submitQuestion('kiruna 2001');
  assert.equal(opened.length,1);
  assert.equal(context.state.turns.find(turn=>turn.id===stalePrompt.id).actions.length,0);
  await context.submitQuestion('同意');
  assert.equal(new URL(opened[1][0]).searchParams.get('q'),'kiruna 2001');

  for(const [question,promptPattern,decline,cancelPattern,accept,openedPattern] of [
    ['基律纳明天天气如何？',/输入“是”或“否”/,'不用了。',/不进行外部搜索/,'是的！',/已在新标签页打开/],
    ['Meteo a Kiruna domani?',/scrivi Sì \/ No/,'No, grazie.',/nessuna ricerca esterna/,'Sì',/Ricerca Google aperta/]
  ]){
    const count=opened.length;
    await context.submitQuestion(question);
    assert.match(context.state.turns.at(-1).text,promptPattern);
    await context.submitQuestion(decline);
    assert.match(context.state.turns.at(-1).text,cancelPattern);
    assert.equal(opened.length,count);
    await context.submitQuestion(question);
    await context.submitQuestion(accept);
    assert.equal(opened.length,count+1);
    assert.equal(new URL(opened.at(-1)[0]).searchParams.get('q'),question);
    assert.match(context.state.turns.at(-1).text,openedPattern);
  }
});

const residentQuestions = [
  'Come vedono gli abitanti di Kiruna questo trasferimento?',
  'Come vedono gli abitanti di Kiruna il trasferimento della città?',
  'What do Kiruna residents think of the relocation?',
  '基律纳居民怎么看城市搬迁？'
];

test("questions about residents' views retrieve survey findings before relocation milestones", async()=>{
  const index = await loadArchiveChunks();
  for (const q of residentQuestions) {
    const hits=searchArchiveIndex(q,index,4);
    assert.deepEqual(hits.slice(0,3).map(hit=>hit.sectionId),['outside-doc-15','inside-event-100','outside-doc-12'],q);
    assert.match(hits[0].text,/proximity, identity and social cohesion/);
    assert.match(hits[1].text,/Church.*Town Hall/);
  }
  for(const q of ['2008年居民调查结果','Risultati del sondaggio del 2008','Results of the 2008 survey']){
    assert.deepEqual(searchArchiveIndex(q,index).map(hit=>hit.year),[2008,2008],q);
  }
  assert.ok(!searchArchiveIndex('How many residents will relocate?',index).some(hit=>hit.docIdx===15));
});

test("static chat indexes every shared record and retrieves page statistics and chart values without an API", async () => {
  const context = {window: {}};
  for (const file of ['generated/data.js', 'generated/archive-index.js']) {
    vm.runInNewContext(await readFile(new URL('../public/js/' + file, import.meta.url), 'utf8'), context);
  }
  const entries = context.window.KirunaArchiveIndex;
  assert.ok(entries.every(entry=>isLocatableArchiveSource(archiveSourceFromHit(entry))));
  assert.equal(isLocatableArchiveSource({locator:{type:'event',pageId:'page-archive',eventId:0}}),false);
  assert.equal(isLocatableArchiveSource({locator:{type:'text',pageId:'page-home'}}),false);
  for (const event of context.window.KirunaArchiveData.EVENTS) {
    assert.ok(entries.some(entry => entry.sourceType === 'event' && entry.eventId === event.id), event.title);
  }
  for (const row of context.window.KirunaOutsideData.DOCS) {
    assert.ok(entries.some(entry => entry.sourceType === 'outside-doc' && entry.docIdx === row.id), row.title);
  }
  const index = createArchiveIndex(entries);
  const serverIndex = await loadArchiveChunks();
  for (const question of ['VADER 给多少条译文评分？', 'How many records were translated?', 'Quante traduzioni?']) {
    const [hit] = searchArchiveIndex(question, index);
    assert.equal(hit?.sectionId, 'digital-discourse-target', question);
    assert.match(hit.text, /machine translations into English/);
  }
  for (const question of [...residentQuestions, 'What is Vision 2099?', '搬迁预算是多少？', 'How many negative Reddit replies are there?']) {
    assert.deepEqual(
      Array.from(searchArchiveIndex(question, index), hit => hit.sectionId),
      searchArchiveIndex(question, serverIndex).map(hit => hit.sectionId)
    );
  }
  for (const [question, equivalent] of [
    ['Chiesa di Kiruna', 'Kiruna church'],
    ['Quando è stata spostata la chiesa di Kiruna?', '基律纳教堂什么时候搬迁？'],
    ['Perché Kiruna si sposta?', '为什么基律纳要搬迁？'],
    ['Cos’è Kiruna?', 'What is Kiruna?'],
    ['Cosa è successo nel 2023?', '2023年发生了什么？'],
    ['Quante risposte negative ci sono su Reddit?', 'How many negative Reddit replies are there?']
  ]) {
    const hits = searchArchiveIndex(question, index);
    assert.ok(hits.length, question);
    assert.equal(hits[0].heading, searchArchiveIndex(equivalent, index)[0].heading, question);
  }
  assert.equal(searchArchiveIndex('Meteo a Kiruna domani?', index).length, 0);
  for (const question of ['Kiruna 教堂搬迁的日期是哪天？','基律纳教堂什么时候搬的？','When was the Kiruna church moved?', 'Quando è stata spostata la chiesa di Kiruna?']) {
    assert.equal(searchArchiveIndex(question,index)[0].docIdx,103);
  }
  for (const question of ['基律纳搬迁费用是多少？','How much did it cost to move Kiruna?']) {
    assert.equal(searchArchiveIndex(question,index)[0].sectionId,'home-stats');
  }
  const budget = searchArchiveIndex('搬迁预算是多少？', index);
  assert.equal(budget[0].sectionId, 'home-stats');
  assert.match(archiveExcerpts('搬迁预算是多少？', budget.map(archiveSourceFromHit)), /22\.5B kr Relocation Budget/);
  const relocation = searchArchiveIndex('为什么基律纳要搬迁？', index);
  assert.equal(relocation[0].eventId, 8);
  assert.match(archiveExcerpts('为什么基律纳要搬迁？', relocation.map(archiveSourceFromHit)), /deformation prognosis/);
  assert.equal(searchArchiveIndex('What is Kiruna?', index)[0].sectionId, 'home-hero');
  for (const question of ['Reddit回复有多少负面情绪？', 'How many negative Reddit replies are there?']) {
    const hits = searchArchiveIndex(question, index);
    assert.equal(hits[0].sectionId, 'rr-sent-donut');
    assert.match(hits[0].text, /Figure 44.*907 replies/);
    assert.match(hits[0].text, /Negative: 216/);
    assert.ok(hits.every(hit => !hit.dataset || hit.dataset === 'Reddit replies'));
  }
  for (const question of ['Reddit Relocation compound score', 'Reddit回复搬迁情感分数']) {
    for (const source of [index, serverIndex]) {
      const [hit] = searchArchiveIndex(question, source);
      assert.match(hit.text, /[−-]0\.315/);
      assert.doesNotMatch(hit.text, /0\.175/);
    }
  }
  const prose = entries.find(entry => entry.sectionId === 'dc-sec-rreply-sentiment' && entry.text.includes('907 replies in Figure 44'));
  assert.match(prose.text, /Positive 24\.5% Neutral 51\.7% Negative 23\.8%/);
  assert.deepEqual(extractQuestionYears('2023年和2024年的事件'), [2023, 2024]);
  const yearHits = searchArchiveIndex('2023年发生了什么？', index);
  assert.equal(yearHits[0].eventId, 11);
  assert.ok(yearHits.every(hit => !hit.year || hit.year === 2023));
  assert.equal(searchArchiveIndex('What is quantum banana teleportation?', index).length, 0);
  assert.equal(searchArchiveIndex('天气怎么样？', index).length, 0);
  assert.equal(searchArchiveIndex('Kiruna 明天的天气怎么样？', index).length, 0);
  assert.equal(searchArchiveIndex('Kiruna附近有哪些餐厅？', index).length, 0);
  assert.equal(searchArchiveIndex('什么是基律纳？', index)[0].sectionId,'home-hero');
  const sharedCode = await readFile(new URL('../lib/archive-search.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(sharedCode, /\(\?<[=!]/);
  assert.equal(selectArchiveExcerpt('budget', 'Unrelated introduction. '.repeat(30) + 'The relocation budget is 22.5B kr.'), 'The relocation budget is 22.5B kr.');
});

test("Netlify builds support both static-only chat and the optional API proxy", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'kiruna-redirects-'));
  const output = path.join(directory, '_redirects');
  try {
    for (const origin of ['', 'https://kiruna-api.example']) {
      const build = spawn(process.execPath, ['scripts/build-netlify-redirects.mjs'], {
        cwd: new URL('..', import.meta.url), stdio: 'ignore',
        env: {...process.env, NETLIFY: 'true', NETLIFY_RAILWAY_API_ORIGIN: origin, NETLIFY_REDIRECTS_OUTPUT: output}
      });
      const [code] = await once(build, 'exit');
      assert.equal(code, 0);
      const rules = await readFile(output, 'utf8');
      assert.match(rules, /\/\*\s+\/index\.html\s+200/);
      assert.equal(rules.includes('/api/*'), Boolean(origin));
      assert.equal(rules.includes('/workspace'), Boolean(origin));
      if (origin) {
        assert.ok(rules.startsWith('https://kirunaarchive.netlify.app/*  https://kirunas.space/:splat  301!'));
        assert.ok(rules.includes(origin + '/api/:splat'));
        assert.ok(rules.includes(origin + '/workplace'));
      }
    }
  } finally { await rm(directory, {recursive: true, force: true}); }
});

test("module URLs round-trip and reject unsupported route values", async()=>{
  const context={URL,URLSearchParams,window:{addEventListener(){}},document:{addEventListener(){}}};
  vm.runInNewContext(await readFile(new URL('../public/js/generated/routes.js',import.meta.url),'utf8'),context);
  const {parse,format}=context.window.KirunaRoutes;
  for(const path of [
    '/', '/map', '/map/event/42?view=calendar&type=urban&details=1',
    '/time/inside/year?year=2014&event=42', '/time/outside/cards?event=4',
    '/gallery/inside/42', '/gallery/outside/4',
    '/discourse/x/posts', '/discourse/x/replies', '/discourse/reddit/posts',
    '/discourse/reddit/replies?compare=keywords', '/chat'
  ])assert.equal(format(parse(new URL(path,'https://archive.test'))),path);
  assert.equal(format(parse(new URL('/map/event/not-a-number?type=invalid&details=oops','https://archive.test'))),'/map');
  assert.equal(format(parse(new URL('/time/inside/cards?year=nope','https://archive.test'))),'/time/inside/overview');
  assert.equal(format(parse(new URL('/time/inside/calendar','https://archive.test'))),'/time/inside/calendar2');
  assert.equal(format(parse(new URL('/time/inside/calendar?year=1966','https://archive.test'))),'/time/inside/calendar2');
  assert.equal(format(parse(new URL('/time/inside/calendar?year=1970','https://archive.test'))),'/time/inside/calendar3');
  assert.equal(format(parse(new URL('/time/outside/overview?year=1966','https://archive.test'))),'/time/outside/overview?year=1966');
  assert.equal(format(parse(new URL('/discourse','https://archive.test'))),'/discourse/x/posts');
  const pagesContext={URL,URLSearchParams,window:{addEventListener(){}},document:{baseURI:'https://errpenk.github.io/kiruna-archive/',addEventListener(){}}};
  vm.runInNewContext(await readFile(new URL('../public/js/generated/routes.js',import.meta.url),'utf8'),pagesContext);
  for(const path of ['/kiruna-archive/','/kiruna-archive/map/event/42?details=1','/kiruna-archive/discourse/reddit/replies?compare=keywords']){
    assert.equal(pagesContext.window.KirunaRoutes.format(pagesContext.window.KirunaRoutes.parse(new URL(path,'https://errpenk.github.io'))),path);
  }
});

test("shared archive records keep fixed IDs across views", async()=>{
  const context={window:{}};
  vm.runInNewContext(await readFile(new URL('../public/js/generated/data.js',import.meta.url),'utf8'),context);
  const {EVENTS}=context.window.KirunaArchiveData;
  const ids=EVENTS.map(event=>event.id);
  const outsideIds=context.window.KirunaOutsideData.DOCS.map(row=>row.id);
  assert.equal(new Set(ids).size,ids.length);
  assert.ok(EVENTS.some(event=>event.kind==='event'));
  assert.ok(EVENTS.some(event=>event.kind==='document'));
  assert.equal(new Set(outsideIds).size,outsideIds.length);
  assert.equal(EVENTS.find(event=>event.id===114)?.title,'Adjusted development plan (47)');
  assert.equal(outsideIds[3],4);
  for(const file of ['index.html','timeline.html']){
    const html=await readFile(new URL('../public/'+file,import.meta.url),'utf8');
    assert.match(html,/js\/generated\/data\.js/);
  }
});

test("API sends archive matches and history to AI, retains locators and keeps archive-answer local", async () => {
  const listener = net.createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));

  const providerRequests=[];
  const provider=createServer(async(req,res)=>{
    let body='';
    for await(const chunk of req) body+=chunk;
    providerRequests.push({path:req.url,body:JSON.parse(body)});
    res.writeHead(200,{'content-type':'application/json'});
    const survey=body.includes('Distinguish the original survey');
    res.end(JSON.stringify({output:[{type:'message',role:'assistant',content:[{
      type:'output_text',text:survey?'Update (https://source.example/report).':'Mock AI fallback answer.',
      annotations:[
        ...Array.from({length:7},(_,i)=>({type:'url_citation',url:'https://example.com/kiruna'+i,title:'Candidate'})),
        {type:'url_citation',url:'https://source.example/report',title:'Cited report'}
      ]
    }]}]}));
  });
  provider.listen(0,'127.0.0.1');
  await once(provider,'listening');
  const server = spawn(process.execPath, ["server.js"], {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, ARCHIVE_DB: ":memory:", WORKSPACE_ENABLED: "true", RESEARCH_URL: "", AI_PROVIDER: "", PORT: String(port), AI_WEB_SEARCH:"true", ARK_API_KEY: "test-key", ARK_MODEL: "test-model", ARK_ENDPOINT_ID: "", ARK_BASE_URL:`http://127.0.0.1:${provider.address().port}/api/v3` },
    stdio: "ignore"
  });

  try {
    let health;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      try {
        health = await fetch(`http://127.0.0.1:${port}/api/health`).then((response) => response.json());
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    assert.equal(health?.ok, true);
    assert.equal(health.hasArkKey,true);
    assert.equal(health.database,"sqlite");
    const origin = `http://127.0.0.1:${port}`;
    assert.match(await (await fetch(origin + '/')).text(), /href="\/workplace"/);
    const getAtHost = (host, path) => new Promise((resolve,reject) => {
      httpGet(origin + path, {headers:{host}}, response => {
        response.resume();
        resolve([response.statusCode, response.headers.location]);
      }).on('error',reject);
    });
    const oldHost = 'kirunaarchivechatbot-production.up.railway.app';
    for (const path of ['/', '/workplace', '/chat', '/map/event/42?details=1', '/time/outside/overview?year=2004&event=4']) {
      assert.deepEqual(await getAtHost(oldHost,path), [308,'https://kirunas.space'+path]);
      assert.deepEqual(await getAtHost('kirunas.space',path), [200,undefined]);
    }
    for (const path of ['/api/health','/api/workspace/status','/js/generated/workspace.js']) {
      assert.deepEqual(await getAtHost(oldHost,path), [200,undefined]);
    }
    const bookmarked = await fetch(origin + '/index.html');
    assert.equal(bookmarked.url, origin + '/');
    assert.match(await bookmarked.text(), /href="\/workplace"/);
    assert.doesNotMatch(await readFile(new URL('../public/index.html',import.meta.url),'utf8'), /href="\/workplace"/);
    assert.match(await (await fetch(origin + '/workspace')).text(), /workspace\.js/);
    assert.deepEqual(await (await fetch(origin + '/api/workspace/status')).json(),{research:false});
    assert.ok(health.archiveChunks >= 100);
    for (const body of [{question:{text:'Kiruna'}},{question:'Kiruna',history:[null]},{question:'Kiruna',sources:[null]}]) {
      const invalid = await fetch(`http://127.0.0.1:${port}/api/chat`, {
        method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)
      });
      assert.equal(invalid.status,400);
    }
    for (const endpoint of ['/api/chat/','/API/CHAT']) {
      const invalid = await fetch(`http://127.0.0.1:${port}${endpoint}`, {
        method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({question:{text:'Kiruna'}})
      });
      assert.equal(invalid.status,400);
    }
    const unknownApi = await fetch(`http://127.0.0.1:${port}/api/no-such-endpoint`);
    assert.equal(unknownApi.status,404);
    assert.match(unknownApi.headers.get('content-type'), /application\/json/);
    assert.equal((await fetch(`http://127.0.0.1:${port}/no-such-page`)).status,404);
    const canonical = await fetch(`http://127.0.0.1:${port}/discourse`,{redirect:'manual'});
    assert.equal(canonical.status,308);
    assert.equal(canonical.headers.get('location'),'/discourse/x/posts');


    const mapPage = await fetch(`http://127.0.0.1:${port}/map`);
    assert.equal(mapPage.status, 200);
    assert.match(await mapPage.text(), /id="page-archive"/);
    const deepPage=await fetch(`http://127.0.0.1:${port}/map/event/42?details=1`);
    assert.equal(deepPage.status,200);
    const html=await deepPage.text();
    assert.match(html, /<base href="\/">/);
    assert.match(html, /data-chat-provider="ark"/);

    const response = await fetch(`http://127.0.0.1:${port}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question: "What is Vision 2099?", history:[{role:"user",text:"Tell me about urban planning."}] })
    });
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(result.sources[0]?.title, "Vision 2099");
    assert.equal(result.sources[0]?.locator?.docIdx, 4);
    assert.equal(result.used_ai, true);
    assert.equal(result.answer, 'Mock AI fallback answer.');
    assert.equal(providerRequests.length,1);
    const input=providerRequests[0].body.input[0].content[0].text;
    assert.match(input, /Century-long urban vision/);
    assert.match(input, /Tell me about urban planning/);

    for (const [question, expected] of [
      ['搬迁预算是多少？', /22\.5B kr/],
      ['How many negative Reddit replies are there?', /Negative: 216/]
    ]) {
      const localResponse = await fetch(`http://127.0.0.1:${port}/api/chat`, {
        method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({question})
      });
      const local = await localResponse.json();
      assert.equal(localResponse.status, 200);
      assert.equal(local.used_ai, true);
      assert.match(providerRequests.at(-1).body.input[0].content[0].text, expected);
      assert.ok(isLocatableArchiveSource(local.sources[0]));
    }

    const insideResponse=await fetch(`http://127.0.0.1:${port}/api/chat`,{
      method:"POST",
      headers:{"content-type":"application/json"},
      body:JSON.stringify({question:"Old Town Subsidence Milestone"})
    });
    const inside=await insideResponse.json();
    assert.equal(insideResponse.status,200);
    assert.equal(inside.sources[0]?.locator?.type,"event");
    assert.equal(inside.sources[0]?.locator?.eventId,11);

    const archiveAnswerResponse=await fetch(`http://127.0.0.1:${port}/api/archive-answer`,{
      method:"POST",
      headers:{"content-type":"application/json"},
      body:JSON.stringify({
        question:"What is Vision 2099?",
        sources:[{title:"Vision 2099",snippet:"Vision 2099 is a plan for Kiruna's relocation."}]
      })
    });
    const archiveAnswer=await archiveAnswerResponse.json();
    assert.equal(archiveAnswerResponse.status,200);
    assert.equal(archiveAnswer.mode,"archive-only");
    assert.equal(archiveAnswer.sources[0]?.title,"Vision 2099");
    assert.equal(archiveAnswer.used_ai,false);
    assert.equal(providerRequests.length,4);

    const aiResponse=await fetch(`http://127.0.0.1:${port}/api/chat`,{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({question:'What is quantum banana teleportation?'})
    });
    const ai=await aiResponse.json();
    assert.equal(aiResponse.status,200);
    assert.equal(ai.used_ai,true);
    assert.equal(ai.answer,'Mock AI fallback answer.');
    assert.equal(ai.offer_google,true);
    assert.equal(providerRequests.at(-1).body.tool_choice,'required');
    assert.equal(providerRequests[0].body.tools[0].type,'web_search');
    assert.equal(result.offer_google,true);
    const opinion=await fetch(`http://127.0.0.1:${port}/api/chat`,{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({question:'Cosa ne pensi di Kiruna?'})
    }).then(res=>res.json());
    assert.equal(opinion.used_ai,true);
    assert.equal(opinion.offer_google,true);
    const prompt=providerRequests.at(-1).body.input[0].content[0].text;
    assert.match(prompt,/Answer in Italian/);
    assert.match(prompt,/Related archive background[\s\S]*A City in Motion/);
    assert.match(prompt,/What is your impression of Kiruna/);
    assert.match(prompt,/Never claim that the archive lacks/);
    assert.match(prompt,/Check the web/);
    assert.equal(providerRequests.length,6);
    assert.equal(providerRequests[0].path,'/api/v3/responses');
    assert.equal(providerRequests[0].body.model,'test-model');
    const chat=(question,extra={})=>fetch(`http://127.0.0.1:${port}/api/chat`,{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({question,...extra})
    }).then(res=>res.json());
    const [first,second]=residentQuestions;
    const [initial,concurrent]=await Promise.all([chat(first),chat(second)]);
    assert.deepEqual(initial,concurrent);
    assert.equal(initial.mode,'hybrid');
    assert.equal(initial.offer_google,true);
    assert.equal(initial.sources[0].locator.docIdx,15);
    assert.equal(initial.sources.at(-1).kind,'web');
    assert.equal(initial.sources.find(source=>source.kind==='web').url,'https://source.example/report');
    assert.equal(initial.answer,'Update (source.example).');
    const req=providerRequests.at(-1).body;
    assert.equal(req.tool_choice,'required');
    assert.match(req.input[0].content[0].text,/community priorities.*social cohesion/);
    assert.match(req.input[0].content[0].text,/Distinguish the original survey/);
    assert.deepEqual(await chat(second),initial);
    assert.deepEqual(await chat(second,{history:[{role:'user',text:first},{role:'assistant',text:initial.answer}]}),initial);
    assert.equal(providerRequests.length,7);
    await chat(second,{history:[{role:'user',text:'My specific context'}]});
    assert.match(providerRequests.at(-1).body.input[0].content[0].text,/My specific context/);
    const offline=await chat(second,{webSearch:false});
    assert.equal(offline.mode,'archive');
    assert.equal(providerRequests.at(-1).body.tools,undefined);
    assert.equal(providerRequests.length,9);
    await chat(first+' Oggi?');
    await chat(first+' Oggi?');
    assert.equal(providerRequests.length,11);
  } finally {
    server.kill();
    await new Promise(resolve=>provider.close(resolve));
  }
});

test("tablet chat releases keyboard height even while the textarea stays focused", async()=>{
  const properties=new Map();
  const page={style:{
    setProperty:(key,value)=>properties.set(key,value),
    removeProperty(key){ properties.delete(key); delete this[key]; }
  }};
  const content={getBoundingClientRect:()=>({top:80,height:420})};
  let device='tablet-app';
  const context={
    MutationObserver:class{},
    window:{innerHeight:1000,innerWidth:1024,visualViewport:{width:1024,height:500,offsetTop:0}},
    document:{
      documentElement:{classList:{contains:name=>name===device}},
      getElementById:id=>id==='page-chat'?page:content,
      activeElement:{}
    }
  };
  vm.runInNewContext(await section('chat','07-widget-layout'),context);
  context.syncPageChatViewport();
  assert.equal(properties.get('--chat-page-visible-height'),'420px');
  // The old container size must not cap the expanding viewport during dismissal.
  context.window.visualViewport.height=800;
  context.syncPageChatViewport();
  assert.equal(properties.get('--chat-page-visible-height'),'720px');
  context.window.visualViewport.height=1000;
  context.syncPageChatViewport();
  assert.equal(properties.has('--chat-page-visible-height'),false);
  assert.equal(page.style.height,undefined);
  // A phone must not keep the smaller bounds measured during the intro animation.
  device='phone-app';
  context.syncPageChatViewport();
  assert.equal(properties.has('--chat-page-visible-height'),false);
  context.window.visualViewport.height=800;
  context.syncPageChatViewport();
  assert.equal(properties.get('--chat-page-visible-height'),'420px');
});

test("tablet charts stay drawn when scroll observers report an exit", async()=>{
  const observers=[];
  const calls=[];
  const context={
    window:{addEventListener(){}},
    document:{documentElement:{classList:{contains:name=>name==='tablet-app'}},
      getElementById:()=>({closest:()=>({})})},
    IntersectionObserver:class{
      constructor(callback){observers.push(callback);}
      observe(){}
    },
    Chart:class{
      constructor(el,cfg){this.options=cfg.options;}
      reset(){calls.push('reset');}
      update(){calls.push('update');}
    }
  };
  vm.runInNewContext(await section('discourse/charts','03-chart-helpers'),context);
  const chart=context.mkChart('chart',{type:'bar'});
  assert.equal(chart.options.animation,false);
  observers[0]([{isIntersecting:true}]);
  observers[0]([{isIntersecting:false}]);
  assert.deepEqual(calls,[]);
});

test("discourse entrypoint avoids regex syntax unsupported by older iPad Safari", async()=>{
  const code=await readFile(new URL('../public/js/generated/discourse.js',import.meta.url),'utf8');
  // Unsupported regex literals abort parsing even inside functions that never run on tablets.
  assert.doesNotMatch(code,/\(\?<[=!]/);
  const context={window:{}};
  vm.runInNewContext(await discourseController(),context);
  assert.equal(typeof context.window.initDiscourse,'function');
});

test("discourse keeps Chart.js animation fields needed by color interpolation", async () => {
  const animation = {duration: 1000, type: undefined, fn: undefined, delay: 0};
  const context = {
    Chart: {defaults: {font: {}, animation}, overrides: {pie: {}, doughnut: {}}}
  };
  vm.runInNewContext(await section('discourse/charts','chart-defaults'), {...context,textC:'#96a0aa'});
  assert.ok(Object.hasOwn(context.Chart.defaults.animation, 'type'));
  assert.ok(Object.hasOwn(context.Chart.defaults.animation, 'fn'));
  assert.equal(context.Chart.defaults.animation.duration, 820);
});

test("chat source rail omits the archive heading and keeps source links", async()=>{
  const rail={innerHTML:''};
  const context={
    els:{pageSourceRail:rail},state:{turns:[]},MAX_SOURCE_CARDS:3,
    sourceIsExternalResource:()=>false,escapeHtml:value=>value
  };
  vm.runInNewContext(await section('chat','08-turn-rails'),context);
  context.renderPageSourceRail();
  assert.doesNotMatch(rail.innerHTML,/IN THE ARCHIVE|chat-source-rail-heading/);
  context.state.turns=[{id:'answer-1',role:'assistant',sources:[{title:'Vision 2099'}]}];
  context.renderPageSourceRail();
  assert.doesNotMatch(rail.innerHTML,/IN THE ARCHIVE|chat-source-rail-heading/);
  assert.doesNotMatch(rail.innerHTML,/chat-source-rail-number/);
  assert.match(rail.innerHTML,/class="chat-source-rail-link"/);
  assert.match(rail.innerHTML,/Vision 2099/);
});

test("question rail synchronization preserves a smooth jump and still follows manual rail scrolling", async()=>{
  const railEvents={};
  const rail={
    scrollTop:0,clientHeight:300,style:{removeProperty(){}},
    classList:{toggle(){}},getBoundingClientRect:()=>({top:0}),
    querySelector:()=>null,querySelectorAll:()=>[],
    addEventListener:(name,handler)=>{railEvents[name]=handler;}
  };
  const thread={
    scrollTop:1000,scrollHeight:2000,clientHeight:300,
    getBoundingClientRect:()=>({top:0}),querySelectorAll:()=>[],addEventListener(){}
  };
  const context={
    els:{pageRail:rail},state:{turns:[{id:'q1',role:'user',text:'Question'}]},
    escapeHtml:value=>value
  };
  vm.runInNewContext(await section('chat','08-turn-rails'),context);
  context.attachRail(rail,thread);
  assert.equal(rail.scrollTop,1000);
  // The animation advances before the mirrored rail scroll event is delivered.
  thread.scrollTop=900;
  railEvents.scroll();
  assert.equal(thread.scrollTop,900);
  rail.scrollTop=700;
  railEvents.scroll();
  assert.equal(thread.scrollTop,700);
});

test("the previous question remains reachable above the active marker during long answers", async()=>{
  const context={clamp:(value,min,max)=>Math.max(min,Math.min(max,value))};
  vm.runInNewContext(await section('chat','08-turn-rails'),context);
  const marker=(center,active=false)=>({center,btn:{classList:{contains:()=>active}}});
  const first=marker(10,true);
  context.pinQuestionPair([first],0,300);
  assert.equal(first.center,16);
  const positions=[marker(10),marker(410),marker(800,true),marker(1460)];
  context.pinQuestionPair(positions,1000,300);
  assert.deepEqual(positions.map(item=>item.center),[10,1016,1052,1460]);
  const visible=[marker(40),marker(170,true)];
  context.pinQuestionPair(visible,0,300);
  assert.deepEqual(visible.map(item=>item.center),[40,170]);
});

test('floating chat fits below desktop navigation, fills phone width and follows the keyboard',async()=>{
  const layout=await section('chat','07-widget-layout');
  for(const [width,height,phone] of [[1440,900,false],[1280,800,false],[390,844,true],[844,390,true],[375,800,false]]) {
    const phoneNav=phone||width<=600;
    const classes=new Set([phone&&'phone-app',phoneNav&&'phone-nav']);
    const viewport={width,height,offsetTop:0,offsetLeft:0};
    const nav={offsetHeight:phoneNav?96:52};
    const fab={offsetTop:height-16-44};
    const panel={style:{}};
    const context={
      window:{innerHeight:height,innerWidth:width,visualViewport:viewport},
      document:{documentElement:{classList:{contains:key=>classes.has(key)}}},
      state:{fabPos:null}, els:{nav,fab,panel}, MutationObserver:class{}, requestAnimationFrame(){}
    };
    vm.runInNewContext(layout,context);
    context.positionPanel();
    const bottom=()=>parseFloat(panel.style.top)+parseFloat(panel.style.height);
    assert.equal(parseFloat(panel.style.left),phoneNav?10:16);
    assert.equal(parseFloat(panel.style.width),phoneNav?width-20:480);
    assert.equal(bottom(),fab.offsetTop-12);
    assert.ok(parseFloat(panel.style.top)>=(phoneNav?10:nav.offsetHeight+16));
    if(height===900) assert.equal(parseFloat(panel.style.height),700);
    if(phone) {
      viewport.height=height/2;
      context.positionPanel();
      assert.equal(bottom(),viewport.height-10);
    }
  }
});
