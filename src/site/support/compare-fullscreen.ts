import { requiredElement } from '../core/dom';
import { h, render } from 'vue';
import ComparisonGrid from '../components/ComparisonGrid.vue';
import ComparisonTabs from '../components/ComparisonTabs.vue';

(function(){
  'use strict';

  const overlay   = document.getElementById('cmp-fullscreen-overlay');
  const fsInner   = document.getElementById('cmp-fullscreen-inner');
  const fsBody    = requiredElement('cmp-fs-body');
  const fsTabs    = document.getElementById('cmp-fs-tabs');
  if(!overlay) return;

  let _fsOpen = false;
  let _fsModule: string | null = null;

  /* Build the tab bar inside fullscreen header */
  function _buildFsTabs(activeKey: string){
    const mods = window.CMP_MODULES || {};
    if(!fsTabs || !Object.keys(mods).length) return;
    render(h(ComparisonTabs, {modules: Object.keys(mods), active: activeKey, fullscreen: true,
      onSelect: window._cmpFsSelectModule, onToggle: window.closeCmpFullscreen}), fsTabs);
  }

  /* Render content into fullscreen body — reuses renderCmpBody logic */
  function _renderFsContent(key: string, prevKey: string | null){
    const mods = window.CMP_MODULES || {};
    if(!mods[key]) return;
    const mod = mods[key];
    _fsModule = key;
    _buildFsTabs(key);

    const keys = Object.keys(mods);
    const prevIdx = prevKey ? keys.indexOf(prevKey) : -1;
    const newIdx  = keys.indexOf(key);
    const dir = (prevIdx < 0 || newIdx > prevIdx) ? 1 : -1;

    const grid = h(ComparisonGrid, {module: mod, fullscreen: true, key});
    if(document.documentElement.classList.contains('phone-app')){
      render(grid,fsBody);
      fsBody.scrollTop = 0;
      return;
    }

    const SLIDE_PX = 28;
    /* Capture current fsInner height */
    const oldH = fsInner ? fsInner.offsetHeight : 0;
    if(fsInner && oldH && prevKey){
      fsInner.style.height = oldH + 'px';
      fsInner.style.transition = 'none';
    }

    fsBody.style.transition = 'none';
    fsBody.style.opacity = '0';
    fsBody.style.transform = `translateX(${dir * SLIDE_PX}px)`;
    requestAnimationFrame(()=>{
      render(grid,fsBody);

      /* Animate height of inner container */
      if(fsInner && oldH && prevKey){
        fsInner.style.height = 'auto';
        const newH = Math.min(fsInner.scrollHeight, window.innerHeight * 0.9);
        fsInner.style.height = oldH + 'px';
        requestAnimationFrame(()=>{
          fsInner.style.transition = 'height .38s cubic-bezier(.4,0,.2,1)';
          fsInner.style.height = newH + 'px';
          setTimeout(()=>{
            fsInner.style.height = '';
            fsInner.style.transition = '';
          }, 420);
        });
      }

      requestAnimationFrame(()=>{
        fsBody.style.transition = 'opacity .45s ease';
        fsBody.style.opacity = '1';
        fsBody.style.transform = 'translateX(0)';
        setTimeout(()=>{ fsBody.style.transform = ''; fsBody.style.transition = ''; }, 500);
      });
    });
  }

  window._cmpFsSelectModule = function(key){
    const prev = _fsModule;
    _renderFsContent(key, prev);
  };

  window.openCmpFullscreen = function(){
    if(_fsOpen) return;
    _fsOpen = true;
    document.body.classList.add('overlay-open');
    /* Start with the currently active compare module, or first */
    const mods = window.CMP_MODULES || {};
    const cur  = window._getCurrentModule ? window._getCurrentModule() : null;
    const activeKey = cur || (Object.keys(mods)[0] || 'Sentiment');
    overlay.style.display = 'flex';
    requestAnimationFrame(()=>{
      overlay.classList.add('cmp-fs-open');
      _renderFsContent(activeKey, null);
    });
    document.body.style.overflow = 'hidden';
  };

  window.closeCmpFullscreen = function(){
    if(!_fsOpen) return;
    overlay.classList.add('cmp-fs-closing');
    setTimeout(()=>{
      overlay.classList.remove('cmp-fs-open','cmp-fs-closing');
      overlay.style.display = 'none';
      render(null, fsBody);
      document.body.style.overflow = '';
      document.body.classList.remove('overlay-open');
      _fsOpen = false;
    }, 280);
  };

  /* Close on backdrop click — only when clicking the dark backdrop itself */
  overlay.addEventListener('click', e=>{
    if(e.target === overlay) window.closeCmpFullscreen();
  });
  document.addEventListener('keydown', e=>{
    if(e.key === 'Escape' && _fsOpen) window.closeCmpFullscreen();
  });
})();
