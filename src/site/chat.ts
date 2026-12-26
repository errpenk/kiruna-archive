import { hasLiveChatApi, requestAssistantPayload, hasAiAnswerPayload } from './chat/api';
import { initGuide } from './chat/guide';
import { loadArchiveIndex } from './chat/load-index';
import { requiredChild, requiredControl, requiredElement } from './core/dom';
import { h, render, shallowReactive } from 'vue';
import ChatThread from './components/ChatThread.vue';
import type { ChatTurn, ChatSource } from './components/types';
import { createArchiveIndex, searchArchiveIndex, archiveSourceFromHit, archiveExcerpts, localizeForQuestion, isLocatableArchiveSource } from "../../lib/archive-search.mts";

interface ChatSearch {question: string; turnId: string}
interface ChatState {
  turns: ChatTurn[];
  requestInFlight: boolean;
  panelOpen: boolean;
  activeTurnId: string | null;
  pendingEngineSearch: ChatSearch | null;
  fabPos: {x:number; y:number} | null;
  drag: {pointerId:number; startX:number; startY:number; originX:number; originY:number; moved:boolean} | null;
  suppressFabClick: boolean;
  welcomeDismissed: boolean;
}
interface ChatAnchor {
  workspace?: boolean;
  persistHighlight?: boolean;
  getElement(): HTMLElement | null;
}

// #region 01-state

(function(){
  const CHAT_HISTORY_KEY='kiruna_chat_history_v1';
  const CHAT_MAX_TURNS=48;
  const MAX_SOURCE_CARDS=6;
  const CHAT_API_ENDPOINT=new URL('api/chat',document.baseURI).pathname;
  const state=shallowReactive<ChatState>({
    turns:loadTurns(),
    requestInFlight:false,
    panelOpen:false,
    activeTurnId:null,
    pendingEngineSearch:null,
    fabPos:null,
    drag:null,
    suppressFabClick:false,
    welcomeDismissed:false
  });
  let chatSourceReturnState: {view:'widget' | 'page'; page:SitePage; chatOriginPage?:SitePage} | null = null;
  let chatActiveTurnTimer: ReturnType<typeof setTimeout> | null = null;
  let chatFabStatusTimer: ReturnType<typeof setTimeout> | null = null;

  const els={
    nav:requiredElement('nav'),
    fab:requiredControl('chat-fab', HTMLButtonElement),
    welcome:requiredElement('chat-welcome'),
    panel:requiredElement('chat-panel'),
    panelClose:requiredControl('chat-close-btn', HTMLButtonElement),
    panelOpenPage:requiredControl('chat-open-page-btn', HTMLButtonElement),
    widgetRail:requiredElement('chat-widget-rail'),
    pageRail:requiredElement('chat-page-rail'),
    pageSourceRail:requiredElement('chat-page-source-rail'),
    widgetThread:requiredElement('chat-widget-thread'),
    pageThread:requiredElement('chat-page-thread'),
    widgetForm:requiredControl('chat-widget-form', HTMLFormElement),
    pageForm:requiredControl('chat-page-form', HTMLFormElement),
    widgetInput:requiredControl('chat-widget-input', HTMLTextAreaElement),
    pageInput:requiredControl('chat-page-input', HTMLTextAreaElement),
    widgetSend:document.querySelector<HTMLButtonElement>('#chat-widget-send'),
    pageSend:document.querySelector<HTMLButtonElement>('#chat-page-send'),
    sourceReturnBtn:document.querySelector<HTMLButtonElement>('#chat-source-return-btn'),
    widgetLoadingHint:document.getElementById('chat-widget-loading-hint'),
    pageLoadingHint:document.getElementById('chat-page-loading-hint')
  };

  function isChatOpenedForNotice(){
    return state.panelOpen || document.body.classList.contains('on-chat');
  }

  function setChatFabStatus(mode: string | null){
    if(!els.fab) return;
    els.fab.classList.remove('fab-status-thinking','fab-status-success','fab-status-unread');
    if(mode) els.fab.classList.add('fab-status-'+mode);
  }

  function clearChatFabStatusTimer(){
    if(chatFabStatusTimer!=null) clearTimeout(chatFabStatusTimer);
    chatFabStatusTimer=null;
  }

  function markChatThinking(){
    clearChatFabStatusTimer();
    setChatFabStatus('thinking');
  }

  function markChatResponseReady(){
    clearChatFabStatusTimer();
    setChatFabStatus('success');
    chatFabStatusTimer=setTimeout(()=>{
      chatFabStatusTimer=null;
      if(state.requestInFlight) return;
      setChatFabStatus(isChatOpenedForNotice()?null:'unread');
    },1000);
  }

  function acknowledgeChatFabNotice(){
    if(state.requestInFlight) return;
    clearChatFabStatusTimer();
    setChatFabStatus(null);
  }
  window.acknowledgeChatFabNotice=acknowledgeChatFabNotice;

  let _loadingTimer: ReturnType<typeof setTimeout> | null = null, _loadingTimerSecs=0;
  function startLoadingTimer(){
    _loadingTimerSecs=0;
    if(_loadingTimer!=null) clearInterval(_loadingTimer);
    _loadingTimer=setInterval(()=>{
      _loadingTimerSecs++;
      const msg=_loadingTimerSecs+'s · You can close this window and come back later';
      [els.widgetLoadingHint,els.pageLoadingHint].forEach(el=>{
        if(el){el.textContent=msg;el.classList.add('visible');}
      });
    },1000);
  }
  function stopLoadingTimer(){
    if(_loadingTimer!=null) clearInterval(_loadingTimer);_loadingTimer=null;
    [els.widgetLoadingHint,els.pageLoadingHint].forEach(el=>{
      if(el){el.textContent='';el.classList.remove('visible');}
    });
  }

  function keepChatLastVisible(){
  const thread = state.panelOpen
      ? els.widgetThread
      : els.pageThread;

  const form = state.panelOpen
      ? els.widgetForm
      : els.pageForm;

  if(!thread || !form) return;

  if(threadHasOnlyEmptyState(thread)){
    thread.style.removeProperty('paddingBottom');
    thread.style.removeProperty('scrollPaddingBottom');
    thread.scrollTop = 0;
    return;
  }

  const reserve = form.offsetHeight + 30;

  thread.style.paddingBottom = reserve + 'px';
  thread.style.scrollPaddingBottom = reserve + 'px';

  requestAnimationFrame(()=>{
    thread.scrollTop = thread.scrollHeight;
  });
}

  if(!els.fab||!els.panel||!els.widgetThread||!els.pageThread)return;
  [els.widgetInput,els.pageInput].forEach(inp=>{
    if(!inp) return;
    inp.addEventListener('focus',()=>{
      setTimeout(keepChatLastVisible,250);
    });
    inp.addEventListener('input',keepChatLastVisible);
  });
  if(window.visualViewport){
    window.visualViewport.addEventListener('resize',()=>{
      setTimeout(keepChatLastVisible,80);
    });
  }

  const LOCAL_CHAT_TEXT_SELECTOR='h1,h2,h3,h4,p,li,.sec-title,.sub,.src-title,.src-group-label,.dc-h2,.dc-p,.dc-chart-title,.dc-chart-desc';
  let localArchiveIndex: import('../../lib/archive-search.mts').Chunk[] | null = null;
  // Keep active conversations when a different tab edits the catalogue.
  let archiveChanged = false;
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel('kiruna-imports');
    channel.onmessage = ()=>{
      if (!state.turns.length && !els.pageInput.value && !els.widgetInput.value) return window.location.reload();
      archiveChanged = true;
      localArchiveIndex = null;
      window.KirunaArchiveIndex = undefined;
    };
  }
  let activeArchiveContainerHighlight: HTMLElement | null = null;
  let activeArchiveContainerHighlightKey='';
  let activeArchiveInlineHighlight: HTMLElement | null = null;
  let activeArchiveInlineHighlightKey='';
  let chatSourceReturnAnchor: ChatAnchor | null = null;
  let activeChatJumpHighlight: HTMLElement | null = null;
  let returnTarget: HTMLElement | null = null;
  let chatSourceReturnRetryTimer: ReturnType<typeof setTimeout> | null = null;
  let archiveHighlightRefreshToken=0;
  let archiveHighlightRefreshTimers: ReturnType<typeof setTimeout>[]=[];
  function loadTurns(): ChatTurn[]{
    try{localStorage.removeItem(CHAT_HISTORY_KEY);}catch(e){}
    return [];
  }

  function clearChatActiveTurn(resetTurn: boolean){
    if(chatActiveTurnTimer){
      clearTimeout(chatActiveTurnTimer);
      chatActiveTurnTimer=null;
    }
    if(resetTurn&&state.activeTurnId){
      state.activeTurnId=null;
      syncAllRailStates();
    }
  }

  function pulseChatActiveTurn(turnId: string,duration: number){
    clearChatActiveTurn(false);
    state.activeTurnId=turnId||null;
    syncAllRailStates();
    if(!turnId) return;
    chatActiveTurnTimer=setTimeout(()=>{
      chatActiveTurnTimer=null;
      if(state.activeTurnId===turnId){
        state.activeTurnId=null;
        syncAllRailStates();
      }
    }, Math.max(0, Number(duration)||500));
  }

// #endregion

// #region 02-search-tokens
  function makeId(prefix: string){
    return prefix+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
  }

  function normalizeSearchText(value: unknown){
    return String(value||'').replace(/\s+/g,' ').trim();
  }

  function uniqueBy<T>(items: T[],keyFn: (item:T) => string){
    const seen=new Set();
    return items.filter(item=>{
      const key=keyFn(item);
      if(!key||seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function getArchiveSourceTargetKey(source: ChatSource){
    const locator=source?.locator||{};
    if(locator.type==='event'){
      const pageId=locator.pageId||'page-timeline2';
      return 'event:'+String(pageId)+':'+String(locator.eventId??source?.title??'');
    }
    if(locator.type==='outside-doc'){
      return 'outside:'+String(locator.pageId||'page-timeline2')+':'+String(locator.docIdx??source?.title??'');
    }
    const pageId=locator.pageId||'page-home';
    const sectionId=locator.sectionId||'';
    if(sectionId){
      return 'text:'+pageId+':'+sectionId;
    }
    const heading=normalizeSearchText(locator.heading||source?.title||'').toLowerCase();
    return 'text:'+pageId+':'+(heading||'page-root');
  }

  function clearArchiveHighlightRefreshTimers(){
    archiveHighlightRefreshTimers.forEach(timer=>clearTimeout(timer));
    archiveHighlightRefreshTimers=[];
  }

  function clearArchiveContainerHighlight(){
    const containerEl=activeArchiveContainerHighlight;
    activeArchiveContainerHighlight=null;
    activeArchiveContainerHighlightKey='';
    if(!containerEl||!containerEl.classList) return;
    containerEl.classList.remove('archive-container-highlight','archive-container-highlight-pulse');
  }

  function resetArchiveHighlightSession(){
    archiveHighlightRefreshToken+=1;
    clearArchiveHighlightRefreshTimers();
    clearArchiveContainerHighlight();
    clearArchiveInlineHighlight();
  }

  function isAffirmativeReply(value: unknown){
    return /^(yes|y|yeah|yep|sure|ok|okay|please do|go ahead|si|sì|certo|va bene|mostra|procedi|是|是的|对|好|好的|可以|行|要|想|同意|确认|確認)$/i.test(normalizeSearchText(value).replace(/[。.!！]+$/, ''));
  }

  function isNegativeReply(value: unknown){
    return /^(no|n|nope|nah|no,? thanks|not now|non ora|no,? grazie|不是|否|不要|不用|不用了|不想|不对|不是这个|不同意|拒绝|拒絕)$/i.test(normalizeSearchText(value).replace(/[。.!！]+$/, ''));
  }

  function animateChatJump(){
    return !isAdaptiveTouchChatLayout() && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

// #endregion

// #region 03-local-search
  function searchLocalArchive(question: string){
    if(!localArchiveIndex) localArchiveIndex=createArchiveIndex([...(window.KirunaArchiveIndex||[]),...(window.KirunaSessionEntries||[])]);
    return searchArchiveIndex(question,localArchiveIndex,MAX_SOURCE_CARDS).map(archiveSourceFromHit);
  }

  function showArchiveFallback(question: string,turnId: string,failure?: "limited"|"unavailable"){
    const sources=searchLocalArchive(question).filter(isLocatableArchiveSource);
    if(failure){
      const limited=failure==="limited";
      const notice=localizeForQuestion(question,{
        zh:limited?'AI 服务暂时受限，请稍后再试。':'AI 暂时不可用，请稍后再试。',
        it:limited?'Limite di richieste AI raggiunto. Riprova più tardi.':'AI non disponibile. Riprova più tardi.',
        en:limited?'The AI service has reached its request limit. Please try again later.':'AI is unavailable. Please try again later.'
      });
      const excerpt=sources[0]?.snippet;
      offerEngineSearch(question,turnId,excerpt?notice+'\n\n'+excerpt:notice,sources);
      return;
    }
    if(!sources.length){
      offerEngineSearch(question,turnId);
      return;
    }
    updateTurn(turnId,{pending:false,text:buildLocalAnswer(question,sources),sources});
  }

  function buildLocalAnswer(question: string,sources: ChatSource[]){
    return localizeForQuestion(question,{
      zh:'本次未使用 AI。以下是站内资料原文，可点击来源定位。',
      it:'AI non utilizzata. Estratti originali dell’archivio.',
      en:window.KirunaSessionEntries?.length ? 'Local search results from this tab and the archive.' : 'Original archive excerpts. AI was unavailable for this reply.'
    })+'\n\n'+archiveExcerpts(question,sources);
  }

  function getExternalSearchQuery(question: string){
    const query=normalizeSearchText(question);
    return /\bkiruna\b|基律纳|基鲁纳|基律納/i.test(query)?query:'Kiruna '+query;
  }

  function getExternalSearchUrl(question: string){
    const url=new URL('https://www.google.com/search');
    url.searchParams.set('q',getExternalSearchQuery(question));
    return url.href;
  }

  function offerEngineSearch(question: string,turnId: string,answer='',sources: ChatSource[]=[]){
    const query=getExternalSearchQuery(question);
    const prompt=localizeForQuestion(question,{
      zh:'要在新标签页用 Google 搜索“'+query+'”吗？也可以输入“是”或“否”。',
      it:'Vuoi cercare "'+query+'" su Google in una nuova scheda? Scegli qui sotto o scrivi Sì / No.',
      en:'Search Google for "'+query+'" in a new tab? Choose below or type Yes / No.'
    });
    const lead=String(answer||'').trim()||localizeForQuestion(question,{
      zh:'AI 暂不可用，本地档案也没有找到直接匹配的记录。',
      it:'AI non disponibile. Non ho trovato una corrispondenza diretta nell’archivio locale.',
      en:'AI is unavailable and the local archive has no direct match.'
    });
    setPendingEngineSearch({question,turnId});
    updateTurn(turnId,{
      pending:false,
      text:lead+'\n\n'+prompt,
      sources,
      actions:[
        {kind:'engine-search-choice',value:localizeForQuestion(question,{zh:'是',it:'Sì',en:'Yes'}),style:'primary',external:true,label:localizeForQuestion(question,{zh:'是，使用 Google 搜索',it:'Sì, cerca su Google',en:'Yes, search Google'})},
        {kind:'engine-search-choice',value:localizeForQuestion(question,{zh:'否',en:'No'}),label:localizeForQuestion(question,{zh:'不用了',it:'No, grazie',en:'No, thanks'})}
      ]
    });
  }

  function buildEngineSearchReply(question: string,accepted: boolean){
    if(accepted) return localizeForQuestion(question,{
      zh:'已在新标签页打开 Google 搜索：“'+getExternalSearchQuery(question)+'”。',
      it:'Ricerca Google aperta in una nuova scheda: "'+getExternalSearchQuery(question)+'".',
      en:'Opened Google search in a new tab: "'+getExternalSearchQuery(question)+'".'
    });
    return localizeForQuestion(question,{
      zh:'好的，不进行外部搜索。你可以换一个关键词或年份继续查站内资料。',
      it:'Va bene, nessuna ricerca esterna. Prova un altro termine o anno nell\'archivio.',
      en:'Okay, no external search. Try another keyword or year in the archive.'
    });
  }

  function isWebCitation(source: ChatSource){
    if(source.kind!=='web'||!source.url) return false;
    try{
      const url=new URL(source.url);
      return (url.protocol==='https:'||url.protocol==='http:')&&!url.username&&!url.password;
    }catch{return false;}
  }

  function sourceIsExternalResource(source: ChatSource){
    return Boolean(String(source?.url||'').trim());
  }

// #endregion

// #region 04-answers
  const escapeHtml=window.KirunaText.escape;

  function buildRequestHistory(){
    return state.turns
      .filter(turn=>turn&&!turn.pending&&!turn.sources?.some(s=>s.locator?.imported))
      .slice(-8)
      .map(turn=>({
        role:turn.role,
        text:String(turn.text||'').slice(0,12000)
      }));
  }

  function trimSourcesForTurn(sources: ChatSource[],limit: number){
    return Array.isArray(sources)
      ? uniqueBy(sources.filter(Boolean),source=>source.url||getArchiveSourceTargetKey(source)).slice(0,limit)
      : [];
  }

  function findTurnById(turnId: string | null){
    return state.turns.find(turn=>turn.id===turnId)||null;
  }

  function getPageNameFromId(pageId: string){
    return String(pageId||'page-home').replace(/^page-/,'') as SitePage||'home';
  }

  function getCurrentPageName(): SitePage {
    const visiblePage=document.querySelector<HTMLElement>('.page:not(.off)');
    if(visiblePage&&visiblePage.id) return getPageNameFromId(visiblePage.id);
    const bodyMatch=(document.body.className||'').match(/\bon-([a-z0-9_-]+)/i);
    return bodyMatch?bodyMatch[1] as SitePage:'home';
  }

  function clearChatSourceReturnRetry(){
    if(chatSourceReturnRetryTimer){
      clearTimeout(chatSourceReturnRetryTimer);
      chatSourceReturnRetryTimer=null;
    }
  }

  function resolveElementViewportRect(el: HTMLElement){
    if(!el||typeof el.getBoundingClientRect!=='function') return null;
    let rect: Pick<DOMRect,'left'|'right'|'top'|'bottom'|'width'|'height'>=el.getBoundingClientRect();
    if(!rect) return null;
    let ownerWindow=el.ownerDocument?.defaultView||window;
    while(ownerWindow&&ownerWindow!==window){
      const frameEl=ownerWindow.frameElement;
      if(!frameEl) break;
      const frameRect=frameEl.getBoundingClientRect();
      rect={
        left:rect.left+frameRect.left,
        right:rect.right+frameRect.left,
        top:rect.top+frameRect.top,
        bottom:rect.bottom+frameRect.top,
        width:rect.width,
        height:rect.height
      };
      ownerWindow=frameEl.ownerDocument?.defaultView||window;
    }
    return rect;
  }

  function highlightChatJumpElement(el: HTMLElement){
    if(activeChatJumpHighlight===el) return;
    activeChatJumpHighlight?.classList.remove('chat-jump-highlight');
    el.classList.add('chat-jump-highlight');
    activeChatJumpHighlight=el;
    if(animateChatJump() && el.matches('.popup-title,.pop-title,.ov-event-row')){
      // Let the row finish entering before drawing attention to its yellow highlight.
      const entrance=el.getAnimations().find(animation=>'animationName' in animation && animation.animationName==='rowEnter');
      const delay=entrance?.effect?.getComputedTiming().endTime;
      el.animate([
        {boxShadow:'0 0 0 0 rgba(255,205,64,.6)'},
        {boxShadow:'0 0 0 12px rgba(255,205,64,0)'}
      ],{id:'chat-source-pulse',duration:850,delay:typeof delay==='number'?delay:180,easing:'ease-out'});
    }
  }

  function clearChatSourceReturnAnchor(){
    clearChatSourceReturnRetry();
    _stopChatReturnTrackingLoop();
    activeChatJumpHighlight?.classList.remove('chat-jump-highlight');
    activeChatJumpHighlight=null;
    returnTarget?.classList.remove('with-source-return');
    returnTarget=null;
    chatSourceReturnAnchor=null;
    resetArchiveHighlightSession();
    if(!els.sourceReturnBtn) return;
    els.sourceReturnBtn.hidden=true;
    els.sourceReturnBtn.style.left='';
    els.sourceReturnBtn.style.top='';
  }

  function positionChatSourceReturnButton(){
    const button=els.sourceReturnBtn;
    if(!button || !chatSourceReturnAnchor) return;
    const target=chatSourceReturnAnchor.getElement();
    if(!target?.isConnected){
      clearChatSourceReturnAnchor();
      return;
    }
    if(chatSourceReturnAnchor.persistHighlight) highlightChatJumpElement(target);
    if(returnTarget!==target){
      returnTarget?.classList.remove('with-source-return');
      returnTarget=target;
    }
    const reserve=target.matches('.popup-title,.pop-title,.ov-event-row');
    if(reserve && !target.classList.contains('with-source-return')) target.classList.add('with-source-return');

    // Keep the fixed control within the visible part of nested frames and scroll panels.
    // Inline highlights can wrap. The trailing margin belongs to the last line.
    const lines=target===activeArchiveInlineHighlight ? target.getClientRects() : null;
    const rect=lines?.length ? lines[lines.length-1] : resolveElementViewportRect(target);
    const panel=target.closest<HTMLElement>('.overview-panel,.pop-card,.leaflet-popup-content');
    const clip=panel && resolveElementViewportRect(panel);
    const vw=window.innerWidth, vh=window.innerHeight;
    const pad=6;
    const minTop=Math.max(document.getElementById('nav')?.getBoundingClientRect().bottom||0,clip?.top||0)+pad;
    const maxBottom=Math.min(vh,clip?.bottom??vh)-pad;
    if(state.panelOpen || !rect || !rect.width || !rect.height || rect.bottom<=minTop || rect.top>=maxBottom ||
       rect.right<=0 || rect.left>=vw || target.closest('.page.off') ||
       target.ownerDocument.defaultView?.getComputedStyle(target).visibility==='hidden' ||
       (target.closest('#overview-panel') && !target.ownerDocument.defaultView?.frameElement?.closest('.visible'))){
      button.hidden=true;
      return;
    }
    button.hidden=false;
    const width=button.offsetWidth, height=button.offsetHeight;
    const middle=(Math.max(minTop,rect.top)+Math.min(maxBottom,rect.bottom)-height)/2;
    const y=clamp(middle,minTop,maxBottom-height);
    const x=clamp(rect.right-width,pad,vw-width-pad);
    const sides=[[rect.right+8,y],[rect.left-8-width,y]];
    const ends=[[x,rect.top-height-8],[x,rect.bottom+8]];
    const candidates=target===activeArchiveContainerHighlight ? [...ends,...sides] : [...sides,...ends];
    const [left,top]=candidates.find(([a,b])=>
      a>=pad && a+width<=vw-pad && b>=minTop && b+height<=maxBottom
    )||[x,clamp(rect.top-height/2,minTop,maxBottom-height)];
    const nextLeft=Math.round(left)+'px', nextTop=Math.round(top)+'px';
    if(button.style.left!==nextLeft) button.style.left=nextLeft;
    if(button.style.top!==nextTop) button.style.top=nextTop;
  }

  // ── Continuous rAF tracking loop ──────────────────────────────────────────
  // Instead of event-driven one-shot scheduling, we run a lightweight loop
  // every frame while an anchor is active. This guarantees the button always
  // follows the anchor element regardless of what causes it to move
  // (scroll inside iframe, CSS transform, page transition, etc.).
  let _chatReturnRafId: number | null = null;

  function _startChatReturnTrackingLoop(){
    if(_chatReturnRafId) return; // already running
    function loop(){
      if(!chatSourceReturnAnchor){
        _chatReturnRafId=null;
        return; // stop loop when no anchor
      }
      positionChatSourceReturnButton();
      _chatReturnRafId=requestAnimationFrame(loop);
    }
    _chatReturnRafId=requestAnimationFrame(loop);
  }

  function _stopChatReturnTrackingLoop(){
    if(_chatReturnRafId){
      cancelAnimationFrame(_chatReturnRafId);
      _chatReturnRafId=null;
    }
  }
  // ──────────────────────────────────────────────────────────────────────────

  function setChatSourceReturnAnchor(nextAnchor: ChatAnchor){
    clearChatSourceReturnRetry();
    chatSourceReturnAnchor=nextAnchor;
    if(!els.sourceReturnBtn) return;
    const label=nextAnchor.workspace?'Back to Workplace':'Back to chat';
    els.sourceReturnBtn.title=label;
    els.sourceReturnBtn.setAttribute('aria-label',label);
    positionChatSourceReturnButton();
    if(chatSourceReturnAnchor) _startChatReturnTrackingLoop();
  }

  window.showWorkspaceReturn=target=>{
    setChatSourceReturnAnchor({workspace:true,getElement:()=>target});
  };

// #endregion

// #region 05-source-navigation
  function getOutsideDocRow(docIdx: number){
    try{
      const outsideWin=window.getOutsideSearchWindow?.();
      const panel=outsideWin?.document?.getElementById('overview-panel');
      return panel?.querySelector<HTMLElement>('[data-doc-idx="'+Number(docIdx)+'"]')||null;
    }catch(e){
      return null;
    }
  }

  function getTimelineFrameWindow(){
    try{
      return document.querySelector<HTMLIFrameElement>('#timeline2-frame')?.contentWindow||null;
    }catch(e){
      return null;
    }
  }

  function getTimelineEventAnchor(eventId: number){
    try{
      const tlWin=getTimelineFrameWindow();
      const tlDoc=tlWin?.document||null;
      if(!tlDoc) return null;
      return tlDoc.querySelector<HTMLElement>('.txt-col[data-id="'+Number(eventId)+'"], .dtl-col[data-id="'+Number(eventId)+'"], .ribbon-dot[data-id="'+Number(eventId)+'"]')||null;
    }catch(e){
      return null;
    }
  }

  function getTimelineEventHighlight(eventId: number){
    const tlDoc=getTimelineFrameWindow()?.document;
    const popupTitle=tlDoc?.querySelector<HTMLElement>('#popover.show[data-event-id="'+eventId+'"] #pop-title');
    if(popupTitle) return popupTitle;
    const anchor=getTimelineEventAnchor(eventId);
    return anchor?.querySelector<HTMLElement>('.txt-title,.dtl-card')||anchor;
  }

  function attachChatReturnToTimelineEvent(eventId: number,attempt: number){
    const tries=Number(attempt||0);
    const anchor=getTimelineEventHighlight(eventId);
    if(anchor){
      highlightChatJumpElement(anchor);
      setChatSourceReturnAnchor({
        persistHighlight:true,
        getElement:()=>getTimelineEventHighlight(eventId)
      });
      return;
    }
    if(tries>=36) return;
    chatSourceReturnRetryTimer=setTimeout(()=>{
      attachChatReturnToTimelineEvent(eventId,tries+1);
    },120);
  }

  function clearArchiveInlineHighlight(){
    const markEl=activeArchiveInlineHighlight;
    activeArchiveInlineHighlight=null;
    activeArchiveInlineHighlightKey='';
    if(!markEl||!markEl.parentNode) return;
    const textNode=document.createTextNode(markEl.textContent||'');
    markEl.parentNode.replaceChild(textNode,markEl);
    if(textNode.parentNode&&typeof textNode.parentNode.normalize==='function'){
      textNode.parentNode.normalize();
    }
  }

  function flashArchiveTarget(target: HTMLElement){
    if(!target) return;
    target.classList.remove('archive-locate-flash');
    target.getBoundingClientRect();
    target.classList.add('archive-locate-flash');
    clearTimeout(target._archiveLocateTimer);
    target._archiveLocateTimer=setTimeout(()=>{
      target.classList.remove('archive-locate-flash');
    },1700);
  }

  function getArchiveCandidateElements(scope: ParentNode){
    return [...(scope||document).querySelectorAll<HTMLElement>(LOCAL_CHAT_TEXT_SELECTOR)];
  }

  function getArchiveHighlightContainer(target: HTMLElement){
    if(!target||!(target instanceof Element)) return target||null;
    return target.closest<HTMLElement>(
      '.dc-chart-card,.dc-pill-wrap,.dc-rank-grid,.dc-two-col-chart-table,.dc-three-col-wrap,.dc-cards,.dc-kw-wrap,.dc-col-scroll-wrap,[data-doc-idx]'
    )||target;
  }

  function shouldUseContainerHighlight(target: HTMLElement,source: ChatSource){
    if(!target||!(target instanceof Element)) return false;
    const locator=source?.locator||{};
    if(locator.type==='outside-doc') return true;
    if(locator.pageId==='page-discourse'){
      return target.matches('.dc-chart-card,.dc-pill-wrap,.dc-rank-grid,.dc-two-col-chart-table,.dc-three-col-wrap,.dc-cards,.dc-kw-wrap,.dc-col-scroll-wrap');
    }
    return false;
  }

// #endregion

// #region 06-source-highlights
  function findArchiveTextMatch(target: HTMLElement,source: ChatSource){
    if(!target) return null;
    const locator=source?.locator||{};
    const phrases=uniqueBy(
      [
        locator.highlightText,
        locator.matchText,
        locator.query,
        source?.snippet
      ]
        .map(value=>normalizeSearchText(value))
        .filter(Boolean)
        .sort((a,b)=>b.length-a.length),
      value=>value.toLowerCase()
    );
    const tokens=Array.isArray(locator.queryTokens)
      ? [...new Set<string>(locator.queryTokens)].sort((a,b)=>b.length-a.length)
      : [];
    const walker=document.createTreeWalker(target,NodeFilter.SHOW_TEXT,{
      acceptNode(node){
        if(!node||!normalizeSearchText(node.nodeValue||'')) return NodeFilter.FILTER_REJECT;
        const parent=node.parentElement;
        if(!parent||parent.closest('script,style,noscript,#chat-panel,#page-chat')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let textNode;
    while((textNode=walker.nextNode())){
      const rawText=textNode.nodeValue||'';
      const lowered=rawText.toLowerCase();
      for(const phrase of phrases){
        const needle=phrase.toLowerCase();
        const phraseIndex=lowered.indexOf(needle);
        if(needle&&phraseIndex!==-1){
          return {node:textNode,start:phraseIndex,length:needle.length};
        }
      }
      for(const token of tokens){
        const tokenIndex=lowered.indexOf(token.toLowerCase());
        if(tokenIndex!==-1){
          return {node:textNode,start:tokenIndex,length:token.length};
        }
      }
    }
    return null;
  }

  function highlightArchiveTextTarget(target: HTMLElement,source: ChatSource){
    const sourceKey=getArchiveSourceTargetKey(source);
    const containerTarget=getArchiveHighlightContainer(target);
    if(shouldUseContainerHighlight(containerTarget,source)){
      if(
        activeArchiveContainerHighlight&&
        activeArchiveContainerHighlight.isConnected&&
        activeArchiveContainerHighlightKey===sourceKey&&
        containerTarget===activeArchiveContainerHighlight
      ){
        return activeArchiveContainerHighlight;
      }
      clearArchiveInlineHighlight();
      clearArchiveContainerHighlight();
      containerTarget.classList.add('archive-container-highlight','archive-container-highlight-pulse');
      activeArchiveContainerHighlight=containerTarget;
      activeArchiveContainerHighlightKey=sourceKey;
      setTimeout(()=>{
        if(activeArchiveContainerHighlight===containerTarget){
          containerTarget.classList.remove('archive-container-highlight-pulse');
        }
      },1700);
      return containerTarget;
    }
    if(
      activeArchiveInlineHighlight&&
      activeArchiveInlineHighlight.isConnected&&
      activeArchiveInlineHighlightKey===sourceKey&&
      target.contains(activeArchiveInlineHighlight)
    ){
      return activeArchiveInlineHighlight;
    }
    clearArchiveInlineHighlight();
    const match=findArchiveTextMatch(target,source);
    if(!match){
      highlightChatJumpElement(target);
      return target;
    }
    const range=document.createRange();
    range.setStart(match.node,match.start);
    range.setEnd(match.node,match.start+match.length);
    const mark=document.createElement('mark');
    mark.className='archive-inline-highlight archive-inline-highlight-pulse';
    try{
      range.surroundContents(mark);
    }catch(e){
      flashArchiveTarget(target);
      return target;
    }
    activeArchiveInlineHighlight=mark;
    activeArchiveInlineHighlightKey=sourceKey;
    setTimeout(()=>{
      if(activeArchiveInlineHighlight===mark){
        mark.classList.remove('archive-inline-highlight-pulse');
      }
    },1700);
    return mark;
  }

  function getActiveArchiveAnchorForSource(source: ChatSource){
    const sourceKey=getArchiveSourceTargetKey(source);
    if(
      activeArchiveContainerHighlight&&
      activeArchiveContainerHighlight.isConnected&&
      activeArchiveContainerHighlightKey===sourceKey
    ){
      return activeArchiveContainerHighlight;
    }
    if(
      activeArchiveInlineHighlight&&
      activeArchiveInlineHighlight.isConnected&&
      activeArchiveInlineHighlightKey===sourceKey
    ){
      return activeArchiveInlineHighlight;
    }
    const fallback=findArchiveTarget(source);
    return fallback&&fallback.isConnected?fallback:null;
  }

  function refreshArchiveTextSource(source: ChatSource,options: {scroll?:boolean;flash?:boolean; behavior?: ScrollBehavior; block?:ScrollLogicalPosition}){
    const resolved=findArchiveTarget(source);
    if(!resolved) return null;
    const highlightTarget=source?.locator?.type==='text'
      ? highlightArchiveTextTarget(resolved,source)
      : resolved;
    const scrollTarget=highlightTarget||resolved;
    if(options?.scroll){
      scrollTarget.scrollIntoView({
        behavior:options.behavior||'smooth',
        block:options.block||'center'
      });
    }
    setChatSourceReturnAnchor({
      getElement:()=>getActiveArchiveAnchorForSource(source)
    });
    if(options?.flash&&source?.locator?.type!=='text') highlightChatJumpElement(resolved);
    return scrollTarget;
  }

  function scheduleArchiveTextSourceRefresh(source: ChatSource){
    clearArchiveHighlightRefreshTimers();
    const token=++archiveHighlightRefreshToken;
    [120,340,820,1680].forEach(delay=>{
      const timer=setTimeout(()=>{
        if(token!==archiveHighlightRefreshToken) return;
        refreshArchiveTextSource(source,{scroll:false,flash:false});
      },delay);
      archiveHighlightRefreshTimers.push(timer);
    });
  }

  function findArchiveTarget(source: ChatSource){
    const locator=source?.locator||{};
    if(locator.type==='event') return null;
    if(locator.type==='outside-doc') return locator.docIdx==null?null:getOutsideDocRow(locator.docIdx);
    const pageRoot=locator.pageId?document.getElementById(locator.pageId):null;
    if(locator.sectionId){
      const sectionEl=document.getElementById(locator.sectionId);
      if(sectionEl){
        const exactMatch=findArchiveTextMatch(sectionEl,source);
        if(exactMatch) return getArchiveHighlightContainer(exactMatch.node.parentElement||sectionEl);
        return getArchiveHighlightContainer(sectionEl);
      }
    }
    const scope=pageRoot||document;
    const candidates=getArchiveCandidateElements(scope);
    const titleNeedle=normalizeSearchText(source?.title||locator.heading).toLowerCase();
    const snippetNeedle=normalizeSearchText(source?.snippet||locator.query).toLowerCase();
    const textNeedle=normalizeSearchText(locator.matchText).toLowerCase();
    const highlightNeedle=normalizeSearchText(locator.highlightText).toLowerCase();
    let best=null;
    let bestScore=0;
    candidates.forEach(el=>{
      const text=normalizeSearchText(el.textContent||'').toLowerCase();
      if(!text) return;
      let score=0;
      if(textNeedle&&text.includes(textNeedle)) score+=18;
      if(highlightNeedle&&text.includes(highlightNeedle)) score+=14;
      if(titleNeedle&&text.includes(titleNeedle)) score+=10;
      if(snippetNeedle){
        if(text.includes(snippetNeedle)) score+=12;
        else{
          const sample=snippetNeedle.slice(0,90);
          if(sample&&text.includes(sample)) score+=8;
        }
      }
      if(score<=bestScore) return;
      bestScore=score;
      best=getArchiveHighlightContainer(el);
    });
    return best;
  }

  function restoreChatSourceView(){
    if(!chatSourceReturnState) return;
    const next=chatSourceReturnState;
    chatSourceReturnState=null;
    clearChatSourceReturnAnchor();
    if(next.view==='widget'){
      if(typeof window.showPage==='function'&&next.page&&getCurrentPageName()!==next.page){
        window.showPage(next.page);
      }
      setTimeout(()=>{
        if(typeof window.openFloatingChatPanel==='function') window.openFloatingChatPanel();
      },80);
      return;
    }
    if(typeof window.showPage==='function'){
      window.showPage('chat',next.chatOriginPage||next.page||'home');
    }
  }

  function navigateToArchiveSource(source: ChatSource){
    const locator=source?.locator||{};
    const currentPage=getCurrentPageName();
    if (archiveChanged && locator.imported) {
      const url=locator.type==='event' ? '/map/event/'+locator.eventId+'?details=1'
        : '/time/outside/overview?year='+locator.year+'&event='+locator.docIdx;
      window.open(url,'_blank','noopener');
      return;
    }
    const fallbackChatOrigin=window.chatOriginPage || 'home';
    clearChatSourceReturnAnchor();
    chatSourceReturnState=state.panelOpen
      ? {view:'widget',page:currentPage}
      : {view:'page',page:currentPage,chatOriginPage:fallbackChatOrigin};
    if(state.panelOpen&&typeof window.closeFloatingChatPanel==='function'){
      window.closeFloatingChatPanel();
    }
    if(locator.type==='event'&&Number.isFinite(Number(locator.eventId))){
      if(locator.pageId==='page-timeline2'&&typeof window.openTimeline2View==='function'){
        window.openTimeline2View('overview', Number.isFinite(Number(locator.year))?Number(locator.year):null, currentPage, Number(locator.eventId));
        setTimeout(()=>{
          attachChatReturnToTimelineEvent(Number(locator.eventId),0);
        },currentPage==='timeline2'?240:380);
        return;
      }
      window.selectEvent(Number(locator.eventId),{
        zoomIn:animateChatJump(),
        onPopup(popup){
          const title=popup.querySelector<HTMLElement>('.popup-title');
          if(title) setChatSourceReturnAnchor({persistHighlight:true,getElement:()=>title});
        }
      });
      return;
    }
    if(locator.type==='outside-doc'&&Number.isFinite(Number(locator.docIdx))){
      const id=Number(locator.docIdx);
      const origin=chatSourceReturnState;
      // openOutsideSearchResult already opens Time. A second page switch cancels its fade.
      return window.openOutsideSearchResult(id,Number(locator.year)).then(()=>{
        if(chatSourceReturnState!==origin || getCurrentPageName()!=='timeline2') return;
        setChatSourceReturnAnchor({persistHighlight:true,getElement:()=>getOutsideDocRow(id)});
      });
      return;
    }
    const target=findArchiveTarget(source);
    const targetPage=getPageNameFromId(locator.pageId||target?.closest('.page')?.id||'page-home');
    if(typeof window.showPage==='function'&&currentPage!==targetPage){
      window.showPage(targetPage as SitePage);
    }
    const discoursePanel=targetPage==='discourse'?target?.closest('.dc-platform-panel'):null;
    const discourseTab=discoursePanel
      ? document.querySelector<HTMLElement>('#page-discourse .dc-ptab[data-panel="'+discoursePanel.id.replace('dc-panel-','')+'"]')
      : null;
    const switchedPanel=Boolean(discourseTab&&!discourseTab.classList.contains('on'));
    if(switchedPanel) discourseTab?.click();
    const reveal=()=>{
      refreshArchiveTextSource(source,{scroll:true,behavior:'smooth',flash:true});
      scheduleArchiveTextSourceRefresh(source);
    };
    setTimeout(reveal, switchedPanel?560:(currentPage===targetPage?40:180));
  }
  window.handleChatArchiveSourceJump=function(turnId,sourceIndex){
    const targetTurn=findTurnById(turnId);
    const targetSource=targetTurn?.sources?.[Number(sourceIndex)];
    if(targetSource) navigateToArchiveSource(targetSource);
  };

  function bindSourceJumpDelegation(thread: HTMLElement){
    if(!thread||thread._chatSourceJumpBound) return;
    thread._chatSourceJumpBound=true;
    thread.addEventListener('click',event=>{
      const actionBtn=(event.target as HTMLElement).closest<HTMLElement>('.chat-turn-action');
      if(actionBtn){
        const actionIndex=Number(actionBtn.getAttribute('data-action-index'));
        const targetTurn=findTurnById(actionBtn.getAttribute('data-turn-id'));
        const action=targetTurn?.actions?.[actionIndex];
        if(
          action?.kind==='engine-search-choice'&&action.value&&
          state.pendingEngineSearch?.turnId===targetTurn?.id
        ){
          submitQuestion(action.value);
        }
        return;
      }
      const btn=(event.target as HTMLElement).closest<HTMLElement>('.chat-source-jump');
      if(!btn) return;
      const sourceIndex=Number(btn.getAttribute('data-source-index'));
      const targetTurn=findTurnById(btn.getAttribute('data-turn-id'));
      const targetSource=targetTurn?.sources?.[sourceIndex];
      if(targetSource) navigateToArchiveSource(targetSource);
    });
  }

// #endregion

// #region 07-widget-layout
  function clamp(value: number,min: number,max: number){
    return Math.max(min,Math.min(max,value));
  }

  function isAdaptiveTouchChatLayout(){
    return document.documentElement.classList.contains('phone-app') || document.documentElement.classList.contains('tablet-app');
  }

  function getVisualViewportMetrics(){
    const vv=window.visualViewport;
    const width=Math.max(0,vv?.width||window.innerWidth||0);
    const height=Math.max(0,vv?.height||window.innerHeight||0);
    const left=vv?.offsetLeft||0;
    const top=vv?.offsetTop||0;
    return {
      width,
      height,
      left,
      top,
      right:left+width,
      bottom:top+height
    };
  }

  function syncPageChatViewport(){
    const page=document.getElementById('page-chat');
    const content=document.getElementById('content');
    if(!page||!content){
      return;
    }
    const viewport=getVisualViewportMetrics();
    const tablet=document.documentElement.classList.contains('tablet-app');
    // Without a keyboard, let CSS fill the viewport. The entrance animation moves
    // the shell, so measuring it here can leave a permanent gap on phones.
    if(!isAdaptiveTouchChatLayout()||window.innerHeight-viewport.height<=(tablet?120:1)){
      page.style.removeProperty('--chat-page-visible-height');
      page.style.removeProperty('height');
      return;
    }
    const contentRect=content.getBoundingClientRect();
    const height=viewport.bottom-contentRect.top;
    const visibleHeight=tablet?Math.max(260,height):clamp(height,260,Math.max(260,contentRect.height));
    page.style.setProperty('--chat-page-visible-height',visibleHeight+'px');
    page.style.height=visibleHeight+'px';
  }

  function syncChatViewportLayout(opts: {scroll?: boolean} = {}){
    syncPageChatViewport();
    if(state.panelOpen) positionPanel();
    if(opts?.scroll===false) return;
    requestAnimationFrame(()=>{
      scrollThreadToBottom(els.widgetThread,{force:true});
      scrollThreadToBottom(els.pageThread,{force:true});
      refreshRailLayout(els.widgetThread, els.widgetRail);
      refreshRailLayout(els.pageThread, els.pageRail);
    });
  }

  function applyFabPos(nextPos: {x:number;y:number}){
    const size=els.fab.offsetWidth||18;
    const x=clamp(nextPos.x,8,Math.max(8,window.innerWidth-size-8));
    const y=clamp(nextPos.y,8,Math.max(8,window.innerHeight-size-8));
    state.fabPos={x,y};
    els.fab.style.left=x+'px';
    els.fab.style.bottom='auto';
    els.fab.style.top=y+'px';
    if(state.panelOpen) positionPanel();
    if(els.welcome&&!els.welcome.hidden) positionWelcome();
  }

  function positionWelcome(){
    if(!els.welcome||els.welcome.hidden) return;
    const fab=els.fab.getBoundingClientRect();
    const width=els.welcome.offsetWidth;
    const height=els.welcome.offsetHeight;
    const left=clamp(fab.left,12,Math.max(12,window.innerWidth-width-12));
    const top=fab.top-height-12>=12 ? fab.top-height-12 : fab.bottom+12;
    els.welcome.style.left=left+'px';
    els.welcome.style.top=clamp(top,12,Math.max(12,window.innerHeight-height-12))+'px';
  }

  let welcomePage='';
  function maybeShowWelcome(){
    if(state.welcomeDismissed) return;
    const introVisible=['kiruna-intro-pending','kiruna-intro-revealing']
      .some(name=>document.body.classList.contains(name));
    if(introVisible) return;
    if(els.welcome.hidden){
      welcomePage=getCurrentPageName();
      els.welcome.hidden=false;
      positionWelcome();
    }else if(getCurrentPageName()!==welcomePage){
      dismissWelcome();
    }
  }
  const welcomeObserver=new MutationObserver(maybeShowWelcome);

  function dismissWelcome(){
    state.welcomeDismissed=true;
    if(els.welcome) els.welcome.hidden=true;
    welcomeObserver.disconnect();
  }

  function positionPanel(){
    const viewport=getVisualViewportMetrics();
    const phone=document.documentElement.classList.contains('phone-nav');
    const inset=phone||isAdaptiveTouchChatLayout() ? 10 : 16;
    // Leave room for the default launcher. A soft keyboard can move the visible edge higher.
    const bottom=state.fabPos ? viewport.bottom-inset : Math.min(viewport.bottom-inset,els.fab.offsetTop-12);
    const top=phone ? viewport.top : Math.max(viewport.top,els.nav.offsetHeight);
    const available=Math.max(0,bottom-top-inset);
    const availableWidth=viewport.width-2*inset;
    const width=phone ? availableWidth : Math.min(480,availableWidth);
    const height=Math.min(available,phone ? viewport.height*.85 : 700);
    els.panel.style.width=width+'px';
    els.panel.style.height=height+'px';
    els.panel.style.left=(viewport.left+inset)+'px';
    els.panel.style.top=(bottom-height)+'px';
    scheduleChatEmptyOverlapState();
  }

  function openPanel(){
    dismissWelcome();
    state.panelOpen=true;
    document.documentElement.classList.add('chat-widget-open');
    acknowledgeChatFabNotice();
    els.fab.classList.add('open');
    positionPanel();
    els.panel.classList.add('open');
    els.panel.setAttribute('aria-hidden','false');
    renderChatViews();
    syncChatViewportLayout({scroll:false});
    setTimeout(()=>{
      els.widgetInput.focus();
      syncChatViewportLayout();
    },80);
  }

  function closePanel(){
    state.panelOpen=false;
    document.documentElement.classList.remove('chat-widget-open');
    els.panel.classList.remove('open');
    els.fab.classList.remove('open');
    els.panel.classList.remove('chat-empty-overlap-hidden');
    els.panel.setAttribute('aria-hidden','true');
    syncChatViewportLayout({scroll:false});
  }

  window.closeFloatingChatPanel=closePanel;
  window.openFloatingChatPanel=openPanel;

  function togglePanel(){
    if(state.panelOpen) closePanel();
    else openPanel();
  }

  function normalizeTextareaHeight(textarea: HTMLTextAreaElement){
    if(!textarea)return;
    textarea.style.height='0px';
    textarea.style.height=Math.min(textarea.scrollHeight,144)+'px';
  }

  function syncWidgetDraftState(){
    if(!els.widgetThread) return;
    const hasDraft=!!normalizeSearchText(els.widgetInput?.value||'');
    els.widgetThread.classList.toggle('chat-has-draft',hasDraft);
  }

  function rectsOverlap(a: DOMRect,b: DOMRect,pad: number){
    const gap=pad||0;
    if(!a||!b||!a.width||!a.height||!b.width||!b.height) return false;
    return a.left < b.right + gap &&
      a.right > b.left - gap &&
      a.top < b.bottom + gap &&
      a.bottom > b.top - gap;
  }

  function updateChatRailClipState(rail: HTMLElement,form: HTMLFormElement){
    if(!rail||!form){
      return;
    }
    if(rail===els.pageRail&&document.querySelector<HTMLElement>('#page-chat .chat-page-shell')?.classList.contains('board-expanded')){
      rail.style.removeProperty('--chat-rail-bottom-cut');
      return;
    }
    const railRect=rail.getBoundingClientRect();
    const formRect=form.getBoundingClientRect();
    if(!railRect.width||!railRect.height||!formRect.width||!formRect.height){
      rail.style.removeProperty('--chat-rail-bottom-cut');
      return;
    }
    const overlap=Math.max(0,railRect.bottom-formRect.top);
    if(overlap>0){
      rail.style.setProperty('--chat-rail-bottom-cut',Math.ceil(overlap+1)+'px');
    }else{
      rail.style.removeProperty('--chat-rail-bottom-cut');
    }
  }

  function updateChatEmptyOverlapState(){
    if(!els.panel||!els.widgetThread) return;
    const adaptive=document.documentElement.classList.contains('phone-app')||
      document.documentElement.classList.contains('tablet-app');
    if(!adaptive||!state.panelOpen){
      els.panel.classList.remove('chat-empty-overlap-hidden');
      return;
    }

    els.panel.classList.remove('chat-empty-overlap-hidden');
    if(!threadHasOnlyEmptyState(els.widgetThread)){
      return;
    }

    const card=els.widgetThread.querySelector<HTMLElement>('.chat-empty-card');
    if(!card){
      return;
    }

    const cardRect=card.getBoundingClientRect();
    const railRect=els.widgetRail?.getBoundingClientRect();
    const formRect=els.widgetForm?.getBoundingClientRect();
    const shouldHide=rectsOverlap(cardRect,railRect,10)||rectsOverlap(cardRect,formRect,10);
    els.panel.classList.toggle('chat-empty-overlap-hidden',shouldHide);
  }

  function scheduleChatEmptyOverlapState(){
    requestAnimationFrame(()=>{
      requestAnimationFrame(()=>{
        updateChatRailClipState(els.widgetRail,els.widgetForm);
        updateChatRailClipState(els.pageRail,els.pageForm);
        updateChatEmptyOverlapState();
      });
    });
  }

  function threadHasOnlyEmptyState(thread: HTMLElement){
    if(!thread||state.turns.length) return false;
    return thread.classList.contains('chat-empty-thread')||
      (!!thread.querySelector<HTMLElement>('.chat-empty')&&!thread.querySelector<HTMLElement>('.chat-turn'));
  }

  function scrollThreadToBottom(thread: HTMLElement,opts: {force?: boolean} = {}){
    if(!thread)return;
    if(threadHasOnlyEmptyState(thread)){
      thread.scrollTop=0;
      syncRailActive(thread, thread._chatRail);
      return;
    }
    if(state.activeTurnId&&!opts?.force) return;
    // Keep the answer in view even when its source cards fill several screens.
    const reply=thread.lastElementChild as HTMLElement;
    const question=reply?.previousElementSibling as HTMLElement;
    const start=question&&question.offsetHeight<thread.clientHeight/3?question:reply;
    // Align the question bubble with its marker below the previous jump target.
    const inset=thread===els.pageThread&&start===question&&question?.previousElementSibling?30:8;
    thread.scrollTop=start?Math.max(0,start.offsetTop-inset):thread.scrollHeight;
    syncRailActive(thread, thread._chatRail);
  }

// #endregion

// #region 08-turn-rails
  function buildTurnMarkers(){
    return state.turns
      .filter(turn=>turn.role==='user')
      .map(turn=>({id:turn.id,question:turn.text||''}));
  }

  function renderPageSourceRail(){
    const rail=els.pageSourceRail;
    const links=state.turns.flatMap(turn=>
      turn.role==='assistant'&&!turn.pending&&Array.isArray(turn.sources)
        ? turn.sources.slice(0,MAX_SOURCE_CARDS).flatMap((source,index)=>
            source&&!sourceIsExternalResource(source)?[{turnId:turn.id,index,source}]:[])
        : []
    );
    rail.innerHTML=links.length
      ? '<div class="chat-source-rail-list">'+links.map(({turnId,index,source})=>
          '<button class="chat-source-rail-link" type="button" data-turn-id="'+escapeHtml(turnId)+'" data-source-index="'+index+'" title="'+escapeHtml(source.title||'Archive source')+'">'+
            '<span class="chat-source-rail-text">'+escapeHtml(source.title||'Archive source')+'</span>'+
          '</button>'
        ).join('')+'</div>'
      : '<p class="chat-source-rail-empty">Archive links appear here when a reply finds a match.</p>';
  }

  function findTurnEl(thread: HTMLElement, turnId: string | null){
    if(!thread||!turnId) return null;
    return thread.querySelector<HTMLElement>('.chat-turn[data-turn-id="'+turnId+'"]');
  }

  function bumpTurnBubble(turn: HTMLElement){
    if(!turn) return;
    const bubble=turn.querySelector<HTMLElement>('.chat-bubble');
    if(!bubble) return;
    bubble.classList.remove('chat-bubble-bump');
    bubble.getBoundingClientRect();
    bubble.classList.add('chat-bubble-bump');
    clearTimeout(turn._chatBubbleBumpTimer);
    turn._chatBubbleBumpTimer=setTimeout(()=>{
      bubble.classList.remove('chat-bubble-bump');
    },360);
  }

  function setRailActive(rail: HTMLElement, turnId: string | null){
    if(!rail) return;
    rail.querySelectorAll<HTMLElement>('.chat-node-btn').forEach(btn=>{
      btn.classList.toggle('active', btn.getAttribute('data-turn-id')===turnId);
    });
  }

  function syncAllRailStates(){
    syncRailActive(els.widgetThread, els.widgetRail);
    refreshRailLayout(els.pageThread, els.pageRail);
  }

  function syncRailActive(thread: HTMLElement, rail?: HTMLElement){
    if(!rail) return;
    if(state.activeTurnId && !state.turns.some(turn=>turn.id===state.activeTurnId)){
      clearChatActiveTurn(true);
      return;
    }
    let activeId=state.activeTurnId;
    if(!activeId&&rail===els.pageRail){
      const focus=thread.getBoundingClientRect().top+Math.max(24,thread.clientHeight*0.2);
      const questions=[...thread.querySelectorAll<HTMLElement>('.chat-turn.user')];
      const atEnd=thread.scrollTop+thread.clientHeight>=thread.scrollHeight-2;
      // Keep the current question active throughout a long reply.
      let current=questions[0];
      for(const turn of questions){
        const bubble=turn.querySelector<HTMLElement>('.chat-bubble')||turn;
        if(!atEnd&&bubble.getBoundingClientRect().top>focus+2) break;
        current=turn;
      }
      activeId=current?.dataset.turnId||null;
    }
    setRailActive(rail,activeId);
  }

  function pinQuestionPair(positions: {btn: HTMLElement; center:number}[],scrollTop: number,height: number){
    const index=positions.findIndex(item=>item?.btn.classList.contains('active'));
    if(index<0||height<32) return;
    const current=positions[index], previous=positions[index-1];
    // Leave room for both 30px hit targets, even when the question scrolls away.
    const top=scrollTop+16, bottom=scrollTop+height-16;
    const gap=previous&&height>=64?Math.min(36,height-32):0;
    current.center=clamp(current.center,top+gap,bottom);
    if(gap) previous.center=clamp(previous.center,top,current.center-gap);
  }

  function refreshRailLayout(thread: HTMLElement, rail?: HTMLElement){
    if(!thread||!rail) return;
    if(rail===els.pageRail){
      rail.style.removeProperty('height');
      const track=rail.querySelector<HTMLElement>('.chat-node-track');
      const trackHeight=Math.max(thread.scrollHeight,rail.clientHeight)+'px';
      if(track&&track.style.height!==trackHeight) track.style.height=trackHeight;
      if(Math.abs(rail.scrollTop-thread.scrollTop)>1){
        rail.scrollTop=thread.scrollTop;
        rail._chatSyncedScrollTop=rail.scrollTop;
      }
      syncRailActive(thread,rail);
    }else{
      rail.style.height=thread.clientHeight+'px';
    }
    const railRect=rail.getBoundingClientRect();
    const threadTop=thread.getBoundingClientRect().top;
    const railHeight=rail.clientHeight||thread.clientHeight||0;
    const positions=[...rail.querySelectorAll<HTMLElement>('.chat-node-btn')].map(btn=>{
      const turn=findTurnEl(thread, btn.getAttribute('data-turn-id'));
      if(!turn) return null;
      const bubble=turn.querySelector<HTMLElement>('.chat-bubble')||turn;
      const rect=bubble.getBoundingClientRect();
      const rawCenter=rect.top+rect.height/2-(rail===els.pageRail?threadTop-thread.scrollTop:railRect.top);
      const center=rail===els.pageRail?rawCenter:clamp(rawCenter,12,Math.max(12,railHeight-12));
      return {btn,center,rawCenter};
    }).filter(position=>position!==null);
    if(rail===els.pageRail) pinQuestionPair(positions,thread.scrollTop,railHeight);
    positions.forEach(position=>{
      position.btn.classList.toggle('is-pinned',rail===els.pageRail&&position.center!==position.rawCenter);
      position.btn.style.top=position.center+'px';
    });
    if(rail!==els.pageRail) syncRailActive(thread,rail);
  }

  function ensureThreadSyncBinding(thread: HTMLElement){
    if(!thread||thread._chatSyncBound) return;
    thread._chatSyncBound=true;
    thread.addEventListener('scroll',()=>{
      if(thread._chatSyncFrame) return;
      thread._chatSyncFrame=requestAnimationFrame(()=>{
        thread._chatSyncFrame=undefined;
        refreshRailLayout(thread,thread._chatRail);
      });
    },{passive:true});
  }

  function attachRail(rail: HTMLElement, thread: HTMLElement){
    if(!rail||!thread) return;
    rail.classList.toggle('is-empty', !state.turns.length);
    if(!state.turns.length){
      clearChatActiveTurn(true);
      rail.innerHTML='';
      thread._chatRail=rail;
      if(rail===els.pageRail){
        rail.style.removeProperty('height');
      }else{
        rail.style.height=thread.clientHeight+'px';
      }
      syncRailActive(thread,rail);
      return;
    }
    const markers=buildTurnMarkers();
    const buttons=markers.map((marker,index)=>'<button class="chat-node-btn" type="button" data-turn-id="'+escapeHtml(marker.id)+'" aria-label="Jump to question '+(index+1)+': '+escapeHtml(marker.question)+'" title="'+escapeHtml(marker.question)+'">'+(rail===els.pageRail?'<span>'+String(index+1).padStart(2,'0')+'</span>':'')+'</button>').join('');
    rail.innerHTML=rail===els.pageRail?'<div class="chat-node-track">'+buttons+'</div>':buttons;
    rail.querySelectorAll<HTMLElement>('.chat-node-btn').forEach(btn=>{
      btn.addEventListener('click',()=>{
        const turnId=btn.dataset.turnId;
        if(!turnId)return;
        pulseChatActiveTurn(turnId,500);
        const target=findTurnEl(thread,turnId);
        if(!target) return;
        bumpTurnBubble(target);
        const bubble=target.querySelector<HTMLElement>('.chat-bubble')||target;
        const bubbleRect=bubble.getBoundingClientRect();
        const threadRect=thread.getBoundingClientRect();
        const offset=thread.scrollTop + (bubbleRect.top-threadRect.top) - Math.max(24, thread.clientHeight*0.2);
        thread.scrollTo({top:Math.max(0,offset),behavior:'smooth'});
        setTimeout(()=>bumpTurnBubble(target),160);
      });
    });
    thread._chatRail=rail;
    ensureThreadSyncBinding(thread);
    if(rail===els.pageRail&&!rail._chatScrollBound){
      rail._chatScrollBound=true;
      rail.addEventListener('scroll',()=>{
        // Mirrored scroll events must not interrupt the thread's smooth question jump.
        if(rail.scrollTop===rail._chatSyncedScrollTop) return;
        if(Math.abs(thread.scrollTop-rail.scrollTop)>1) thread.scrollTop=rail.scrollTop;
      },{passive:true});
    }
    refreshRailLayout(thread,rail);
  }

// #endregion

// #region 09-source-dates
  function formatSeenDate(raw: string){
    if(!raw) return 'Recent';
    const compact=String(raw).trim();
    const simpleMatch=compact.match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
    if(simpleMatch){
      const [,yy,mm,dd,hh='00',mi='00',ss='00']=simpleMatch;
      const date=new Date(+yy,+mm-1,+dd,+hh,+mi,+ss);
      return new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric'}).format(date);
    }
    const match=compact.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
    if(!match) return compact;
    const [,yy,mm,dd,hh,mi,ss]=match;
    const date=new Date(Date.UTC(+yy,+mm-1,+dd,+hh,+mi,+ss));
    return new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric'}).format(date);
  }

// #endregion

// #region 10-rendering
  function updateTurn(turnId: string,patch: Partial<ChatTurn>){
    state.turns=state.turns.map(turn=>turn.id===turnId?Object.assign({},turn,patch):turn);
  }

  function setPendingEngineSearch(nextSearch: ChatSearch | null){
    if(state.pendingEngineSearch?.turnId) updateTurn(state.pendingEngineSearch.turnId,{actions:[]});
    state.pendingEngineSearch=nextSearch||null;
  }

  function renderThread(thread: HTMLElement) {
    if (!thread) return;
    const empty = !state.turns.length;
    const page = thread === els.pageThread;
    const hidePrompt = !page && document.documentElement.classList.contains('phone-app') && thread.classList.contains('chat-has-draft');
    thread.classList.toggle('chat-empty-thread', empty);
    // Keep the DOM in sync before measuring the rail and adjusting scroll positions.
    render(h(ChatThread, { turns: state.turns, page, hidePrompt, temporary: Boolean(window.KirunaSessionEntries?.length), limit: MAX_SOURCE_CARDS, formatSeenDate }), thread);
    if (empty) thread.scrollTop = 0;
    else scrollThreadToBottom(thread);
  }

  function renderChatViews(){
    syncWidgetDraftState();
    renderThread(els.widgetThread);
    renderThread(els.pageThread);
    renderPageSourceRail();
    bindSourceJumpDelegation(els.widgetThread);
    bindSourceJumpDelegation(els.pageThread);
    attachRail(els.widgetRail, els.widgetThread);
    attachRail(els.pageRail, els.pageThread);
    [els.widgetSend,els.pageSend].forEach(button=>{
      if(!button) return;
      button.disabled=state.requestInFlight;
      button.classList.toggle('is-loading', state.requestInFlight);
      button.setAttribute('aria-label', state.requestInFlight?'Sending':'Send');
      button.setAttribute('title', state.requestInFlight?'Sending':'Send');
    });
    [els.widgetInput,els.pageInput].forEach(textarea=>normalizeTextareaHeight(textarea));
    scheduleChatEmptyOverlapState();
  }

  async function submitQuestion(rawQuestion: string){
    const question=String(rawQuestion||'').trim();
    if(!question||state.requestInFlight) return;
    clearChatActiveTurn(true);
    state.requestInFlight=true;
    markChatThinking();
    startLoadingTimer();
    const pendingEngineSearch=state.pendingEngineSearch;
    if(pendingEngineSearch&&!isAffirmativeReply(question)&&!isNegativeReply(question)){
      setPendingEngineSearch(null);
    }
    const imports=window.KirunaSessionEntries;
    const history=imports?.length ? [] : buildRequestHistory();

    state.turns=state.turns.concat([
      {id:makeId('user'),role:'user',text:question,sources:[]},
      {id:makeId('assistant'),role:'assistant',text:'',pending:true,sources:[]}
    ]).slice(-CHAT_MAX_TURNS);
    const pendingTurn=state.turns[state.turns.length-1];
    renderChatViews();
    scrollThreadToBottom(els.widgetThread,{force:true});
    scrollThreadToBottom(els.pageThread,{force:true});

    [els.widgetInput,els.pageInput].forEach(textarea=>{
      if(!textarea) return;
      textarea.value='';
      normalizeTextareaHeight(textarea);
    });

    try{
      if(pendingEngineSearch&&(isAffirmativeReply(question)||isNegativeReply(question))){
        const accepted=isAffirmativeReply(question);
        // Keep navigation in the submit/click gesture so browsers allow the new tab.
        if(accepted) window.open(getExternalSearchUrl(pendingEngineSearch.question),'_blank','noopener,noreferrer');
        setPendingEngineSearch(null);
        updateTurn(pendingTurn.id,{
          pending:false,text:buildEngineSearchReply(pendingEngineSearch.question,accepted),sources:[]
        });
        return;
      }
      let failure: "limited"|"unavailable"|undefined;
      if(await hasLiveChatApi()){
        const result=await requestAssistantPayload(CHAT_API_ENDPOINT,{question,history}).catch(():null=>null);
        const payload=result?.payload;
        if(result?.response.ok&&hasAiAnswerPayload(payload)){
          // Search temporary records in this tab only, never add them to the model prompt.
          const local=imports?.length ? searchArchiveIndex(question,createArchiveIndex(imports),2)
            .map(hit=>({...archiveSourceFromHit(hit),domain:'Workplace'})) : [];
          const references=payload.sources??[];
          const web=references.filter(isWebCitation).slice(0,MAX_SOURCE_CARDS-local.length);
          const sources=[
            ...trimSourcesForTurn([...local,...references.filter(isLocatableArchiveSource)],MAX_SOURCE_CARDS-web.length),
            ...web
          ];
          if(sources.some(source=>source.locator?.imported&&source.domain==='Workplace')){
            payload.answer+='\n\n'+localizeForQuestion(question,{
              zh:'下方还列出了匹配的 Workplace 记录，仅供本地查阅。',
              it:'Le voci di Workplace qui sotto sono risultati locali, esclusi dalla risposta AI.',
              en:'Matching Workplace records below are local results. The AI did not use them.'
            });
          }
          if(!payload.offer_google && payload.mode!=='hybrid' && sources.some(isLocatableArchiveSource)){
            updateTurn(pendingTurn.id,{pending:false,text:payload.answer,sources});
          }else{
            offerEngineSearch(question,pendingTurn.id,payload.answer,sources);
          }
          return;
        }
        failure=result?.response.status===429?"limited":"unavailable";
      }
      try {
        await loadArchiveIndex();
      } catch {
        updateTurn(pendingTurn.id,{pending:false, sources:[],text:localizeForQuestion(question,{
          en:'The local archive could not load. Please try again.',
          zh:'站内资料暂时无法加载，请重试。',
          it:'Impossibile caricare l’archivio locale. Riprova.'
        })});
        return;
      }
      showArchiveFallback(question,pendingTurn.id,failure);
    }finally{
      state.requestInFlight=false;
      stopLoadingTimer();
      markChatResponseReady();
      renderChatViews();
    }
  }

// #endregion

// #region 11-composer
  function bindComposer(form: HTMLFormElement,input: HTMLTextAreaElement){
    if(!form||!input) return;
    /* Detect if this input belongs to the floating widget vs the chat page */
    const isWidgetInput = input===els.widgetInput;
    form.addEventListener('submit',event=>{
      event.preventDefault();
      submitQuestion(input.value);
    });
    input.addEventListener('focus',()=>{
      syncChatViewportLayout();
      setTimeout(()=>syncChatViewportLayout(),120);
      setTimeout(()=>syncChatViewportLayout(),260);
    });
    input.addEventListener('blur',()=>setTimeout(()=>syncChatViewportLayout({scroll:false}),120));
    input.addEventListener('input',()=>{
      normalizeTextareaHeight(input);
      if(isWidgetInput) syncWidgetDraftState();
      if(isWidgetInput&&state.panelOpen) positionPanel();
      else syncChatViewportLayout();
    });
    input.addEventListener('keydown',event=>{
      if(event.isComposing || event.keyCode===229) return;
      if(event.key==='Enter'&&!event.shiftKey){
        event.preventDefault();
        form.requestSubmit();
      }
    });
    normalizeTextareaHeight(input);
  }

  function onFabPointerDown(event: PointerEvent){
    if(event.button!==undefined&&event.button!==0) return;
    state.drag={
      pointerId:event.pointerId,
      startX:event.clientX,
      startY:event.clientY,
      originX:state.fabPos?state.fabPos.x:els.fab.getBoundingClientRect().left,
      originY:state.fabPos?state.fabPos.y:els.fab.getBoundingClientRect().top,
      moved:false
    };
    els.fab.classList.add('dragging');
    try{els.fab.setPointerCapture(event.pointerId);}catch(e){}
  }

  function onFabPointerMove(event: PointerEvent){
    if(!state.drag||event.pointerId!==state.drag.pointerId) return;
    const dx=event.clientX-state.drag.startX;
    const dy=event.clientY-state.drag.startY;
    if(!state.drag.moved&&Math.abs(dx)<=4&&Math.abs(dy)<=4) return;
    state.drag.moved=true;
    state.suppressFabClick=true;
    applyFabPos({
      x:state.drag.originX+dx,
      y:state.drag.originY+dy
    });
  }

  function endFabDrag(event: PointerEvent){
    if(!state.drag||event.pointerId!==state.drag.pointerId) return;
    try{els.fab.releasePointerCapture(event.pointerId);}catch(e){}
    els.fab.classList.remove('dragging');
    state.drag=null;
  }

  els.fab.addEventListener('pointerdown',onFabPointerDown);
  els.fab.addEventListener('pointermove',onFabPointerMove);
  els.fab.addEventListener('pointerup',endFabDrag);
  els.fab.addEventListener('pointercancel',event=>{
    endFabDrag(event);
  });
  els.fab.addEventListener('click',event=>{
    if(state.suppressFabClick){
      state.suppressFabClick=false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if(!state.panelOpen){
      dismissWelcome();
      // Icon changes instantly to circle
      els.fab.classList.add('open');
      // Brief activation bounce
      els.fab.classList.add('activating');
      setTimeout(()=>{
        els.fab.classList.remove('activating');
        openPanel();
      },260);
    } else {
      togglePanel();
    }
  });
  els.fab.addEventListener('keydown',event=>{
    if(event.key==='Enter'||event.key===' '){
      event.preventDefault();
      togglePanel();
    }
  });

  els.panelClose.addEventListener('click',closePanel);
  document.querySelector<HTMLButtonElement>('#chat-welcome-close')?.addEventListener('click',dismissWelcome);
  document.querySelector<HTMLButtonElement>('#chat-welcome-ask')?.addEventListener('click',()=>{
    dismissWelcome();
    if(getCurrentPageName()==='chat') els.pageInput?.focus();
    else openPanel();
  });
  document.querySelector<HTMLButtonElement>('#chat-welcome-explore')?.addEventListener('click',()=>{
    dismissWelcome();
    window.showPage?.('archive',getCurrentPageName());
  });
  els.sourceReturnBtn?.addEventListener('click',()=>{
    if(chatSourceReturnAnchor?.workspace){
      document.querySelector<HTMLAnchorElement>('.workspace-link')?.click();
    }else{
      restoreChatSourceView();
    }
  });
  els.panelOpenPage.addEventListener('click',()=>{
    acknowledgeChatFabNotice();
    closePanel();
    const currentPage=getCurrentPageName();
    const originPage=currentPage!=='chat'?currentPage:'home';
    if(typeof window.showPage==='function') window.showPage('chat',originPage);
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&state.panelOpen) closePanel();
  });
  window.addEventListener('resize',()=>{
    if(state.fabPos) applyFabPos(state.fabPos);
    else if(!els.welcome.hidden) positionWelcome();
    refreshRailLayout(els.widgetThread, els.widgetRail);
    refreshRailLayout(els.pageThread, els.pageRail);
    syncChatViewportLayout({scroll:false});
  },{passive:true});
  if(window.visualViewport){
    window.visualViewport.addEventListener('resize',()=>{
      /* If widget input is focused (keyboard open/close), reposition panel */
      if(state.panelOpen&&document.activeElement===els.widgetInput){
        requestAnimationFrame(()=>positionPanel());
        return;
      }
      syncChatViewportLayout();
    },{passive:true});
    window.visualViewport.addEventListener('scroll',()=>{
      if(state.panelOpen&&document.activeElement===els.widgetInput){
        requestAnimationFrame(()=>positionPanel());
        return;
      }
      syncChatViewportLayout({scroll:false});
    },{passive:true});
  }

  bindComposer(els.widgetForm,els.widgetInput);
  bindComposer(els.pageForm,els.pageInput);
  els.pageSourceRail.addEventListener('click',event=>{
    const link=(event.target as HTMLElement).closest<HTMLElement>('.chat-source-rail-link');
    if(link?.dataset.turnId && link.dataset.sourceIndex!=null) window.handleChatArchiveSourceJump(link.dataset.turnId,link.dataset.sourceIndex);
  });
  if(!window.__kirunaSkipIntro){
    welcomeObserver.observe(document.body,{attributes:true,attributeFilter:['class']});
    setTimeout(maybeShowWelcome,500);
    // A cached page can be restored with the invitation still open.
    window.addEventListener('pagehide',dismissWelcome,{once:true});
  }
  renderChatViews();
  syncChatViewportLayout({scroll:false});
  window.refreshChatUI=()=>{
    renderChatViews();
    syncChatViewportLayout({scroll:false});
  };
  window.clearChatSourceReturnAnchor=clearChatSourceReturnAnchor;

  // Keep the guide controls and the scrolling panes alive across layout changes.
  (function(){
    const btn=requiredControl('chat-board-toggle',HTMLButtonElement);
    const shell=requiredChild(requiredElement('page-chat'),'.chat-page-shell');
    const hero=requiredChild(shell,'.chat-page-hero');
    const copy=requiredChild(hero,'.chat-page-copy');
    const guide=requiredChild(hero,'.chat-page-guide');
    const sources=els.pageSourceRail;
    const sidebar=document.createElement('div');
    const column=document.createElement('div');
    sidebar.className='chat-page-sidebar';
    column.className='chat-page-conversation';

    function syncColumns(){
      const desktop=!document.documentElement.classList.contains('compact-nav');
      if(desktop===sidebar.isConnected) return;
      if(desktop){
        sources.before(sidebar);
        els.pageThread.before(column);
        sidebar.append(guide,sources);
        column.append(copy,els.pageThread);
      }else{
        hero.append(copy,guide);
        sidebar.replaceWith(sources);
        column.replaceWith(els.pageThread);
      }
      requestAnimationFrame(()=>refreshRailLayout(els.pageThread,els.pageRail));
    }
    syncColumns();
    new MutationObserver(syncColumns).observe(document.documentElement,{attributes:true,attributeFilter:['class']});

    btn.addEventListener('click',()=>{
      if(sidebar.isConnected) return;
      const expanded=shell.classList.toggle('board-expanded');
      btn.setAttribute('aria-label', expanded ? 'Collapse chat' : 'Expand chat');
      btn.setAttribute('title',      expanded ? 'Collapse chat' : 'Expand chat');
      updateChatRailClipState(els.pageRail,els.pageForm);
      requestAnimationFrame(()=>refreshRailLayout(els.pageThread,els.pageRail));
      setTimeout(()=>refreshRailLayout(els.pageThread,els.pageRail),460);
    });
  })();
})();

// #endregion

initGuide();
