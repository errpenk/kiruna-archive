
(function(){
  function isPhoneAppMode(){
    const ua = navigator.userAgent || '';
    const shortestSide = Math.min(window.innerWidth || 9999, window.innerHeight || 9999);
    const touchCapable = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 1;
    const coarsePointer = window.matchMedia ? window.matchMedia('(hover: none) and (pointer: coarse)').matches : false;
    const mobileUA = /iPhone|iPod|Android.+Mobile|Mobile/i.test(ua);
    return shortestSide <= 540 && (mobileUA || (touchCapable && coarsePointer));
  }

  function isTabletAppMode(){
    const ua = navigator.userAgent || '';
    const platform = navigator.platform || '';
    const shortestSide = Math.min(window.innerWidth || 9999, window.innerHeight || 9999);
    const longestSide = Math.max(window.innerWidth || 0, window.innerHeight || 0);
    const touchCapable = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 1;
    const coarsePointer = window.matchMedia ? window.matchMedia('(hover: none) and (pointer: coarse)').matches : false;
    const tabletUA = /iPad|Tablet|PlayBook|Silk|Kindle|Nexus 7|Nexus 10|SM-T|Lenovo Tab|Pixel C|Android(?!.*Mobile)/i.test(ua);
    const iPadDesktopUA = platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
    return !isPhoneAppMode()
      && shortestSide >= 700
      && shortestSide <= 1100
      && longestSide <= 1400
      && (tabletUA || iPadDesktopUA || (touchCapable && coarsePointer));
  }

  function shouldUseCompactMapDensity(phoneEnabled: boolean, tabletEnabled: boolean){
    const width = window.innerWidth || 0;
    const height = window.innerHeight || 0;
    const landscape = width > height;
    if(phoneEnabled){
      return height <= 540 || (landscape && height <= 760);
    }
    if(tabletEnabled){
      return height <= 700 && width <= 1100;
    }
    return false;
  }

  function applyEmbeddedMobileOverrides(phoneEnabled: boolean, tabletEnabled: boolean){
    try{
      const tlFrame = (document.getElementById('timeline2-frame') as HTMLIFrameElement);
      if(!tlFrame) return;
      if(!tlFrame.dataset.codexAdaptiveBound){
        tlFrame.dataset.codexAdaptiveBound = '1';
        tlFrame.addEventListener('load', () => {
          requestAnimationFrame(() => window.applyAdaptiveAppMode?.());
        });
      }

      const tlWindow = tlFrame.contentWindow || null;
      const tlDoc = tlFrame.contentDocument || tlWindow?.document || null;
      if(!tlDoc) return;

      tlWindow?.forceTimelineLayout?.();

      const outsideFrame = tlDoc.getElementById('outside-frame') as HTMLIFrameElement;
      if(outsideFrame && !outsideFrame.dataset.codexAdaptiveBound){
        outsideFrame.dataset.codexAdaptiveBound = '1';
        outsideFrame.addEventListener('load', () => {
          requestAnimationFrame(() => window.applyAdaptiveAppMode?.());
        });
      }

      const outsideWin = outsideFrame?.contentWindow || null;
      const outsideDoc = outsideFrame?.contentDocument || outsideWin?.document || null;
      if(!outsideDoc) return;

      outsideDoc.documentElement.classList.toggle('embedded-phone', phoneEnabled);
      outsideDoc.documentElement.classList.toggle('embedded-tablet', tabletEnabled);
    }catch(e){}
  }

  function syncEmbeddedAdaptiveFrames(){
    try{
      const phoneEnabled = document.documentElement.classList.contains('phone-app');
      const tabletEnabled = document.documentElement.classList.contains('tablet-app');
      const tlFrame = (document.getElementById('timeline2-frame') as HTMLIFrameElement);
      const tlWindow = tlFrame?.contentWindow || null;
      const tlDoc = tlFrame?.contentDocument || tlWindow?.document || null;
      tlWindow?.syncEmbeddedAppMode?.();
      tlWindow?.syncTimelineAdaptiveUi?.();
      const outsideWin = (tlDoc?.getElementById('outside-frame') as HTMLIFrameElement)?.contentWindow || null;
      outsideWin?.syncEmbeddedAppMode?.();
      outsideWin?.syncOutsideAdaptiveUi?.();
      applyEmbeddedMobileOverrides(phoneEnabled, tabletEnabled);
    }catch(e){}
  }

  function applyAdaptiveAppMode(){
    const phoneEnabled = isPhoneAppMode();
    const tabletEnabled = !phoneEnabled && isTabletAppMode();
    const compactMap = shouldUseCompactMapDensity(phoneEnabled, tabletEnabled);
    document.documentElement.classList.toggle('compact-nav', phoneEnabled || tabletEnabled || window.innerWidth <= 760);
    document.documentElement.classList.toggle('phone-nav', phoneEnabled || window.innerWidth <= 600);
    document.documentElement.classList.toggle('phone-app', phoneEnabled);
    document.documentElement.classList.toggle('tablet-app', tabletEnabled);
    document.documentElement.classList.toggle('map-density-compact', compactMap);
    /* Don't shrink the layout when the keyboard opens for a chat input on phone.
       The chat system repositions itself via visualViewport; the shell must stay put. */
    const ae = document.activeElement;
    const chatInputFocused = phoneEnabled && ae &&
      (ae.id === 'chat-widget-input' || ae.id === 'chat-page-input');
    if(!chatInputFocused){
      document.documentElement.style.setProperty('--app-vh', `${window.innerHeight * 0.01}px`);
    }
    if(phoneEnabled && document.body.classList.contains('on-timeline') && typeof window.showPhaseView === 'function'){
      window.showPhaseView();
    }
    syncEmbeddedAdaptiveFrames();
    requestAnimationFrame(()=>window.scheduleResponsiveCollisionHides?.());
  }

  window.isPhoneAppMode = isPhoneAppMode;
  window.isTabletAppMode = isTabletAppMode;
  window.applyAdaptiveAppMode = applyAdaptiveAppMode;

  // Set the navigation layout before the browser parses #nav. Bind frames once they exist.
  applyAdaptiveAppMode();
  document.addEventListener('DOMContentLoaded',applyAdaptiveAppMode,{once:true});
  window.addEventListener('resize', ()=>requestAnimationFrame(applyAdaptiveAppMode), {passive:true});
  window.addEventListener('orientationchange', ()=>requestAnimationFrame(applyAdaptiveAppMode), {passive:true});
  window.addEventListener('pageshow', applyAdaptiveAppMode, {passive:true});
})();

/* Phone map: fade-out popup pane when user taps map to dismiss */
(function(){
  var fadeAttached=false;
  function getMap(){
    return typeof window.getKirunaLeafletMap==='function' ? window.getKirunaLeafletMap() : null;
  }
  function attachFade(){
    var map=getMap();
    if(fadeAttached||!map)return;
    fadeAttached=true;
    map.on('click',function(){
      if(!window.isPhoneAppMode||!window.isPhoneAppMode())return;
      if(!window._mapPopupOpen)return;
      var pane=document.querySelector<HTMLElement>('#leaflet-map .leaflet-popup-pane');
      if(!pane)return;
      pane.style.opacity='0';
      setTimeout(function(){if(pane)pane.style.opacity='';},340);
    });
  }
  var iv=setInterval(function(){if(getMap()){attachFade();clearInterval(iv);}},300);
  setTimeout(function(){clearInterval(iv);},15000);
})();

/* Mobile map search bar — phone-app only, wired to existing window.EVS/window.CL/window.selectEvent */
document.addEventListener('DOMContentLoaded',()=>{
  var inp = (document.getElementById('mobile-map-search-input') as HTMLInputElement);
  const results = document.getElementById('mobile-map-search-results');
  if(!inp || !results) return;
  const res = results;
  function esc(s: string){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  inp.addEventListener('input', function(){
    var q = inp.value.trim().toLowerCase();
    res.innerHTML = '';
    if(!q) return;
    var evList = (typeof window.EVS !== 'undefined') ? window.EVS : [];
    var matches = evList.filter(function(ev){
      return ev.title.toLowerCase().includes(q) ||
        (ev.desc && ev.desc.toLowerCase().includes(q)) ||
        (ev.tags && ev.tags.some(function(t){ return t.toLowerCase().includes(q); })) ||
        String(ev.year).includes(q) ||
        (typeof window.CL !== 'undefined' && window.CL[ev.cat] && window.CL[ev.cat].toLowerCase().includes(q));
    }).slice(0, 8);
    matches.forEach(function(ev){
      var item = document.createElement('div');
      item.className = 'mmsr-item';
      var cat = (typeof window.CL !== 'undefined' && window.CL[ev.cat]) ? esc(window.CL[ev.cat]) : '';
      item.innerHTML = '<div class="mmsr-item-title">'+esc(ev.title)+'</div>' +
        '<div class="mmsr-item-meta">'+(ev.year ? esc(String(ev.year)) : '')+(cat ? ' · '+cat : '')+'</div>';
      item.addEventListener('click', function(){
        inp.value = '';
        res.innerHTML = '';
        inp.blur();
        if(typeof window.selectEvent === 'function') window.selectEvent(ev.id);
      });
      res.appendChild(item);
    });
  });
  inp.addEventListener('blur', function(){
    setTimeout(function(){ res.innerHTML = ''; }, 200);
  });
},{once:true});
