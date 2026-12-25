import { requiredElement } from './core/dom';

// #region 01-navigation

function initDiscourse(initialPanel?: string){
  /* ── Platform tab switching ── */
  const page=requiredElement('page-discourse');
  // Restore directly so the animated tab click cannot scroll back to Overview.
  if(initialPanel){
    page.querySelectorAll<HTMLElement>('.dc-ptab').forEach(tab=>{
      const active=tab.dataset.panel===initialPanel;
      tab.classList.toggle('on',active);
      document.getElementById('dc-panel-'+tab.dataset.panel)?.classList.toggle('on',active);
    });
  }
  const heroSample=[...page.querySelectorAll<HTMLElement>('.dc-hs')].map(stat=>
    stat.querySelector<HTMLElement>('.dc-hs-n')?.textContent+' '+stat.querySelector<HTMLElement>('.dc-hs-l')?.textContent
  ).join(' · ');
  const dcNav=document.querySelector<HTMLElement>('.dc-nav');
  const dcNavInner=document.querySelector<HTMLElement>('.dc-nav-inner');
  const dataAside=document.getElementById('dc-data-aside');
  const metaAside=document.getElementById('dc-meta-aside');
  let dataAsideFrame=0;
  const asideTimers=new Map();
  let lastAsideScrollTop=0;
  let metaScope='';
  let metaStep=0;

  function hideDataAsides(){
    [dataAside,metaAside].forEach(aside=>{
      clearTimeout(asideTimers.get(aside));
      aside?.classList.remove('is-visible','is-changing');
    });
  }

  function showDataAside(aside: HTMLElement,notes: {title:string;copy:string}[],index: number,scope: string){
    const key=scope+'|'+index;
    if(aside.dataset.noteKey===key){
      aside.classList.add('is-visible');
      return;
    }
    const wasVisible=aside.classList.contains('is-visible');
    const movingUp=page.scrollTop<lastAsideScrollTop;
    clearTimeout(asideTimers.get(aside));
    aside.dataset.noteKey=key;
    aside.classList.toggle('is-up',movingUp);
    if(wasVisible) aside.classList.add('is-changing');
    const showNote=()=>{
      const heading=aside.querySelector('h3');
      const copy=aside.querySelector('p');
      if(!heading||!copy)return;
      heading.textContent=notes[index].title;
      copy.textContent=notes[index].copy;
      aside.classList.remove('is-changing');
      aside.classList.add('is-visible');
    };
    if(wasVisible) asideTimers.set(aside,setTimeout(showNote,180));
    else showNote();
  }

  function updateDataAside(){
    dataAsideFrame=0;
    if(!dcNav||!dataAside||!metaAside||page.classList.contains('off')||window.innerWidth<1240||
      document.documentElement.classList.contains('phone-app')||
      document.documentElement.classList.contains('tablet-app')){
      hideDataAsides();
      return;
    }
    const railTop=Math.round(page.scrollTop+
      Math.max(190,Math.min(window.innerHeight*.32,340))-page.getBoundingClientRect().top)+'px';
    dataAside.style.top=railTop;
    metaAside.style.top=railTop;
    const focusY=window.innerHeight*.55;
    const navRect=dcNav.getBoundingClientRect();
    const panel=page.querySelector<HTMLElement>('.dc-platform-panel.on');
    const sections=[...(panel?.querySelectorAll<HTMLElement>('.dc-section')||[])];
    const section=navRect.top<focusY-80
      ? sections.find(item=>{
          const rect=item.getBoundingClientRect();
          return rect.top<=focusY&&rect.bottom>focusY;
        })||sections.filter(item=>item.getBoundingClientRect().top<=focusY).slice(-1)[0]
      : null;
    const isHero=!section&&navRect.top>focusY-80;
    if(!section&&!isHero){
      hideDataAsides();
      return;
    }

    let readings,metadata,scope,index;
    if(isHero){
      readings=[
        {title:'What counts as a record?',copy:'Each row counts once, even when the text repeats.'},
        {title:'Reading sentiment',copy:'Translation can change the tone of a comment.'},
        {title:'Word frequency',copy:'Each use of a word counts, including repeats in the same post.'}
      ];
      metadata=[
        {title:'Coverage',copy:'One record per text row'},
        {title:'Source platforms',copy:'X/Twitter and Reddit · original posts and replies'},
        {title:'Sample',copy:heroSample}
      ];
      const hero=page.querySelector<HTMLElement>('.dc-hero')?.getBoundingClientRect();
      if(!hero)return;
      index=Math.min(readings.length-1,Math.floor(
        Math.max(0,Math.min(.999,page.scrollTop/Math.max(1,hero.height-180)))*readings.length));
      scope='hero';
    }else{
      if(!section||!panel)return;
      const label=section.dataset.label||'Overview';
      const prose=section.querySelector<HTMLElement>('.dc-p')?.textContent.trim()||'';
      // A lookbehind literal prevents older iPad Safari from parsing this entire script.
      const sentences=prose.replace(/([.!?])\s+(?=[A-Z])/g,'$1\n').split('\n').filter(Boolean);
      const summaries=sentences.map(sentence=>({title:label,copy:sentence}));
      const charts=[...section.querySelectorAll<HTMLElement>('.dc-chart-card')]
        .map(card=>({title:card.querySelector<HTMLElement>('.dc-chart-title')?.textContent?.trim(),
          copy:card.querySelector<HTMLElement>('.dc-chart-desc')?.textContent?.trim()}))
        .filter((note): note is {title:string;copy:string}=>!!note.title&&!!note.copy);
      readings=[...summaries,...charts];
      if(!readings.length){
        hideDataAsides();
        return;
      }
      const rect=section.getBoundingClientRect();
      let progress=Math.max(0,Math.min(.999,(focusY-rect.top)/Math.max(1,rect.height)));
      index=Math.min(readings.length-1,Math.floor(progress*readings.length));
      const strip=section.querySelector<HTMLElement>('.dc-three-col-inner');
      const stripRect=strip?.getBoundingClientRect();
      if(charts.length&&strip&&stripRect&&strip.scrollWidth>strip.clientWidth+4&&
        stripRect.top<focusY&&stripRect.bottom>focusY){
        progress=strip.scrollLeft/Math.max(1,strip.scrollWidth-strip.clientWidth);
        index=summaries.length+Math.min(charts.length-1,Math.floor(progress*charts.length));
      }
      const sample=panel.querySelector<HTMLElement>('.dc-section .dc-card-stat');
      const sourceLabel={xpost:'X/Twitter posts',xreply:'X/Twitter replies',
        rpost:'Reddit posts',rreply:'Reddit replies'}[page.querySelector<HTMLElement>('.dc-ptab.on')?.dataset.panel??'xpost'];
      const currentChart=charts[Math.min(charts.length-1,Math.max(0,index-summaries.length))];
      metadata=[
        {title:'Dataset',copy:sourceLabel+' · '+
          (sample?.querySelector<HTMLElement>('.dc-card-n')?.textContent.trim()||'')+' '+
          (sample?.querySelector<HTMLElement>('.dc-card-l')?.textContent.trim()||'records')},
        {title:'Section',copy:label+' · '+section.querySelector<HTMLElement>('.dc-h2')?.textContent.trim()},
        ...(currentChart?[{title:'Chart basis',copy:currentChart.title+' · '+currentChart.copy}]:[])
      ];
      scope=panel.id+'|'+section.id;
    }
    if(scope!==metaScope){metaScope=scope;metaStep=0;}
    showDataAside(dataAside,readings,index,scope);
    showDataAside(metaAside,metadata,metaStep%metadata.length,scope+'|'+index);
    lastAsideScrollTop=page.scrollTop;
  }

  function scheduleDataAside(){
    if(!dataAsideFrame) dataAsideFrame=requestAnimationFrame(updateDataAside);
  }
  page.addEventListener('scroll',scheduleDataAside,{passive:true});
  page.querySelectorAll<HTMLElement>('.dc-three-col-inner').forEach(strip=>
    strip.addEventListener('scroll',scheduleDataAside,{passive:true})
  );
  window.addEventListener('resize',scheduleDataAside,{passive:true});
  setInterval(()=>{metaStep++;scheduleDataAside();},5000);

  /* Align dc-nav-inner horizontally to match the nav-tabs (6 main tabs) range */
  function alignDcNavToNavTabs(){
    const navTabs=document.querySelector<HTMLElement>('.nav-tabs');
    if(!navTabs||!dcNavInner) return;
    if(document.documentElement.classList.contains('phone-app')){
      dcNavInner.style.paddingLeft='12px';
      dcNavInner.style.paddingRight='12px';
      dcNavInner.style.maxWidth='100%';
      dcNavInner.style.margin='0 auto';
      dcNavInner.style.justifyContent='center';
      return;
    }
    const r=navTabs.getBoundingClientRect();
    const pageLeft=document.documentElement.getBoundingClientRect().left;
    const left=r.left-pageLeft;
    const right=document.documentElement.clientWidth-(r.right-pageLeft);
    dcNavInner.style.paddingLeft=left+'px';
    dcNavInner.style.paddingRight=right+'px';
    dcNavInner.style.maxWidth='none';
    dcNavInner.style.margin='0';
  }
  alignDcNavToNavTabs();

  /* Block vertical drags on the sticky bar, including iOS rubber-banding.
     Narrow screens still need horizontal swipes, taps and pinch zoom. */
  if(dcNav){
    dcNav.addEventListener('wheel',e=>e.preventDefault(),{passive:false});
    let startX=0,startY=0;
    dcNav.addEventListener('touchstart',e=>{
      startX=e.touches[0].clientX;
      startY=e.touches[0].clientY;
    },{passive:true});
    dcNav.addEventListener('touchmove',e=>{
      if(!e.cancelable || e.touches.length!==1) return;
      const {clientX,clientY}=e.touches[0];
      if(Math.abs(clientY-startY)>Math.abs(clientX-startX)) e.preventDefault();
    },{passive:false});
  }

  /* Track panel order for directional animation */
  const DC_PANEL_ORDER = ['xpost','xreply','rpost','rreply'];

  /* ── Sliding indicator ── */
  const dcIndicator = document.getElementById('dc-nav-indicator');
  function moveIndicator(tabEl: HTMLElement, animate: boolean){
    if(!dcIndicator || !tabEl) return;
    const navInner = tabEl.closest<HTMLElement>('.dc-nav-inner');
    if(!navInner) return;
    const left = Math.max(0, tabEl.offsetLeft);
    const width = Math.max(0, tabEl.offsetWidth);
    if(!animate){
      dcIndicator.style.transition = 'none';
      dcIndicator.style.left = left + 'px';
      dcIndicator.style.width = width + 'px';
    } else {
      dcIndicator.style.transition = 'left .32s cubic-bezier(.4,0,.2,1), width .32s cubic-bezier(.4,0,.2,1)';
      dcIndicator.style.left = left + 'px';
      dcIndicator.style.width = width + 'px';
    }
  }
  function refreshActiveDcIndicator(animate=false){
    const active = page.querySelector<HTMLElement>('.dc-ptab.on');
    if(!active) return;
    requestAnimationFrame(()=>moveIndicator(active, animate));
  }
  function refreshDiscourseNavLayout(animate=false){
    requestAnimationFrame(()=>{
      alignDcNavToNavTabs();
      requestAnimationFrame(()=>refreshActiveDcIndicator(animate));
    });
  }
  window.refreshDiscourseNavLayout=refreshDiscourseNavLayout;
  /* Init indicator on active tab */
  const initActiveTab = page.querySelector<HTMLElement>('.dc-ptab.on');
  if(initActiveTab){
    refreshDiscourseNavLayout(false);
  }
  /* Also re-position on resize */
  const _indResizeObs = new ResizeObserver(()=>{
    refreshDiscourseNavLayout(false);
  });
  const dcNavInnerEl = page.querySelector<HTMLElement>('.dc-nav-inner');
  if(dcNavInnerEl){
    _indResizeObs.observe(dcNavInnerEl);
    dcNavInnerEl.addEventListener('scroll',()=>refreshActiveDcIndicator(false),{passive:true});
  }
  page.querySelectorAll<HTMLElement>('.dc-ptab').forEach(tab=>_indResizeObs.observe(tab));
  if(dcNav) _indResizeObs.observe(dcNav);
  window.addEventListener('resize',()=>refreshDiscourseNavLayout(false),{passive:true});

  page.querySelectorAll<HTMLElement>('.dc-ptab').forEach(tab=>{
    tab.addEventListener('click',()=>{
      const key = tab.dataset.panel;
      const currentTab = page.querySelector<HTMLElement>('.dc-ptab.on');
      const currentKey = currentTab ? currentTab.dataset.panel : null;
      if(!key || key === currentKey) return;

      const oldIdx = DC_PANEL_ORDER.indexOf(currentKey??'');
      const newIdx = DC_PANEL_ORDER.indexOf(key);
      const goingForward = newIdx > oldIdx;

      const oldPanel = currentKey ? document.getElementById('dc-panel-'+currentKey) : null;
      const newPanel = document.getElementById('dc-panel-'+key);
      if(!newPanel) return;

      requestAnimationFrame(()=>{
        page.scrollTo({ top: targetTop, behavior: 'smooth' });
      });

      /* ── 1. Scroll to nav top before any visual change ── */
      const navH = dcNav ? dcNav.offsetHeight : 0;
      const overview = document.getElementById(`dc-sec-${key}-overview`);
      const targetTop = overview
      ? Math.max(0, overview.offsetTop - navH)
      : (dcNav ? dcNav.offsetTop : 0);

      page.scrollTo({ top: targetTop, behavior: 'smooth' });

      /* ── 2. Update tab indicators ── */
      page.querySelectorAll<HTMLElement>('.dc-ptab').forEach(t=>t.classList.remove('on'));
      tab.classList.add('on');
      window.KirunaRoutes.update('discourse',{panel:key});
      moveIndicator(tab, true);

      if(document.documentElement.classList.contains('tablet-app')){
        oldPanel?.classList.remove('on');
        newPanel.classList.add('on');
        observeDcPanel(newPanel);
        buildDcToc(key);
        requestAnimationFrame(()=>{
          window._resizeDiscourseCharts?.();
          if(!overview)return;
          const top=page.scrollTop+overview.getBoundingClientRect().top-page.getBoundingClientRect().top-navH;
          page.scrollTo({top:Math.max(0,top),behavior:'smooth'});
        });
        return;
      }

      /* ── 3. Exit old panel with fade+slide (transition on inline style so it fires from current state) ── */
      if(oldPanel){
        const exitX = goingForward ? '-24px' : '24px';
        /* Freeze current opacity:1 transform:none, then immediately transition to exit state */
        oldPanel.style.transition = 'none';
        oldPanel.style.opacity = '1';
        oldPanel.style.transform = 'translateX(0)';
        oldPanel.style.overflow = 'hidden';
        /* Force paint, then animate out */
        oldPanel.getBoundingClientRect();
        oldPanel.style.transition = 'opacity .22s ease, transform .22s cubic-bezier(.4,0,.2,1)';
        oldPanel.style.opacity = '0';
        oldPanel.style.transform = `translateX(${exitX})`;
        oldPanel.classList.remove('on');
        /* After exit: collapse height, reset scroll-reveal */
        setTimeout(()=>{
          oldPanel.style.transition = 'none';
          oldPanel.style.height = '0';
          oldPanel.style.overflow = 'hidden';
          oldPanel.style.opacity = '';
          oldPanel.style.transform = '';
          oldPanel.querySelectorAll<HTMLElement>('.dc-rv').forEach(el=>{ el.classList.remove('in','dc-rv-exit-up','dc-rv-exit-down'); el.style.transitionDelay=''; });
          oldPanel.querySelectorAll<HTMLElement>('.dc-chart-card').forEach(el=>el.classList.remove('dc-card-in'));
          oldPanel.querySelectorAll<HTMLElement>('.dc-label-in').forEach(el=>el.classList.remove('dc-label-in'));
        }, 240);
      }

      /* ── 4. Place new panel at enter position (invisible, in flow at height:auto) ── */
      const enterX = goingForward ? '24px' : '-24px';
      newPanel.style.transition = 'none';
      newPanel.style.height = 'auto';
      newPanel.style.overflow = 'visible';
      newPanel.style.opacity = '0';
      newPanel.style.transform = `translateX(${enterX})`;
      newPanel.classList.add('on');
      setTimeout(scheduleDataAside,360);

      /* ── 5. Double rAF: browser paints enter-start, then we trigger the transition ── */
      requestAnimationFrame(()=>{
        requestAnimationFrame(()=>{
          const navH = dcNav ? dcNav.offsetHeight : 0;
          const overview = document.getElementById(`dc-sec-${key}-overview`);

          if(overview){
            const top = page.scrollTop + overview.getBoundingClientRect().top - page.getBoundingClientRect().top - navH;
            page.scrollTo({ top, behavior: 'smooth' });
          }

          newPanel.style.transition = 'opacity .3s ease, transform .3s cubic-bezier(.4,0,.2,1)';
          newPanel.style.opacity = '1';
          newPanel.style.transform = 'translateX(0)';

          /* ── 6. After transition settles, clean up inline styles and bind observers ── */
          setTimeout(()=>{
            newPanel.style.transition = '';
            newPanel.style.opacity = '';
            newPanel.style.transform = '';
            newPanel.style.height = '';
            newPanel.style.overflow = '';
            observeDcPanel(newPanel);
            buildDcToc(key);
          }, 340);
        });
      });
    });
  });

// #endregion

// #region 02-observers
  /* ── Chart card hover: smooth shadow only (no tilt) ── */
  function bindTiltCards(root: HTMLElement){
    /* Subtle directional shadow on chart cards */
    root.querySelectorAll<HTMLElement>('.dc-chart-card').forEach(card=>{
      card.addEventListener('mousemove',e=>{
        const r=card.getBoundingClientRect();
        const x=(e.clientX-r.left)/r.width-.5;
        const y=(e.clientY-r.top)/r.height-.5;
        card.style.boxShadow=`${-x*6}px ${y*5}px 22px rgba(0,0,0,.08)`;
      });
      card.addEventListener('mouseleave',()=>{
        card.style.boxShadow='';
      });
    });
    /* Drag-scroll on three-col-inner */
    root.querySelectorAll<HTMLElement>('.dc-three-col-inner').forEach(inner=>{
      const wrap=inner.closest<HTMLElement>('.dc-three-col-wrap');
      let isDown=false,startX=0,scrollLeft=0;
      inner.addEventListener('mousedown',e=>{
        isDown=true;startX=e.pageX-inner.offsetLeft;scrollLeft=inner.scrollLeft;
        inner.style.cursor='grabbing';
      });
      window.addEventListener('mouseup',()=>{isDown=false;inner.style.cursor='grab';});
      inner.addEventListener('mousemove',e=>{
        if(!isDown)return;
        e.preventDefault();
        const x=e.pageX-inner.offsetLeft;
        inner.scrollLeft=scrollLeft-(x-startX);
      });
      /* Touch scroll is native — just track end of scroll for fade */
      function updateFade(){
        if(!wrap)return;
        const atEnd=inner.scrollLeft+inner.clientWidth>=inner.scrollWidth-4;
        wrap.classList.toggle('scrolled-end',atEnd);
      }
      inner.addEventListener('scroll',updateFade,{passive:true});
      updateFade();
    });
  }

  /* ── Scroll-reveal for .dc-rv elements with exit animation ── */
  let _dcObs: IntersectionObserver | null = null;
  function observeDcPanel(panel: HTMLElement){
    if(!panel)return;
    if(_dcObs)_dcObs.disconnect();

    /* Mark individual text children of each section for staggered reveal */
    panel.querySelectorAll<HTMLElement>('.dc-section').forEach(sec=>{
      let staggerIdx = 0;
      Array.from(sec.children as HTMLCollectionOf<HTMLElement>).forEach(child=>{
        if(child.classList.contains('dc-rv')) return; // already marked
        if(child.matches('.dc-h2,.dc-p,.dc-cards,.dc-chart-card,.dc-pill-wrap,.dc-two-col,.dc-two-col-chart-table,.dc-three-col-wrap,.dc-kw-wrap,.dc-col-scroll-wrap')){
          child.classList.add('dc-rv');
          /* Assign stagger delay: each element 65ms after the previous */
          child.dataset.rvStagger = String(staggerIdx);
          staggerIdx++;
        }
      });
    });

    const rvEls=panel.querySelectorAll<HTMLElement>('.dc-rv');
    const forceStaticReveal=document.documentElement.matches('.phone-app,.tablet-app');

    if(forceStaticReveal){
      rvEls.forEach(el=>{
        el.classList.remove('dc-rv-exit-up','dc-rv-exit-down');
        el.classList.add('in');
        el.style.transitionDelay='0s';
      });
      bindTiltCards(panel);
      if(window._lbBindZoom) window._lbBindZoom(panel);
      panel.querySelectorAll<HTMLElement>('.dc-chart-card').forEach(el=>el.classList.add('dc-card-in'));
      return;
    }

    _dcObs=new IntersectionObserver(entries=>{
      entries.forEach(e=>{
        if(e.isIntersecting){
          (e.target as HTMLElement).classList.remove('dc-rv-exit-up','dc-rv-exit-down');
          /* Apply stagger delay from data attribute if present */
          if((e.target as HTMLElement).dataset.rvStagger !== undefined){
            const stagger = Number((e.target as HTMLElement).dataset.rvStagger) * 0.065;
            (e.target as HTMLElement).style.transitionDelay = stagger + 's';
          }
          (e.target as HTMLElement).classList.add('in');
        } else {
          if((e.target as HTMLElement).classList.contains('in')){
            /* Remove stagger delay on exit so it's instant-ish */
            if((e.target as HTMLElement).dataset.rvStagger !== undefined){
              (e.target as HTMLElement).style.transitionDelay = '0s';
            }
            (e.target as HTMLElement).classList.remove('in');
            if(e.boundingClientRect.top < 0){
              (e.target as HTMLElement).classList.add('dc-rv-exit-up');
            } else {
              (e.target as HTMLElement).classList.remove('dc-rv-exit-up','dc-rv-exit-down');
            }
          }
        }
      });
    },{threshold:0.06, rootMargin:'0px 0px -28px 0px'});

    rvEls.forEach(el=>{
      /* Only assign delay to non-stagger elements (section-level dc-rv) */
      if(el.dataset.rvStagger === undefined){
        if(!el.parentElement)return;
      const siblings=Array.from(el.parentElement.querySelectorAll(':scope > .dc-rv'));
        const sibIdx=siblings.indexOf(el);
        const delay=Math.min(sibIdx*0.07,0.21);
        el.style.transitionDelay=delay+'s';
      }
      if(el.matches('.dc-h2')) el.classList.add('dc-rv-heading');
      else if(el.matches('.dc-p')) el.classList.add('dc-rv-para');
      else if(el.matches('.dc-cards')) el.classList.add('dc-rv-cards');
      else if(el.matches('.dc-chart-card,.dc-pill-wrap')) el.classList.add('dc-rv-card');
      _dcObs?.observe(el);
    });
    bindTiltCards(panel);
    /* Bind lightbox zoom to newly activated panel */
    if(window._lbBindZoom) window._lbBindZoom(panel);
    const cardEls=panel.querySelectorAll<HTMLElement>('.dc-chart-card:not(.dc-three-col .dc-chart-card):not(.dc-two-col .dc-chart-card)');
    if(_cardAnimObs)_cardAnimObs.disconnect();
    _cardAnimObs=new IntersectionObserver(entries=>{
      entries.forEach((e,idx)=>{
        if(e.isIntersecting){
          setTimeout(()=>(e.target as HTMLElement).classList.add('dc-card-in'),idx*55);
        } else {
          if(e.boundingClientRect.top > 0) (e.target as HTMLElement).classList.remove('dc-card-in');
        }
      });
    },{threshold:0.08,rootMargin:'0px 0px -24px 0px'});
    cardEls.forEach(el=>_cardAnimObs?.observe(el));

    // Section label underline sweep
    const labelObs = new IntersectionObserver(entries=>{
      entries.forEach(e=>{
        if(e.isIntersecting) (e.target as HTMLElement).classList.add('dc-label-in');
        else if(e.boundingClientRect.top > 0) (e.target as HTMLElement).classList.remove('dc-label-in');
      });
    },{threshold:0.3});
    panel.querySelectorAll<HTMLElement>('.dc-section-label').forEach(el=>labelObs.observe(el));
  }
  let _cardAnimObs: IntersectionObserver | null = null;

  /* ── Also observe page scroll for initial panel ── */
  function initPageObserver(){
    const activePanel=page.querySelector<HTMLElement>('.dc-platform-panel.on');
    if(activePanel){
      observeDcPanel(activePanel);
      buildDcToc(activePanel.id.replace('dc-panel-',''));
    }

  /* Expose re-observe for external page-switch triggers */
  window._reObserveDcPanel = function(panel){
    if(!panel) return;
    /* Reset dc-rv states so they re-animate */
    panel.querySelectorAll<HTMLElement>('.dc-rv').forEach(el=>{ el.classList.remove('in','dc-rv-exit-up','dc-rv-exit-down'); el.style.transitionDelay=''; });
    panel.querySelectorAll<HTMLElement>('.dc-chart-card').forEach(el=>el.classList.remove('dc-card-in'));
    observeDcPanel(panel);
  };
    /* Back-to-top (fixed position — show only when discourse is active) */
    const btnTop=document.querySelector<HTMLButtonElement>('#dc-btn-top');
    const trigger=document.getElementById('dc-toc-trigger');
    const tocPanel=requiredElement('dc-toc-panel');
    const edge=document.getElementById('dc-toc-edge');
    /* Show fixed elements */
    if(btnTop) btnTop.style.display='flex';
    if(trigger) trigger.style.display='block';
    if(tocPanel) tocPanel.style.display='flex';
    if(edge) edge.classList.add('show');

    /* Show the pull-tab — always visible on discourse page */
    const dcTab = document.getElementById('dc-toc-tab');
    if(dcTab) {
      dcTab.classList.add('show');
      dcTab.classList.add('dc-tab-visible');
    }

    let _dcTocHideTimer: ReturnType<typeof setTimeout> | null = null;
    function _showDcToc(){
      if(_dcTocHideTimer!=null) clearTimeout(_dcTocHideTimer);
      tocPanel.classList.add('dc-toc-open');
      if(edge) edge.style.opacity='0';
    }
    function _hideDcToc(){
      _dcTocHideTimer = setTimeout(()=>{
        tocPanel.classList.remove('dc-toc-open');
        if(edge) edge.style.opacity='';
        if(dcTab){ dcTab.classList.add('dc-tab-visible'); }
      }, 260);
    }
    page.addEventListener('scroll',()=>{
      if(btnTop){
        btnTop.classList.toggle('dc-top-visible', page.scrollTop>320);
      }
      updateDcTocActive();
    },{passive:true});

    if(btnTop){
      btnTop.addEventListener('click',()=>page.scrollTo({top:0,behavior:'smooth'}));
    }
    if(trigger && tocPanel){
      trigger.addEventListener('mouseenter', _showDcToc);
      trigger.addEventListener('mouseleave', _hideDcToc);
      tocPanel.addEventListener('mouseenter', _showDcToc);
      tocPanel.addEventListener('mouseleave', _hideDcToc);
      /* No proximity-based behavior needed — tab is always visible */
    }
    /* Hover over tab to open TOC panel */
    if(dcTab){
      dcTab.addEventListener('mouseenter', ()=>{ _showDcToc(); });
      dcTab.addEventListener('mouseleave', ()=>{ _hideDcToc(); });
      dcTab.addEventListener('click', ()=>{ _showDcToc(); });
    }
  }

  /* Hide fixed elements when leaving discourse page */
  window.hideDcFixed = function(){
    /* Hide most elements with display:none */
    ['dc-btn-top','dc-toc-trigger','dc-toc-panel','dc-toc-edge'].forEach(id=>{
      const el=document.getElementById(id);
      if(!el) return;
      el.style.display='none';
      el.style.transform='';
      el.style.pointerEvents='';
      el.classList.remove('dc-top-visible','dc-toc-open','show','dc-tab-visible');
    });
    /* dc-toc-tab: always display:flex — hide via class+pointer-events only to avoid flash */
    const tab=document.getElementById('dc-toc-tab');
    if(tab){
      tab.style.transition='none';
      tab.classList.remove('show','dc-tab-visible');
      tab.style.display='none';
      tab.style.pointerEvents='none';
      requestAnimationFrame(()=>{ tab.style.transition=''; });
    }
  };

  /* ── Build TOC items for current panel ── */
  const DC_TOC_SECTIONS = {
    xpost:  [{slug:'overview',  label:'Overview'},  {slug:'sentiment', label:'Sentiment'}, {slug:'language',  label:'Language'}],
    xreply: [{slug:'overview',  label:'Overview'},  {slug:'sentiment', label:'Sentiment'}, {slug:'topics',    label:'Topics'},   {slug:'language',  label:'Language'}],
    rpost:  [{slug:'overview',  label:'Overview'},  {slug:'sentiment', label:'Sentiment'}, {slug:'communities',label:'Communities'},{slug:'language', label:'Language'}],
    rreply: [{slug:'overview',  label:'Overview'},  {slug:'topics', label:'Thesis topics'}, {slug:'sentiment', label:'Sentiment'},   {slug:'language',  label:'Language'}],
  };
  /* Varying tick widths for visual rhythm (mirrors report TOC) */
  const TICK_WIDTHS = [18, 12, 18, 12, 18, 12, 18];
  let _dcTocPending: {targetId:string;top:number;expiresAt:number} | null = null;

  function setDcTocActive(targetId: string | null){
    document.querySelectorAll<HTMLElement>('.dc-toc-item').forEach(item=>{
      item.classList.toggle('dc-toc-active', item.dataset.target===targetId);
    });
  }

  function buildDcToc(panelKey: string){
    const container = document.getElementById('dc-toc-items');
    if(!container) return;
    const sections = DC_TOC_SECTIONS[panelKey as keyof typeof DC_TOC_SECTIONS] || [];

    const doRender = () => {
      let html = '<div class="dc-toc-index-label">Index</div>';
      sections.forEach((sec, i)=>{
        const tickW = TICK_WIDTHS[i % TICK_WIDTHS.length];
        html += `
          <div class="dc-toc-item" data-target="dc-sec-${panelKey}-${sec.slug}" data-key="${panelKey}" data-slug="${sec.slug}">
            <span class="dc-toc-label">${sec.label}</span>
            <div class="dc-toc-tick" style="position:relative">
              <div class="dc-toc-tick-line" style="width:${tickW}px"></div>
              <div class="dc-toc-dot"></div>
              <div class="dc-toc-connector"></div>
            </div>
          </div>`;
      });
      container.innerHTML = html;
      // Bind click-to-scroll
      container.querySelectorAll<HTMLElement>('.dc-toc-item').forEach(item=>{
        item.addEventListener('click', ()=>{
          if(!item.dataset.target)return;
          const target = document.getElementById(item.dataset.target);
          if(!target) return;
          const navH = document.querySelector<HTMLElement>('.dc-nav')?.offsetHeight || 52;
          const top = page.scrollTop + target.getBoundingClientRect().top - page.getBoundingClientRect().top - navH - 16;
          _dcTocPending = {
            targetId:item.dataset.target,
            top,
            expiresAt:performance.now() + 1200
          };
          // Activate immediately on click, then let scroll logic catch up once the section is reached.
          setDcTocActive(item.dataset.target);
          page.scrollTo({top, behavior:'smooth'});
        });
      });
      updateDcTocActive();
    };

    /* Animate out → swap content → animate in */
    if(container.children.length > 0){
      container.classList.add('dc-toc-switching');
      container.classList.remove('dc-toc-switched');
      setTimeout(()=>{
        doRender();
        container.classList.remove('dc-toc-switching');
        requestAnimationFrame(()=>{
          container.classList.add('dc-toc-switched');
          setTimeout(()=>container.classList.remove('dc-toc-switched'), 350);
        });
      }, 190);
    } else {
      doRender();
    }
  }

  /* ── Build TOC for current panel ── */
  function updateDcTocActive(){
    const panelKey=document.querySelector<HTMLElement>('.dc-ptab.on')?.dataset.panel||'xpost';
    const navH=document.querySelector<HTMLElement>('.dc-nav')?.offsetHeight||52;
    const scrollMid=page.scrollTop+navH+80;
    let activeId=null;
    ['overview','sentiment','topics','communities','engagement','language'].forEach(slug=>{
      const sec=document.getElementById(`dc-sec-${panelKey}-${slug}`);
      if(sec&&sec.offsetTop<=scrollMid)activeId=`dc-sec-${panelKey}-${slug}`;
    });
    if(_dcTocPending){
      const isSamePanel = _dcTocPending.targetId.startsWith(`dc-sec-${panelKey}-`);
      if(!isSamePanel){
        _dcTocPending = null;
      } else {
        const reachedTarget = Math.abs(page.scrollTop - _dcTocPending.top) <= 24;
        const expired = performance.now() >= _dcTocPending.expiresAt;
        if(reachedTarget || expired){
          if(reachedTarget) activeId = _dcTocPending.targetId;
          _dcTocPending = null;
        } else {
          activeId = _dcTocPending.targetId;
        }
      }
    }
    setDcTocActive(activeId);
  }

// #endregion

  /* Boot scroll-reveal for the first panel */
  setTimeout(initPageObserver,120);
  setTimeout(scheduleDataAside,120);
}

// Bind navigation immediately so deep links can select a panel while charts load.
let chartsReady: Promise<void> | undefined;
window.loadDiscourseCharts = () => {
  chartsReady ??= import('./discourse/charts').then(({renderCharts}) => renderCharts()).catch(error => {
    chartsReady = undefined;
    console.error('Unable to load discourse charts', error);
  });
  return chartsReady;
};
window.initDiscourse = initDiscourse;

// #endregion
