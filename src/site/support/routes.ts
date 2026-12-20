(function(){
  const basePath=typeof document.baseURI==='string'?new URL(document.baseURI).pathname.replace(/\/$/,''):'';
  const paths={home:'/',archive:'/map',timeline2:'/time/inside/overview',gallery:'/gallery',discourse:'/discourse/x/posts',chat:'/chat'};
  const panels:Record<string,string>={xpost:'/discourse/x/posts',xreply:'/discourse/x/replies',rpost:'/discourse/reddit/posts',rreply:'/discourse/reddit/replies'};
  const types=['all','urban','mine','infra','social','env','imported'];
  const range=window.KirunaArchiveData?.RANGE||{start:1900,end:2035,calendarYears:35};
  const positiveInteger=(value:unknown)=>/^\d+$/.test(String(value??''))&&Number.isSafeInteger(Number(value))&&Number(value)>0?Number(value):null;
  const validYear=(value:unknown)=>{
    const year=positiveInteger(value);
    return year!==null&&year>=range.start&&year<=range.end?year:null;
  };
  const calendarStart=(year:number)=>range.start+Math.floor((year-range.start)/range.calendarYears)*range.calendarYears;
  const calendarPages=()=>Math.ceil((range.end-range.start+1)/range.calendarYears);
  const timeViews=(source:string)=>source==='outside'?['overview','cards']:['overview','year','calendar'];
  function localPath(url: URL){
    return url.pathname===basePath?'/':url.pathname.startsWith(basePath+'/')?url.pathname.slice(basePath.length):url.pathname;
  }
  function isKnown(url: URL){
    const path=localPath(url).replace(/\/$/,'')||'/';
    return ['/', '/time', '/time/inside', '/time/outside'].includes(path)||Object.values(paths).includes(path)||
      /^\/map(?:\/event\/\d+)?$/.test(path)||
      /^\/gallery(?:\/(inside|outside)\/\d+)?$/.test(path)||
      /^\/time\/(inside|outside)\/(overview|year|calendar\d*|cards)$/.test(path)||
      path==='/discourse'||Object.values(panels).includes(path);
  }
  function parse(url: URL){
    const pathname=localPath(url);
    const parts=pathname.split('/').filter(Boolean);
    const params=url.searchParams;
    const state: SiteRoute={page:({map:'archive',time:'timeline2',gallery:'gallery',discourse:'discourse',chat:'chat'} as Record<string, SitePage>)[parts[0]]||'home'};
    if(state.page==='archive'){
      state.event=parts[1]==='event'?positiveInteger(parts[2]):null;
      state.view=params.get('view')==='calendar'?'calendar':'timeline';
      const type=params.get('type');
      state.type=type&&types.includes(type)?type:'all';
      state.details=params.get('details')==='1';
    }
    if(state.page==='timeline2'){
      state.source=parts[1]==='outside'?'outside':'inside';
      const pageMatch=state.source==='inside'?/^calendar(\d+)$/.exec(parts[2]||''):null;
      const calendarPage=pageMatch?positiveInteger(pageMatch[1]):null;
      const validCalendarPage=calendarPage!==null&&calendarPage<=calendarPages();
      state.view=validCalendarPage?'calendar':timeViews(state.source).includes(parts[2])?parts[2]:'overview';
      state.year=validYear(params.get('year'));
      state.event=positiveInteger(params.get('event'));
      if(state.source==='inside'&&state.view==='calendar')state.year=validCalendarPage
        ?range.start+(calendarPage-1)*range.calendarYears
        :calendarStart(state.year??range.start+range.calendarYears);
    }
    if(state.page==='discourse'){
      state.panel=Object.keys(panels).find(key=>panels[key]===pathname.replace(/\/$/,''))||'xpost';
      const compare=params.get('compare');
      state.compare=compare&&['sentiment','keywords'].includes(compare)?compare:null;
    }
    if(state.page==='gallery'){
      state.source=parts[1]==='outside'?'outside':'inside';
      state.item=positiveInteger(parts[2]);
    }
    return state;
  }
  function format(state: SiteRoute){
    let path=paths[state.page]||'/';
    const query=new URLSearchParams();
    if(state.page==='archive'){
      const event=positiveInteger(state.event);
      if(event!==null)path+='/event/'+event;
      if(state.view==='calendar')query.set('view','calendar');
      if(state.type&&types.includes(state.type)&&state.type!=='all')query.set('type',state.type);
      if(state.details===true)query.set('details','1');
    }
    if(state.page==='timeline2'){
      const source=state.source==='outside'?'outside':'inside';
      const view=state.view&&timeViews(source).includes(state.view)?state.view:'overview';
      path='/time/'+source+'/'+view;
      const year=validYear(state.year);
      if(source==='inside'&&view==='calendar'){
        const start=calendarStart(year??range.start+range.calendarYears);
        path='/time/inside/calendar'+(1+(start-range.start)/range.calendarYears);
      }else if(year!==null)query.set('year',String(year));
      const event=positiveInteger(state.event);
      if(event!==null)query.set('event',String(event));
    }
    if(state.page==='discourse'){
      path=panels[state.panel??'xpost']||panels.xpost;
      if(state.compare&&['sentiment','keywords'].includes(state.compare))query.set('compare',state.compare);
    }
    if(state.page==='gallery'){
      const item=positiveInteger(state.item);
      if(item!==null)path+='/'+(state.source==='outside'?'outside':'inside')+'/'+item;
    }
    const search=query.toString();
    return basePath+path+(search?'?'+search:'');
  }
  let restoring=false;
  let restoreToken=0;
  function write(state: SiteRoute,replace=false){
    if(restoring)return;
    const next=format(state);
    if(next===location.pathname+location.search)return;
    history[replace?'replaceState':'pushState']({},'',next);
  }
  function update(page: SitePage,patch: Partial<SiteRoute>,replace=false){
    if(!document.body.classList.contains('on-'+page))return;
    write({...parse(new URL(location.href)),...patch,page},replace);
  }
  async function restore(){
    const token=++restoreToken;
    const state=parse(new URL(location.href));
    if(token===1 && window.__kirunaFromWorkspace) state.fromWorkspace=true;
    restoring=true;
    history.replaceState({},'',format(state));
    try{
      if(state.page!=='gallery'||state.item===null)window.closeGalleryLightbox?.();
      window.showPage(state.page);
      if(state.page==='archive')await window.applyArchiveRoute(state);
      if(state.page==='discourse'){
        document.querySelector<HTMLElement>('.dc-ptab[data-panel="'+state.panel+'"]')?.click();
        if(state.compare){
          window.selectCmpModule(state.compare==='keywords'?'Keywords':'Sentiment');
          window.openComparePanel();
        }else window.closeComparePanel({immediate:true});
      }
      if(state.page==='gallery'&&state.item!=null)await window.restoreGalleryItem(state.source??'inside',state.item);
      if(state.page==='timeline2'){
        const frame=(document.getElementById('timeline2-frame') as HTMLIFrameElement);
        if(!frame.contentWindow?.applyTimeRoute){
          await new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
        }
        if(token===restoreToken)await frame.contentWindow?.applyTimeRoute?.(state);
      }
    }finally{
      if(token===restoreToken){
        restoring=false;
        document.body.classList.remove('workspace-outside-pending');
      }
    }
  }
  window.KirunaRoutes={parse,format,isKnown,update,page:page=>write({page}),restore};
  window.addEventListener('popstate',restore);
  document.addEventListener('DOMContentLoaded',restore,{once:true});
})();
