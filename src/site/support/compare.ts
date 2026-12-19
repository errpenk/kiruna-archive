import { requiredElement } from '../core/dom';
import { h, render } from 'vue';
import ComparisonGrid from '../components/ComparisonGrid.vue';
import ComparisonTabs from '../components/ComparisonTabs.vue';

(function(){
'use strict';

/* ═══════════════════════════
   Compare panel — Discourse only
   Modules: Sentiment | Keywords | Engagement
═══════════════════════════ */

// #region datasets
const data = window.KirunaDiscourseData;
const datasets = [
  {id:'xp',name:'X Posts',color:'#5d7a96'},
  {id:'xr',name:'X Replies',color:'#5d7a96'},
  {id:'rp',name:'Reddit Posts',color:'#7a8f6b'},
  {id:'rr',name:'Reddit Replies',color:'#7a8f6b'}
];
function sentimentRows(sentiment: string) {
  return datasets.map(dataset=>{
    const chart=data.charts[dataset.id+'-sent-donut'];
    const counts=chart.datasets[0].data;
    const total=counts.reduce((sum,count)=>sum+count,0);
    const n=total?Number((counts[chart.labels.indexOf(sentiment)]/total*100).toFixed(1)):0;
    return {name:dataset.name,val:n.toFixed(1)+'%',n,color:sentiment==='Negative'?'#c07a6a':dataset.color};
  });
}
function keywordSets(sentiment?: string) {
  return datasets.map(dataset=>({
    name:dataset.id==='rp' && sentiment ? 'Reddit Posts · Shared terms omitted' : dataset.name,
    color:sentiment==='pos'?'#6b9e8f':sentiment==='neg'?'#c07a6a':dataset.color,
    words:(data.words[dataset.id+(sentiment?'-'+sentiment+'-words':'-top-bars')]||[]).slice(0,6)
  }));
}
const CMP_MODULES: Record<string,Comparison> = {
  Sentiment:{desc:'VADER sentiment and engagement across English originals and translations',sections:[
    {label:'Positive sentiment %',rows:sentimentRows('Positive'),max:100},
    {label:'Negative sentiment %',rows:sentimentRows('Negative'),max:100},
    {label:'Average engagement for positive sentiment',rows:datasets.map(dataset=>{
      const id=dataset.id==='xp'?'xp-eng-bar':dataset.id==='rp'?'rp-replies-bar':dataset.id+'-likes-bar';
      const chart=data.charts[id];
      const n=chart.datasets[0].data[chart.labels.indexOf('Positive')];
      const unit=dataset.id==='rp'?' replies':' likes';
      return {name:dataset.name,val:n+unit,n,color:dataset.color};
    }),max:100}
  ]},
  Keywords:{desc:'Reddit title charts omit words that rank in the top 12 for both sentiments.',sections:[
    {label:'Most frequent words — all platforms',type:'pills',sets:keywordSets()},
    {label:'Positive keywords across platforms',type:'pills',sets:keywordSets('pos')},
    {label:'Negative keywords across platforms',type:'pills',sets:keywordSets('neg')}
  ]}
};

window.CMP_MODULES = CMP_MODULES;
// #endregion
let _currentModule: string | null = null;
window._getCurrentModule = function(){ return _currentModule; };
let _compareOpen = false;
let _compareHideTimer: ReturnType<typeof setTimeout> | null = null;

function renderCmpTabs(){
  const tabsEl = document.getElementById('cmp-module-tabs');
  if(!tabsEl) return;
  render(h(ComparisonTabs, {modules: Object.keys(CMP_MODULES), active: _currentModule, fullscreen: false,
    onSelect: window.selectCmpModule, onToggle: window.openCmpFullscreen}), tabsEl);
}

window.selectCmpModule = function(key){
  if(_compareOpen)window.KirunaRoutes.update('discourse',{compare:key.toLowerCase()});
  const prevKey = _currentModule;
  _currentModule = key;
  renderCmpTabs();
  renderCmpBody(key, prevKey);
};

function renderCmpBody(key: string, prevKey: string | null){
  const body = requiredElement('cmp-body');
  if(!body) return;
  const mod = CMP_MODULES[key];
  if(!mod){ render(null, body); body.replaceChildren(); return; }

  // Determine slide direction from tab order
  const keys = Object.keys(CMP_MODULES);
  const prevIdx = prevKey ? keys.indexOf(prevKey) : -1;
  const newIdx  = keys.indexOf(key);
  const dir = (prevIdx < 0 || newIdx > prevIdx) ? 1 : -1;

  function replaceContent(){
    if (!body.querySelector('.cmp-viz-grid')) body.replaceChildren();
    render(h(ComparisonGrid, {module: mod, fullscreen: false, key}), body);
    body.querySelectorAll<HTMLElement>('.cmp-viz-bar[data-w]').forEach(b=>{ b.style.width = b.dataset.w + '%'; });
    body.querySelectorAll<HTMLElement>('.cmp-pill[data-cmp-pill-delay]').forEach(pill=>{
      pill.style.opacity = pill.dataset.cmpPillOp??'';
      pill.style.transform = 'none';
    });
    body.querySelectorAll<HTMLElement>('.cmp-viz-card').forEach(card=>{
      card.style.opacity = '1';
      card.style.transform = 'none';
    });
  }

  // Phone panels use a stable viewport height. Swap before the next paint.
  if(document.documentElement.classList.contains('phone-app')){
    replaceContent();
    body.scrollTop = 0;
    return;
  }

  const SLIDE_PX = 28;
  const panel = document.getElementById('rpt-compare-panel');

  // Capture current panel height before content swap
  const oldH = panel ? panel.offsetHeight : 0;
  if(panel && oldH){
    panel.style.height = oldH + 'px';
    panel.style.maxHeight = 'none'; // 🔴 解除 max-height 的干扰
    panel.style.transition = 'none';
  }

  body.style.transition = 'none';
  body.style.opacity = '0';
  body.style.transform = `translateX(${dir * SLIDE_PX}px)`;

  requestAnimationFrame(()=>{
    replaceContent();

    // Measure new natural height and animate panel to it
    if(panel && oldH){
      // Temporarily let panel expand to measure new height
      panel.style.height = 'auto';
      panel.offsetHeight;
      const newH = Math.min(panel.scrollHeight, window.innerHeight * 0.72);

      // 2. 瞬间设回旧高度（作为动画起点）
      panel.style.height = oldH + 'px';

      void panel.offsetHeight;

      panel.style.transition = 'height .38s cubic-bezier(.4,0,.2,1), opacity .28s ease, box-shadow .38s ease';

      panel.style.height = newH + 'px';
        // Clean up after transition
      setTimeout(()=>{
        panel.style.height = '';
        panel.style.maxHeight = '72vh';
        panel.style.transition = 'transform .36s cubic-bezier(.4,0,.2,1), box-shadow .36s ease, opacity .28s ease';
      }, 420);
    }


    requestAnimationFrame(()=>{
      body.style.transition = 'opacity .45s ease';
      body.style.opacity = '1';
      body.style.transform = 'translateX(0)';
      /* Clear transform after fade so no residual spring */
      setTimeout(()=>{ body.style.transform = ''; body.style.transition = ''; }, 500);
    });
  });
}






function updateCompareBodyOffset(){
  const btn = document.querySelector<HTMLButtonElement>('#rpt-compare-btn');
  const panel = document.getElementById('rpt-compare-panel');
  if(!panel) return;

  if(_compareOpen && btn && getComputedStyle(btn).display !== 'none'){
    const rect = btn.getBoundingClientRect();
    const offset = rect.height + 10; // Tighter reserve keeps the panel shorter while avoiding overlap.
    panel.style.setProperty('--cmp-btn-offset', offset + 'px');
  } else {
    panel.style.setProperty('--cmp-btn-offset', '0px');
  }
}

function setCompareButtonState(isOpen: boolean){
  const btn = document.querySelector<HTMLButtonElement>('#rpt-compare-btn');
  if(btn) btn.innerHTML = isOpen ? '<span class="cmp-icon">✕</span>Close' : '<span class="cmp-icon">⇄</span>Compare';
}

window.closeComparePanel = function(opts = {}){
  window.KirunaRoutes.update('discourse',{compare:null});
  const panel = document.getElementById('rpt-compare-panel');
  if(!panel) return;
  const immediate = !!opts.immediate;

  _compareOpen = false;
  if(_compareHideTimer){
    clearTimeout(_compareHideTimer);
    _compareHideTimer = null;
  }
  panel.classList.remove('open');
  panel.style.setProperty('--cmp-btn-offset', '0px');
  /* Restore back-to-top button */
  const btnTop = document.querySelector<HTMLButtonElement>('#dc-btn-top');
  if(btnTop){ btnTop.style.opacity=''; btnTop.style.pointerEvents=''; }
  setCompareButtonState(false);

  if(immediate){
    panel.style.display='none';
  } else {
    _compareHideTimer = setTimeout(()=>{
      if(!_compareOpen) panel.style.display='none';
      _compareHideTimer = null;
    }, 380);
  }
};

window.openComparePanel = function(){
  window.KirunaRoutes.update('discourse',{compare:(_currentModule||'Sentiment').toLowerCase()});
  const panel = document.getElementById('rpt-compare-panel');
  if(!panel) return;

  const isPhoneCompare = document.documentElement.classList.contains('phone-app');

  _compareOpen = true;
  if(_compareHideTimer){
    clearTimeout(_compareHideTimer);
    _compareHideTimer = null;
  }
  panel.style.display = 'flex';
  if(isPhoneCompare){
    updateCompareBodyOffset();
    panel.classList.add('open');
  } else {
    requestAnimationFrame(()=>{
      if(!_compareOpen) return;
      panel.classList.add('open');
      updateCompareBodyOffset();
    });
  }
  /* Hide back-to-top button so it doesn't overlap compare panel */
  const btnTop = document.querySelector<HTMLButtonElement>('#dc-btn-top');
  if(btnTop){ btnTop.style.opacity='0'; btnTop.style.pointerEvents='none'; }

  if(!_currentModule) window.selectCmpModule('Sentiment');
  else renderCmpTabs();

  setCompareButtonState(true);
};

window.toggleCompare = function(){
  if(_compareOpen) window.closeComparePanel();
  else window.openComparePanel();
};

window.addEventListener('resize', updateCompareBodyOffset);

requiredElement('rpt-compare-btn').addEventListener('click', () => window.toggleCompare());
window.addEventListener('kiruna-page-change', (event: CustomEvent<SitePage>) => {
  if (event.detail === 'discourse') return;
  if (_compareOpen) window.closeComparePanel({immediate:true});
  window.closeCmpFullscreen?.();
});

/* ═══════════════════════════
   Pill-wrap mouse parallax spotlight
═══════════════════════════ */
document.querySelectorAll<HTMLElement>('.dc-pill-wrap').forEach(wrap=>{
  wrap.addEventListener('mousemove', e=>{
    const r = wrap.getBoundingClientRect();
    wrap.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    wrap.style.setProperty('--my', (e.clientY - r.top)  + 'px');
  });
  wrap.addEventListener('mouseleave', ()=>{
    wrap.style.setProperty('--mx', '50%');
    wrap.style.setProperty('--my', '50%');
  });
});

/* ═══════════════════════════
   Chart card entrance animation
   Cards animate in as they enter viewport
═══════════════════════════ */
(function initCardAnimations(){
  const discPage = document.getElementById('page-discourse');
  if(!discPage) return;
  const cardObs = new IntersectionObserver(entries=>{
    entries.forEach(e=>{
      if(e.isIntersecting){
        (e.target as HTMLElement).classList.add('dc-card-in');
        cardObs.unobserve(e.target);
      }
    });
  },{root:discPage, threshold:0.08, rootMargin:'0px 0px -30px 0px'});

  // Observe standalone chart cards (not inside three-col or two-col)
  discPage.querySelectorAll<HTMLElement>('.dc-chart-card:not(.dc-three-col .dc-chart-card):not(.dc-two-col .dc-chart-card)').forEach(card=>{
    cardObs.observe(card);
  });
})();

/* Fix 4: when entering discourse via nav, also land at dc-nav.
   The tab-click handler already calls scrollToNav().
   For the initial page entry from showPage, we handle it in
   the origShowPage wrapper above — discourse page starts at nav. */

})();
