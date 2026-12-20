import { requiredElement, requiredChild } from './core/dom';

interface GalleryTransform {x: number; y: number; scale: number}
interface GalleryZoom extends GalleryTransform {
  open: boolean;
  minimapDrag?: boolean;
  pointers: Map<number,{x:number; y:number}>;
  dragStart: {x:number; y:number; baseX:number; baseY:number} | null;
  pinchStart: GalleryTransform & {dist:number} | null;
}
import { createApp, h, nextTick, shallowReactive } from 'vue';
import type { GalleryGroup, GalleryItem } from './components/types';
import GalleryGrid from './components/GalleryGrid.vue';

// #region 01-collection

/* ════════════════════════════════════════════════
   GALLERY — build + navigate
   ════════════════════════════════════════════════ */
(function(){
  const galleryVm = shallowReactive<{groups: GalleryGroup[]; activeYear: string | null}>({groups: [], activeYear: null});
  let mounted = false;

  /* Palette: one shade per category for Inside Map tiles */
  const TILE_COLORS={
    mine:'#c9a8a8',urban:'#9bbbd4',infra:'#b8a8cc',social:'#9dbfb0',env:'#ccc5a0',imported:'#656d78'
  };

  /* Generate subtle grey gradient — unified across all tiles */
  function tileGradient(seed: number){
    const base=210; // grey lightness base
    const d=((seed*17)%24)-12;
    const v=Math.min(235,Math.max(185,base+d));
    const v2=Math.min(235,Math.max(185,base+d-14));
    const angle=110+(seed%60);
    return `linear-gradient(${angle}deg,rgb(${v},${v},${v}) 0%,rgb(${v2},${v2},${v2}) 100%)`;
  }

  function galleryImageUrl(source: string, id: number){
    return `images/${source}/${source}-${String(id).padStart(3,'0')}.jpg`;
  }

  function collectItems(){
    /* Inside Map events */
    const inside=(window.EVS||[]).filter(ev=>ev.cat!=='imported').map(ev=>({
      id:'inside-'+ev.id,
      evId:ev.id,
      source:'inside',
      year:ev.year,
      title:ev.title,
      meta:ev.year+' · '+(window.CL&&window.CL[ev.cat]?window.CL[ev.cat]:ev.cat),
      color:TILE_COLORS[ev.cat]||'#c8c8cc',
      imgUrl:ev.imgUrl||galleryImageUrl('inside',ev.id),
    }));

    const outside=window.KirunaOutsideData.DOCS.filter(doc=>!doc.imported).map(doc=>({
      id:'outside-'+doc.id,docIdx:doc.id,source:'outside',year:doc.year,
      title:doc.title,meta:doc.rawDate+' · '+doc.field,
      imgUrl:galleryImageUrl('outside',doc.id)
    }));
    return [...inside,...outside].sort((a,b)=>a.year-b.year);
  }

  async function buildGallery(){
    const content=document.getElementById('gallery-content');
    const countLabel=document.getElementById('gallery-count-label');
    if(!content) return;
    if (!mounted) {
      createApp({render: () => h(GalleryGrid, {
        ...galleryVm, onOpen: openLightbox, onJump: (year: string) => { galleryVm.activeYear = year; }
      })}).mount(content);
      mounted = true;
    }

    const items=collectItems();
    if(countLabel) countLabel.textContent=items.length+' items';

    const byYear: Record<string, GalleryItem[]> = {};
    items.forEach(item=>{
      const y=item.year||0;
      if(!byYear[y]) byYear[y]=[];
      byYear[y].push(item);
    });

    const years=Object.keys(byYear).sort((a,b)=>+a-+b);
    galleryVm.groups=years.map(year=>({
      year,label:year==='0'?'Undated':year,
      items:byYear[year].map((item,i)=>({
        ...item,
        previewUrl:item.imgUrl.replace(/^images\/(?:inside|outside)\/((?:inside|outside)-\d+)\.jpg$/, 'previews/$1.webp'),
        gradient:tileGradient(i+byYear[year].length)
      }))
    }));
    bindGalleryRail();
    return nextTick();
  }

  function bindGalleryRail(){
    const rail=document.getElementById('gallery-year-rail-nodes');
    const railEl=document.getElementById('gallery-year-rail');
    if(!rail) return;

    if(railEl && !railEl._keysBound){
      railEl._keysBound=true;
      railEl.setAttribute('tabindex','0');
      railEl.addEventListener('keydown',e=>{
        const active=rail.querySelector<HTMLElement>('.gallery-rail-node.active')||rail.firstElementChild;
        if(e.key==='ArrowDown'){
          e.preventDefault();
          const next=active?.nextElementSibling as HTMLElement;
          if(next){next.focus();next.click();}
        }
        if(e.key==='ArrowUp'){
          e.preventDefault();
          const prev=active?.previousElementSibling as HTMLElement;
          if(prev){prev.focus();prev.click();}
        }
      });
    }

    /* Track scroll to highlight active year */
    const scroll=document.getElementById('gallery-scroll');
    if(scroll && !scroll._railScrollBound){
      scroll._railScrollBound=true;
      scroll.addEventListener('scroll',()=>{
        const groups=document.querySelectorAll<HTMLElement>('.gallery-year-group');
        let activeYear=null;
        const scrollTop=scroll.getBoundingClientRect().top;
        groups.forEach(g=>{
          const rect=g.getBoundingClientRect();
          if(rect.top<=scrollTop+100) activeYear=g.dataset.year;
        });
        galleryVm.activeYear=activeYear;
      },{passive:true});
    }
  }

// #endregion

// #region 02-lightbox-controls
  /* ── Lightbox ── */
  let _lightboxEl: HTMLElement | null = null;
  let _lightboxItems: HTMLElement[]=[];
  let _lightboxIdx=0;
  let _lightboxNatW=0;
  let _lightboxNatH=0;
  let _lightboxDrag: {x:number;y:number;dx:number;dy:number;pointerId:number | null;moved:boolean} | null = null;
  let _lightboxImgSrc='';
  let _galleryFsState: GalleryZoom | null = null;
  let _galleryContrastRaf=0;

  function ensureLightbox(){
    if(_lightboxEl) return _lightboxEl;
    const lb=document.createElement('div');
    lb.id='gallery-lightbox';
    lb.innerHTML=`
      <div class="glb-backdrop"></div>
      <div class="glb-card">
        <button class="glb-close" aria-label="Close">✕</button>
        <div class="glb-img" id="glb-img">
          <button class="glb-full-btn" id="glb-full-btn" aria-label="Open image fullscreen" title="Open fullscreen">
            <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
              <path d="M4 8V4h4M14 4h4v4M18 14v4h-4M8 18H4v-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
        </div>
        <div class="glb-info">
          <div class="glb-title" id="glb-title"></div>
          <div class="glb-meta" id="glb-meta"></div>
          <div class="glb-actions">
            <button class="glb-action-btn" id="glb-btn-time">View on Time <span class="icon-out" aria-hidden="true"></span></button>
            <button class="glb-action-btn glb-action-btn-sec" id="glb-btn-map">View on Map <span class="icon-out" aria-hidden="true"></span></button>
          </div>
        </div>
      </div>
      <button class="glb-nav glb-prev" aria-label="Previous">‹</button>
      <button class="glb-nav glb-next" aria-label="Next">›</button>
      <div class="glb-counter" id="glb-counter">1 / 1</div>`;
    document.body.appendChild(lb);
    requiredChild(lb,'.glb-backdrop').addEventListener('click',closeLightbox);
    requiredChild(lb,'.glb-close').addEventListener('click',closeLightbox);
    requiredChild(lb,'.glb-prev').addEventListener('click',()=>stepLightbox(-1));
    requiredChild(lb,'.glb-next').addEventListener('click',()=>stepLightbox(1));
    requiredChild(lb,'#glb-full-btn').addEventListener('click',e=>{
      e.stopPropagation();
      openGalleryImageFullscreen();
    });
    _bindLightboxSwipe(lb);
    document.addEventListener('keydown',lbKeyHandler);
    _lightboxEl=lb;
    return lb;
  }

  let contrastCanvas: HTMLCanvasElement;
  function _controlContrastLuminance(img: HTMLImageElement | null,control: HTMLElement | null){
    if(!img||!control||!img.complete||!img.naturalWidth||!img.naturalHeight) return 24;
    const imgRect=img.getBoundingClientRect();
    const controlRect=control.getBoundingClientRect();
    const points=[
      [0.32,0.32],[0.50,0.32],[0.68,0.32],
      [0.32,0.50],[0.50,0.50],[0.68,0.50],
      [0.32,0.68],[0.50,0.68],[0.68,0.68]
    ];
    try{
      const canvas=contrastCanvas||(contrastCanvas=document.createElement('canvas'));
      canvas.width=1;canvas.height=1;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      if(!ctx)return 24;
      let total=0;
      let count=0;
      for(const [px,py] of points){
        const cx=controlRect.left+controlRect.width*px;
        const cy=controlRect.top+controlRect.height*py;
        if(cx<imgRect.left||cx>imgRect.right||cy<imgRect.top||cy>imgRect.bottom) continue;
        const sx=Math.max(0,Math.min(img.naturalWidth-1,((cx-imgRect.left)/imgRect.width)*img.naturalWidth));
        const sy=Math.max(0,Math.min(img.naturalHeight-1,((cy-imgRect.top)/imgRect.height)*img.naturalHeight));
        ctx.clearRect(0,0,1,1);
        ctx.drawImage(img,sx,sy,1,1,0,0,1,1);
        const [r,g,b]=ctx.getImageData(0,0,1,1).data;
        total+=0.2126*r+0.7152*g+0.0722*b;
        count++;
      }
      return count?total/count:24;
    }catch(err){
      return 24;
    }
  }

  function _applyControlContrast(control: HTMLElement | null,luminance: number){
    if(!control) return;
    const onDark=luminance<132;
    control.classList.toggle('contrast-on-dark',onDark);
    control.classList.toggle('contrast-on-light',!onDark);
  }

  function _refreshGalleryControlContrast(){
    if(_galleryContrastRaf) cancelAnimationFrame(_galleryContrastRaf);
    _galleryContrastRaf=requestAnimationFrame(()=>{
      _galleryContrastRaf=0;
      const lightboxImg=document.querySelector<HTMLImageElement>('#glb-img .glb-img-layer:last-child img');
      const fullBtn=document.getElementById('glb-full-btn');
      const lightboxClose=document.querySelector<HTMLElement>('.glb-close');
      _applyControlContrast(fullBtn,_controlContrastLuminance(lightboxImg,fullBtn));
      _applyControlContrast(lightboxClose,_controlContrastLuminance(lightboxImg,lightboxClose));
      const fsOverlay=document.getElementById('gallery-img-fullscreen');
      if(fsOverlay?.classList.contains('open')){
        const fsImg=fsOverlay.querySelector<HTMLImageElement>('.gif-img');
        const fsClose=fsOverlay.querySelector<HTMLElement>('.gif-close');
        _applyControlContrast(fsClose,_controlContrastLuminance(fsImg,fsClose));
      }
    });
  }

  function _bindLightboxSwipe(lb: HTMLElement){
    const start=(x: number,y: number,pointerId: number | null)=>{
      if(!lb.classList.contains('open')) return;
      _lightboxDrag={x,y,dx:0,dy:0,pointerId,moved:false};
    };
    const move=(x: number,y: number)=>{
      if(!_lightboxDrag) return;
      _lightboxDrag.dx=x-_lightboxDrag.x;
      _lightboxDrag.dy=y-_lightboxDrag.y;
      if(Math.abs(_lightboxDrag.dx)>8||Math.abs(_lightboxDrag.dy)>8) _lightboxDrag.moved=true;
    };
    const end=()=>{
      if(!_lightboxDrag) return;
      const {dx,dy,moved}= _lightboxDrag;
      _lightboxDrag=null;
      if(!moved) return;
      const threshold=Math.max(42, Math.min(92, window.innerWidth*0.12));
      if(Math.abs(dx)>threshold && Math.abs(dx)>Math.abs(dy)*1.25){
        stepLightbox(dx<0?1:-1);
      }
    };
    lb.addEventListener('pointerdown',e=>{
      if((e.target as HTMLElement).closest<HTMLElement>('.glb-nav,.glb-close,.glb-action-btn,.glb-full-btn')) return;
      start(e.clientX,e.clientY,e.pointerId);
      try{ lb.setPointerCapture(e.pointerId); }catch(err){}
    });
    lb.addEventListener('pointermove',e=>{
      if(!_lightboxDrag||_lightboxDrag.pointerId!==e.pointerId) return;
      move(e.clientX,e.clientY);
    });
    lb.addEventListener('pointerup',e=>{
      if(_lightboxDrag&&_lightboxDrag.pointerId===e.pointerId) end();
    });
    lb.addEventListener('pointercancel',()=>{ _lightboxDrag=null; });
    if(!window.PointerEvent){
      lb.addEventListener('touchstart',e=>{
        if((e.target as HTMLElement).closest<HTMLElement>('.glb-nav,.glb-close,.glb-action-btn,.glb-full-btn')) return;
        const t=e.touches&&e.touches[0]; if(t) start(t.clientX,t.clientY,null);
      },{passive:true});
      lb.addEventListener('touchmove',e=>{
        if(!_lightboxDrag) return;
        const t=e.touches&&e.touches[0]; if(t) move(t.clientX,t.clientY);
      },{passive:true});
      lb.addEventListener('touchend',end,{passive:true});
      lb.addEventListener('touchcancel',()=>{ _lightboxDrag=null; },{passive:true});
    }
  }

  function lbKeyHandler(e: KeyboardEvent){
    if(!_lightboxEl||!_lightboxEl.classList.contains('open')) return;
    if(_galleryFsState?.open){
      if(e.key==='Escape') closeGalleryImageFullscreen();
      return;
    }
    if(e.key==='Escape') closeLightbox();
    if(e.key==='ArrowLeft') stepLightbox(-1);
    if(e.key==='ArrowRight') stepLightbox(1);
  }

// #endregion

// #region 03-lightbox-frame
  function openLightbox(tile: HTMLElement){
    const lb=ensureLightbox();
    _lightboxItems=Array.from(document.querySelectorAll<HTMLElement>('.gallery-tile'));
    _lightboxIdx=_lightboxItems.indexOf(tile);
    renderLightboxFrame();
    lb.classList.add('open');
    document.body.style.overflow='hidden';
    /* Keep nav arrows fixed to viewport edges and viewport vertical center */
    requestAnimationFrame(()=>{ requestAnimationFrame(_positionNavArrows); });
    if(!window._glbResizeBound){
      window._glbResizeBound=true;
      window.addEventListener('resize',()=>{
        _resizeLightboxToCurrentImage();
        _positionNavArrows();
      },{passive:true});
    }
  }

  function _resizeLightboxToCurrentImage(){
    const lb=_lightboxEl; if(!lb||!lb.classList.contains('open')) return;
    if(_lightboxNatW&&_lightboxNatH) _setLightboxImageSize(_lightboxNatW,_lightboxNatH);
  }

  function _setLightboxImageSize(natW: number,natH: number){
    const lb=_lightboxEl; if(!lb||!natW||!natH) return;
    const card=lb.querySelector<HTMLElement>('.glb-card');
    const imgArea=requiredElement('glb-img');
    if(!card||!imgArea) return;
    _lightboxNatW=natW;
    _lightboxNatH=natH;
    const ratio=natW/natH;
    const root=document.documentElement;
    const isPhone=root.classList.contains('phone-app')||window.innerWidth<=640;
    const gap=isPhone?8:12;
    const viewportPad=isPhone?6:10;
    const arrowW=isPhone?44:52;
    const navReserve=(arrowW + gap + viewportPad) * 2;
    const maxW=Math.max(180, Math.min(880, window.innerWidth - navReserve));
    const maxH=Math.max(180, Math.min(window.innerHeight*0.64, 620));
    let displayW=maxW;
    let displayH=displayW/ratio;
    if(displayH>maxH){
      displayH=maxH;
      displayW=displayH*ratio;
    }
    displayW=Math.max(160, Math.min(maxW, displayW));
    displayH=Math.max(140, Math.min(maxH, displayH));
    card.style.width=Math.round(displayW)+'px';
    imgArea.style.height=Math.round(displayH)+'px';
    requestAnimationFrame(_positionNavArrows);
  }

  function _resetLightboxImageSize(){
    const lb=_lightboxEl; if(!lb) return;
    const card=lb.querySelector<HTMLElement>('.glb-card');
    const imgArea=requiredElement('glb-img');
    _lightboxNatW=0;
    _lightboxNatH=0;
    if(card) card.style.width='';
    if(imgArea) imgArea.style.height='';
    requestAnimationFrame(_positionNavArrows);
  }

  function _positionNavArrows(){
    const lb=_lightboxEl; if(!lb||!lb.classList.contains('open')) return;
    const prev=requiredChild(lb,'.glb-prev');
    const next=requiredChild(lb,'.glb-next');
    if(!prev||!next) return;
    const isPhone=document.documentElement.classList.contains('phone-app')||window.innerWidth<=640;
    const arrowW=prev.getBoundingClientRect().width||52;
    const viewportPad=isPhone?6:8;
    const arrowTop=Math.max(viewportPad + arrowW/2, Math.min(window.innerHeight - viewportPad - arrowW/2, window.innerHeight/2));
    prev.style.left=viewportPad+'px';
    next.style.left=Math.max(viewportPad, window.innerWidth - arrowW - viewportPad)+'px';
    prev.style.top=arrowTop+'px';
    next.style.top=arrowTop+'px';
    /* Override CSS-based right/left so they don't conflict */
    prev.style.right='auto';
    next.style.right='auto';
  }

  function _applyTileToFrame(tile: HTMLElement, animate: boolean, direction: number){
    if(!tile.dataset.galleryId)return;
    const [routeSource,routeId]=tile.dataset.galleryId.split('-');
    window.KirunaRoutes.update('gallery',{source:routeSource as 'inside' | 'outside',item:Number(routeId)});
    const lb=_lightboxEl; if(!lb) return;
    const imgEl=requiredElement('glb-img');

    /* Crossfade: create new layer on top, fade out old */
    const newLayer=document.createElement('div');
    newLayer.className='glb-img-layer';
    const tileImg=tile.dataset.galleryImgUrl;
    const tileFallback=tile.dataset.galleryGradient||'#d0d0d0';
    const fullBtn=document.getElementById('glb-full-btn');
    if(fullBtn) fullBtn.hidden=!tileImg;
    if(tileImg){
      _lightboxImgSrc=tileImg;
      newLayer.style.background='#1c1c1e';
      const img=document.createElement('img');
      img.alt=tile.dataset.galleryTitle||'Gallery image';
      img.decoding='async';
      img.onload=()=>{
        _setLightboxImageSize(img.naturalWidth,img.naturalHeight);
        _refreshGalleryControlContrast();
      };
      img.onerror=_resetLightboxImageSize;
      img.src=tileImg;
      newLayer.appendChild(img);
    } else {
      _lightboxImgSrc='';
      newLayer.style.background=tileFallback;
      _resetLightboxImageSize();
    }

    if(animate){
      /* Start new layer transparent, slide it in from direction */
      const dx=direction>0?'30px':'-30px';
      newLayer.style.opacity='0';
      newLayer.style.transform=`translateX(${dx})`;
      newLayer.style.transition='opacity .32s cubic-bezier(.4,0,.2,1), transform .36s cubic-bezier(.22,1,.36,1)';
      imgEl.appendChild(newLayer);

      /* Fade out existing layers */
      const oldLayers=Array.from(imgEl.querySelectorAll<HTMLElement>('.glb-img-layer:not(:last-child)'));
      oldLayers.forEach(l=>{
        l.style.transition='opacity .28s ease, transform .32s cubic-bezier(.4,0,.2,1)';
        l.style.opacity='0';
        l.style.transform=`translateX(${direction>0?'-20px':'20px'})`;
      });

      /* Trigger animation */
      requestAnimationFrame(()=>{
        requestAnimationFrame(()=>{
          newLayer.style.opacity='1';
          newLayer.style.transform='translateX(0)';
          /* Remove old layers after transition */
          setTimeout(()=>{ oldLayers.forEach(l=>l.remove()); }, 380);
        });
      });
    } else {
      /* No animation — clear and set directly */
      imgEl.querySelectorAll<HTMLElement>('.glb-img-layer').forEach(layer=>layer.remove());
      newLayer.style.opacity='1';
      imgEl.appendChild(newLayer);
    }

    /* Update text content */
    requiredElement('glb-title').textContent=tile.dataset.galleryTitle||'';
    requiredElement('glb-meta').textContent=tile.dataset.galleryMeta||'';

    /* Counter */
    const counter=document.getElementById('glb-counter');
    if(counter) counter.textContent=(_lightboxIdx+1)+' / '+_lightboxItems.length;

    /* Nav visibility */
    requiredChild(lb,'.glb-prev').hidden=_lightboxIdx<=0;
    requiredChild(lb,'.glb-next').hidden=_lightboxIdx>=_lightboxItems.length-1;
    _refreshGalleryControlContrast();
  }

// #endregion

// #region 04-fullscreen
  function ensureGalleryImageFullscreen(){
    let overlay=document.getElementById('gallery-img-fullscreen');
    if(overlay) return overlay;
    overlay=document.createElement('div');
    overlay.id='gallery-img-fullscreen';
    overlay.innerHTML=`
      <img class="gif-img" alt="Fullscreen gallery image" draggable="false">
      <div class="gif-hud">
        <div class="gif-minimap" aria-hidden="true">
          <img class="gif-minimap-img" alt="">
          <div class="gif-minimap-view"></div>
        </div>
        <div class="gif-zoom" aria-label="Image zoom controls">
          <button class="gif-zoom-btn gif-zoom-in" aria-label="Zoom in" type="button">+</button>
          <div class="gif-zoom-label">100%</div>
          <button class="gif-zoom-btn gif-zoom-out" aria-label="Zoom out" type="button">−</button>
        </div>
      </div>
      <button class="gif-close" aria-label="Exit fullscreen" title="Exit fullscreen">✕</button>`;
    document.body.appendChild(overlay);
    const img=overlay.querySelector<HTMLImageElement>('.gif-img');
    if(!img)return overlay;
    const close=requiredChild(overlay,'.gif-close');
    close.addEventListener('click',closeGalleryImageFullscreen);
    requiredChild(overlay,'.gif-zoom-in').addEventListener('click',e=>{
      e.stopPropagation();
      if(_galleryFsState) _setGalleryFsTransform({scale:Math.min(5,_galleryFsState.scale*1.18)});
    });
    requiredChild(overlay,'.gif-zoom-out').addEventListener('click',e=>{
      e.stopPropagation();
      if(_galleryFsState) _setGalleryFsTransform({scale:Math.max(1,_galleryFsState.scale/1.18)});
    });
    const minimap=requiredChild(overlay,'.gif-minimap');
    const dragMinimap=(e:PointerEvent)=>{
      if(!_galleryFsState?.open) return;
      e.preventDefault();
      _setGalleryFsFromMinimap(e.clientX,e.clientY);
    };
    minimap.addEventListener('pointerdown',e=>{
      e.stopPropagation();
      minimap.setPointerCapture?.(e.pointerId);
      if(!_galleryFsState)return;
      _galleryFsState.minimapDrag=true;
      dragMinimap(e);
    });
    minimap.addEventListener('pointermove',e=>{
      if(_galleryFsState?.minimapDrag) dragMinimap(e);
    });
    const endMinimap=()=>{
      if(_galleryFsState) _galleryFsState.minimapDrag=false;
    };
    minimap.addEventListener('pointerup',endMinimap);
    minimap.addEventListener('pointercancel',endMinimap);
    overlay.addEventListener('dblclick',e=>{
      if((e.target as HTMLElement).closest<HTMLElement>('.gif-close,.gif-zoom')) return;
      if(!_galleryFsState) return;
      const nextScale=_galleryFsState.scale>1.05?1:2;
      _setGalleryFsTransform({scale:nextScale,x:0,y:0});
    });
    overlay.addEventListener('wheel',e=>{
      if(!_galleryFsState?.open) return;
      e.preventDefault();
      const delta=e.deltaY<0?0.12:-0.12;
      const nextScale=Math.max(1,Math.min(5,_galleryFsState.scale + delta*_galleryFsState.scale));
      _setGalleryFsTransform({scale:nextScale});
    },{passive:false});
    overlay.addEventListener('pointerdown',e=>{
      if((e.target as HTMLElement).closest<HTMLElement>('.gif-close,.gif-zoom,.gif-minimap')) return;
      if(!_galleryFsState?.open) return;
      overlay.setPointerCapture?.(e.pointerId);
      _galleryFsState.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(_galleryFsState.pointers.size===1){
        _galleryFsState.dragStart={x:e.clientX,y:e.clientY,baseX:_galleryFsState.x,baseY:_galleryFsState.y};
      } else if(_galleryFsState.pointers.size===2){
        const pts=[..._galleryFsState.pointers.values()];
        _galleryFsState.pinchStart={
          dist:Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y),
          scale:_galleryFsState.scale,
          x:_galleryFsState.x,
          y:_galleryFsState.y
        };
      }
    });
    overlay.addEventListener('pointermove',e=>{
      if(!_galleryFsState?.open||!_galleryFsState.pointers.has(e.pointerId)) return;
      _galleryFsState.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(_galleryFsState.pointers.size===2&&_galleryFsState.pinchStart){
        const pts=[..._galleryFsState.pointers.values()];
        const dist=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y);
        const nextScale=Math.max(1,Math.min(5,_galleryFsState.pinchStart.scale*(dist/_galleryFsState.pinchStart.dist)));
        _setGalleryFsTransform({scale:nextScale});
        return;
      }
      if(_galleryFsState.pointers.size===1&&_galleryFsState.dragStart){
        const start=_galleryFsState.dragStart;
        _setGalleryFsTransform({
          x:start.baseX + e.clientX - start.x,
          y:start.baseY + e.clientY - start.y
        });
      }
    });
    const endPointer=(e:PointerEvent)=>{
      if(!_galleryFsState) return;
      _galleryFsState.pointers.delete(e.pointerId);
      _galleryFsState.dragStart=null;
      _galleryFsState.pinchStart=null;
    };
    overlay.addEventListener('pointerup',endPointer);
    overlay.addEventListener('pointercancel',endPointer);
    img.addEventListener('load',()=>{
      _syncGalleryMinimapRatio();
      _setGalleryFsTransform({scale:1,x:0,y:0});
      _refreshGalleryControlContrast();
    });
    return overlay;
  }

  function _syncGalleryMinimapRatio(){
    const overlay=document.getElementById('gallery-img-fullscreen');
    if(!overlay) return;
    const img=overlay.querySelector<HTMLImageElement>('.gif-img');
    const minimap=requiredChild(overlay,'.gif-minimap');
    if(!img||!minimap) return;
    const w=img.naturalWidth||_lightboxNatW||0;
    const h=img.naturalHeight||_lightboxNatH||0;
    if(w>0&&h>0){
      minimap.style.setProperty('--gif-minimap-ratio', `${w} / ${h}`);
    }else{
      minimap.style.removeProperty('--gif-minimap-ratio');
    }
  }

  function _setGalleryFsTransform(next: Partial<GalleryTransform>){
    if(!_galleryFsState) return;
    const renderedScale=Math.max(1,_galleryFsState.scale||1);
    if(next.scale!=null&&Number.isFinite(next.scale)) _galleryFsState.scale=next.scale;
    if(next.x!=null&&Number.isFinite(next.x)) _galleryFsState.x=next.x;
    if(next.y!=null&&Number.isFinite(next.y)) _galleryFsState.y=next.y;
    if(_galleryFsState.scale<=1.0001){
      _galleryFsState.scale=1;
      _galleryFsState.x=0;
      _galleryFsState.y=0;
    }
    const bounds=_galleryFsMetrics(_galleryFsState.scale,renderedScale);
    if(bounds){
      _galleryFsState.x=Math.max(-bounds.maxX,Math.min(bounds.maxX,_galleryFsState.x));
      _galleryFsState.y=Math.max(-bounds.maxY,Math.min(bounds.maxY,_galleryFsState.y));
    }
    const img=document.querySelector<HTMLElement>('#gallery-img-fullscreen .gif-img');
    if(img){
      img.style.transform=`translate3d(${_galleryFsState.x}px,${_galleryFsState.y}px,0) scale(${_galleryFsState.scale})`;
    }
    _syncGalleryFsHud();
    _refreshGalleryControlContrast();
  }

  function _galleryFsMetrics(scaleOverride?: number,renderedScaleOverride?: number){
    if(!_galleryFsState) return null;
    const img=document.querySelector<HTMLElement>('#gallery-img-fullscreen .gif-img');
    if(!img) return null;
    const rect=img.getBoundingClientRect();
    const scale=Math.max(1,scaleOverride||_galleryFsState.scale||1);
    const renderedScale=Math.max(1,renderedScaleOverride||_galleryFsState.scale||1);
    if(!rect.width||!rect.height) return null;
    const baseW=rect.width/renderedScale;
    const baseH=rect.height/renderedScale;
    const scaledW=baseW*scale;
    const scaledH=baseH*scale;
    const maxX=Math.max(0,(scaledW-window.innerWidth)/2);
    const maxY=Math.max(0,(scaledH-window.innerHeight)/2);
    const viewW=maxX?Math.max(8,Math.min(100,(window.innerWidth/scaledW)*100)):100;
    const viewH=maxY?Math.max(8,Math.min(100,(window.innerHeight/scaledH)*100)):100;
    return {maxX,maxY,viewW,viewH};
  }

  function _syncGalleryFsHud(){
    if(!_galleryFsState) return;
    const overlay=document.getElementById('gallery-img-fullscreen');
    if(!overlay) return;
    const label=overlay.querySelector<HTMLElement>('.gif-zoom-label');
    if(label) label.textContent=Math.round(_galleryFsState.scale*100)+'%';
    const view=overlay.querySelector<HTMLElement>('.gif-minimap-view');
    if(view){
      const metrics=_galleryFsMetrics();
      if(!metrics) return;
      const rangeX=100-metrics.viewW;
      const rangeY=100-metrics.viewH;
      const xNorm=metrics.maxX?Math.max(-1,Math.min(1,_galleryFsState.x/metrics.maxX)):0;
      const yNorm=metrics.maxY?Math.max(-1,Math.min(1,_galleryFsState.y/metrics.maxY)):0;
      view.style.width=metrics.viewW+'%';
      view.style.height=metrics.viewH+'%';
      view.style.left=(rangeX/2 - xNorm*rangeX/2)+'%';
      view.style.top=(rangeY/2 - yNorm*rangeY/2)+'%';
    }
  }

  function _setGalleryFsFromMinimap(clientX: number,clientY: number){
    if(!_galleryFsState) return;
    const minimap=document.querySelector<HTMLElement>('#gallery-img-fullscreen .gif-minimap');
    const metrics=_galleryFsMetrics();
    if(!minimap||!metrics) return;
    const rect=minimap.getBoundingClientRect();
    const rangeX=100-metrics.viewW;
    const rangeY=100-metrics.viewH;
    const rawLeft=(clientX-rect.left)/rect.width*100 - metrics.viewW/2;
    const rawTop=(clientY-rect.top)/rect.height*100 - metrics.viewH/2;
    const left=Math.max(0,Math.min(rangeX,rawLeft));
    const top=Math.max(0,Math.min(rangeY,rawTop));
    const xNorm=rangeX?((rangeX/2-left)/(rangeX/2)):0;
    const yNorm=rangeY?((rangeY/2-top)/(rangeY/2)):0;
    _setGalleryFsTransform({
      x:xNorm*metrics.maxX,
      y:yNorm*metrics.maxY
    });
  }

  function openGalleryImageFullscreen(){
    if(!_lightboxImgSrc) return;
    const overlay=ensureGalleryImageFullscreen();
    const img=overlay.querySelector<HTMLImageElement>('.gif-img');
    const mini=overlay.querySelector<HTMLImageElement>('.gif-minimap-img');
    if(!img)return;
    _galleryFsState={open:true,scale:1,x:0,y:0,pointers:new Map(),dragStart:null,pinchStart:null};
    img.src=_lightboxImgSrc;
    if(mini) mini.src=_lightboxImgSrc;
    img.alt=requiredElement('glb-title')?.textContent||'Fullscreen gallery image';
    _syncGalleryMinimapRatio();
    _setGalleryFsTransform({scale:1,x:0,y:0});
    overlay.classList.add('open');
    document.body.style.overflow='hidden';
    _refreshGalleryControlContrast();
  }

  function closeGalleryImageFullscreen(){
    const overlay=document.getElementById('gallery-img-fullscreen');
    if(!overlay) return;
    overlay.classList.remove('open');
    _galleryFsState=null;
    if(!_lightboxEl?.classList.contains('open')) document.body.style.overflow='';
  }

// #endregion

// #region 05-actions
  function wireLightboxActions(tile: HTMLElement){
    const galleryId=tile.dataset.galleryId||'';
    const parts=galleryId.split('-');
    const source=parts[0];
    const id=Number(parts[1]);

    const btnTime=requiredElement('glb-btn-time');
    const btnMap=requiredElement('glb-btn-map');

    if(source==='inside'){
      const ev=(window.EVS||[]).find(e=>e.id===id);
      const year=ev?ev.year:null;
      btnTime.style.display='inline-flex';
      btnMap.style.display='inline-flex';
      btnTime.onclick=()=>{
        closeLightbox();
        if(typeof window.openTimeline2View==='function') window.openTimeline2View('overview',year,'gallery',id);
        else if(typeof window.showPage==='function') window.showPage('timeline2','gallery');
      };
      btnMap.onclick=()=>{
        closeLightbox();
        if(typeof window.openGalleryToMap==='function') window.openGalleryToMap(id);
        else { if(typeof window.showPage==='function') window.showPage('archive','gallery'); setTimeout(()=>{ if(typeof window.selectEvent==='function') window.selectEvent(id); },200); }
      };
    } else {
      const year=Number((tile.dataset.galleryMeta||'').match(/\d{4}/)?.[0])||null;
      btnTime.style.display='inline-flex';
      btnMap.style.display='none';
      btnTime.onclick=()=>{
        closeLightbox();
        if(typeof window.openOutsideFromGallery==='function') window.openOutsideFromGallery(id,year);
        else if(typeof window.openOutsideSearchResult==='function') window.openOutsideSearchResult(id,year);
        else if(typeof window.showPage==='function') window.showPage('timeline2','gallery');
      };
    }
  }

  function renderLightboxFrame(){
    if(!_lightboxEl) return;
    const tile=_lightboxItems[_lightboxIdx];
    if(!tile) return;
    _applyTileToFrame(tile, true, 1);
    wireLightboxActions(tile);
  }

  function stepLightbox(dir: number){
    const next=_lightboxIdx+dir;
    if(next<0||next>=_lightboxItems.length) return;
    _lightboxIdx=next;
    const tile=_lightboxItems[_lightboxIdx];
    if(!tile) return;

    /* Smooth crossfade with direction */
    _applyTileToFrame(tile, true, dir);

    wireLightboxActions(tile);
  }

  function closeLightbox(){
    if(!_lightboxEl) return;
    if(_lightboxEl.classList.contains('open'))window.KirunaRoutes.update('gallery',{item:null});
    closeGalleryImageFullscreen();
    _lightboxEl.classList.add('lb-closing');
    _lightboxEl.classList.remove('open');
    setTimeout(()=>{
      if(_lightboxEl) _lightboxEl.classList.remove('lb-closing');
      document.body.style.overflow='';
    }, 280);
  }

  function openGalleryItem(source: string, id: number){
    if(typeof window.showPage==='function') window.showPage('gallery', source==='inside'?'archive':'timeline2');

    let attempts=0;
    function tryFocus(){
      attempts++;
      const galleryId=source+'-'+id;
      const tile=document.querySelector<HTMLElement>(`.gallery-tile[data-gallery-id="${galleryId}"]`);
      if(tile){
        document.querySelectorAll<HTMLElement>('.gallery-tile.gallery-focused').forEach(t=>t.classList.remove('gallery-focused'));
        tile.classList.add('gallery-focused');
        tile.scrollIntoView({behavior:'smooth',block:'center'});
        setTimeout(()=>{
          tile.classList.remove('gallery-focused');
          openLightbox(tile);
        },500);
        return;
      }
      if(attempts<30) setTimeout(tryFocus,80);
    }
    setTimeout(tryFocus,80);
  }

  window.buildGallery=buildGallery;
  window.openGalleryItem=openGalleryItem;
  window.closeGalleryLightbox=closeLightbox;
  window.restoreGalleryItem=async function(source,id){
    await buildGallery();
    const tile=document.querySelector<HTMLElement>(`.gallery-tile[data-gallery-id="${source}-${id}"]`);
    if(tile)openLightbox(tile);
  };

})();

// #endregion
