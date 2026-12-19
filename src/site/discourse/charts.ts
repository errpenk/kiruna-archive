import { requiredElement } from '../core/dom';
import Chart from 'chart.js/auto';
import { h, render } from 'vue';
import KeywordPills from '../components/KeywordPills.vue';
import { keywordPhrase, phraseNote, type KeywordTone } from './keyword-phrasing';
import './chart-plugin';
import './chart-lightbox';

export function renderCharts() {
  window.Chart = Chart;
  const D=window.KirunaDiscourseData;
  /* ══════════════════════════════════════════════
     NEW COLOUR SYSTEM — editorial, low-saturation
     Positive : soft sage teal
     Neutral  : cool stone grey
     Negative : warm clay rose
     Brand    : slate indigo (X)
     Reddit   : muted olive
  ══════════════════════════════════════════════ */
  const cPos   = '#6b9e8f';   /* sage teal         — positive  */
  const cNeu   = '#9eaab4';   /* stone grey         — neutral  */
  const cNeg   = '#c07a6a';   /* clay rose          — negative */
  const cBrand = '#5d7a96';   /* slate indigo       — X brand  */
  const cReddit= '#7a8f6b';   /* muted olive        — Reddit   */
  const gridC  = '#ebebf0';   /* very light rule    */
  const textC  = '#96a0aa';   /* axis / label text  */

  /* Transparent variants for fills */
  const cPosA  = 'rgba(107,158,143,.13)';
  const cNeuA  = 'rgba(158,170,180,.10)';
  const cNegA  = 'rgba(192,122,106,.12)';

// #region chart-defaults
  Chart.defaults.color = textC;
  Chart.defaults.font.family = '"Times New Roman",Times,serif';
  Chart.defaults.font.size = 12;
  Object.assign(Chart.defaults.animation, { duration: 820, easing: 'easeOutQuart' });
  Object.assign(Chart.defaults, {animations: {
    numbers: { type:'number', properties:['x','y','borderWidth','pointRadius','tension'] },
    colors:  { type:'color',  properties:['borderColor','backgroundColor','pointBackgroundColor'] }
  } satisfies import("chart.js").ChartOptions["animations"]});
  /* Doughnut global override — spin + scale + gap */
  Chart.overrides.doughnut ??= {} as typeof Chart.overrides.doughnut;
  Chart.overrides.doughnut.animation = { animateRotate:true, animateScale:true, duration:950, easing:'easeOutExpo' };
  Chart.overrides.pie ??= {} as typeof Chart.overrides.pie;
  Chart.overrides.pie.animation = { animateRotate:true, animateScale:true, duration:950, easing:'easeOutExpo' };

// #endregion

  /* ── Shared chart option builders ── */
  // Use real gaps so active segments never acquire a shaded outline.
  const donutStyle = {borderWidth:0, hoverBorderWidth:0, spacing:2, hoverOffset:4};
  function donutOpts(labelFn: (context:import('chart.js').TooltipItem<'doughnut'>) => string){
    return {
      responsive:true, maintainAspectRatio:false,
      cutout:'72%',
      layout:{ padding:8 },
      plugins:{
        legend:{ display:false },
        tooltip:{ callbacks:{ label: labelFn || (c=>`${c.label}: ${c.raw}`) } }
      }
    };
  }
  /* Vertical bar options factory */
  function vBarOpts(yLabel: string){
    return {
      responsive:true, maintainAspectRatio:false,
      plugins:{ legend:{ display:false } },
      scales:{
        x:{ grid:{ display:false }, ticks:{ maxRotation:0, color:textC } },
        y:{ grid:{ color:gridC }, border:{ display:false },
            ticks:{ color:textC },
            ...(yLabel ? { title:{ display:true, text:yLabel, color:textC, font:{ size:12 } } } : {}) }
      }
    };
  }
  /* Horizontal bar options factory */
  function hBarOpts(){
    return {
      indexAxis:'y' as const, responsive:true, maintainAspectRatio:false,
      plugins:{ legend:{ display:false } },
      scales:{
        x:{ grid:{ color:gridC }, border:{ display:false }, ticks:{ color:textC } },
        y:{ grid:{ display:false }, ticks:{ color:textC, font:{ size:12 } } }
      }
    };
  }
  /* Stacked bar options factory */
  function stackedBarOpts(extra: {xFont?: {size: number}}={}){
    return {
      responsive:true, maintainAspectRatio:false,
      plugins:{ legend:{ display:false } },
      scales:{
        x:{ stacked:true, grid:{ display:false }, ticks:{ maxRotation:0, color:textC, ...((extra.xFont)?{font:extra.xFont}:{}) } },
        y:{ stacked:true, grid:{ color:gridC }, border:{ display:false }, ticks:{ color:textC } }
      }
    };
  }
  /* Line options factory */
  function lineOpts(){
    return {
      responsive:true, maintainAspectRatio:false,
      plugins:{ legend:{ display:false } },
      scales:{
        x:{ grid:{ display:false }, ticks:{ maxRotation:0, color:textC } },
        y:{ grid:{ color:gridC }, border:{ display:false }, ticks:{ color:textC } }
      }
    };
  }

// #region 03-chart-helpers
  /* ── Helpers ── */
  /* Shared IntersectionObserver-based bar-row reveal helper */
  function _obsRevealBars(container: HTMLElement){
    const obs = new IntersectionObserver(entries=>{
      if(entries[0].isIntersecting){
        container.querySelectorAll<HTMLElement>('.dc-rank-row').forEach(r=>{ r.style.opacity='1'; r.style.transform='translateX(0)'; });
        container.querySelectorAll<HTMLElement>('.dc-rank-fill[data-w]').forEach(f=>{ f.style.width=f.dataset.w+'%'; });
      } else {
        container.querySelectorAll<HTMLElement>('.dc-rank-row').forEach(r=>{ r.style.opacity='0'; r.style.transform='translateX(-8px)'; });
        container.querySelectorAll<HTMLElement>('.dc-rank-fill[data-w]').forEach(f=>{ f.style.width='0%'; });
      }
    },{threshold:0.05});
    obs.observe(container);
  }

  /* Chart registry for scroll re-animation */
  const _chartRegistry: {chart: ChartInstance;obs: IntersectionObserver}[] = [];

  function mkChart(id: string, cfg: import("chart.js").ChartConfiguration){
    const el = document.getElementById(id);
    if(!el) return null;

    /* Capture chart type for override-based animation config */
    const chartType = cfg.type || 'bar';

    /* Start chart hidden — animate on scroll entry */
    if(!cfg.options) cfg.options = {};
    cfg.options.animation = false;

    const chart = new Chart(el as HTMLCanvasElement, cfg);

    /* Build animation config based on type */
    function getAnimCfg() {
      if(chartType === 'doughnut' || chartType === 'pie'){
        return {animateRotate:true, animateScale:true, duration:850, easing:'easeOutExpo' as const};
      }
      if(chartType === 'line'){
        return {duration:700, easing:'easeOutCubic' as const};
      }
      return {duration:750, easing:'easeOutQuart' as const};
    }

    /* Keep tablet charts drawn even when Safari delays scroll observers. */
    const staticChart=document.documentElement.classList.contains('tablet-app');

    /* Observe for viewport entry — animate on enter, reset on exit */
    let _visible = false;
    const chartObs = new IntersectionObserver(entries=>{
      entries.forEach(e=>{
        if(staticChart) return;
        if(e.isIntersecting && !_visible){
          _visible = true;
          chart.options.animation = getAnimCfg();
          chart.reset();
          chart.update('active');
        } else if(!e.isIntersecting){
          _visible = false;
          /* Reset silently so re-entry re-animates */
          chart.options.animation = false;
          chart.reset();
          chart.update('none');
        }
      });
    }, {threshold: 0.12, rootMargin: '0px 0px -24px 0px'});

    const wrap = el.closest<HTMLElement>('.dc-chart-canvas') || el.parentElement;
    if(wrap) chartObs.observe(wrap);
    else chartObs.observe(el);

    _chartRegistry.push({chart, obs: chartObs});
    if(!window._discourseChartsResizeBound){
      window._discourseChartsResizeBound = true;
      const resizeCharts = ()=>{
        _chartRegistry.forEach(({chart: chartInstance})=>{
          try{
            chartInstance.resize();
            chartInstance.update('none');
          }catch(e){}
        });
      };
      window._resizeDiscourseCharts = resizeCharts;
      window.addEventListener('resize', ()=>requestAnimationFrame(resizeCharts), {passive:true});
      window.addEventListener('orientationchange', ()=>setTimeout(resizeCharts, 120), {passive:true});
    }
    /* Register for lightbox re-render */
    if(el.id && window._registerChartForLightbox){
      window._registerChartForLightbox(el.id, chart);
    }
    return chart;
  }

  /* ── Radial Spoke — pos/neg keyword SVG with entrance animation ── */
  function normalizeInlineSpokeScale(svg: SVGSVGElement){
    if(!svg) return;
    try{
      let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
      svg.querySelectorAll<SVGGraphicsElement>('line,circle,text,path,rect,ellipse,polyline,polygon').forEach(node=>{
        if(typeof node.getBBox !== 'function') return;
        const box = node.getBBox();
        if(!Number.isFinite(box.x) || !Number.isFinite(box.y) || !Number.isFinite(box.width) || !Number.isFinite(box.height)) return;
        if(box.width===0 && box.height===0) return;
        minX = Math.min(minX, box.x);
        minY = Math.min(minY, box.y);
        maxX = Math.max(maxX, box.x + box.width);
        maxY = Math.max(maxY, box.y + box.height);
      });
      if(!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) return;
      const contentSize = Math.max(maxX - minX, maxY - minY);
      if(!Number.isFinite(contentSize) || contentSize <= 0) return;
      // Fit longer phrases inside the card, including on narrow screens.
      if(svg.hasAttribute('data-phrasing')){
        const side = Math.max(340, contentSize + 12);
        svg.setAttribute('viewBox', [(minX+maxX-side)/2,(minY+maxY-side)/2,side,side].join(' '));
        return;
      }
      const scale = Math.max(0.96, Math.min(1.16, 332 / contentSize));
      svg.style.transformOrigin = '50% 50%';
      svg.style.transform = Math.abs(scale - 1) > 0.02 ? `scale(${scale.toFixed(3)})` : 'none';
    }catch(e){}
  }

  function radialSpoke(containerId: string, items: {w:string;c:number}[], color: string, tone?: KeywordTone){
    const el = document.getElementById(containerId);
    if(!el) return;
    const data = items.slice(0, 12);
    if(!data.length){
      el.textContent = 'No keywords to display.';
      return;
    }
    const max  = Math.max(1,...data.map(item=>item.c));

    /* Fixed dimensions — identical for every spoke chart */
    const W = 420, H = 420, cx = 210, cy = 210;
    const innerR = 36, minR = tone ? 68 : innerR, maxR = tone ? 126 : 158;
    const DOT_R   = 6.5;
    const BADGE_R = 11;

    const sorted = [...data].sort((a,b)=>b.c-a.c);
    const n = sorted.length;

    let spokes = '', labels = '';
    sorted.forEach((item, i)=>{
      const ang = (i/n)*Math.PI*2 - Math.PI/2;
      const t   = item.c / max;
      const r   = minR + t*(maxR - minR);
      const x2  = cx + Math.cos(ang)*r;
      const y2  = cy + Math.sin(ang)*r;
      const lR  = r + DOT_R + 16;
      const lx  = cx + Math.cos(ang)*lR;
      const ly  = cy + Math.sin(ang)*lR;
      const anchor = Math.cos(ang) > 0.15 ? 'start' : Math.cos(ang) < -0.15 ? 'end' : 'middle';
      const sw  = (0.8 + t*2.2).toFixed(1);
      const op  = (0.32 + t*0.68).toFixed(2);
      const bR  = innerR + (r-innerR)*0.52;
      const bx  = cx + Math.cos(ang)*bR;
      const by  = cy + Math.sin(ang)*bR;
      // Stagger delay per spoke (ms → s)
      const delay = (i * 55).toFixed(0);
      const dur = (320 + t * 180).toFixed(0);

      // Spoke line — animates from center outward using stroke-dashoffset
      const lineLen = Math.hypot(x2-cx, y2-cy).toFixed(1);
      spokes += `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"
        stroke="${color}" stroke-width="${sw}" stroke-opacity="${op}" stroke-linecap="round"
        stroke-dasharray="${lineLen}" stroke-dashoffset="${lineLen}"
        class="spoke-line" data-delay="${delay}" data-dur="${dur}"/>`;

      // End dot — fades in with spoke
      spokes += `<circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="${DOT_R}"
        fill="${color}" opacity="0"
        class="spoke-dot" data-delay="${delay}" data-op="${op}"/>`;

      // Count badge — scales in
      spokes += `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${BADGE_R}"
        fill="white" stroke="${color}" stroke-width="1.2" stroke-opacity="${(+op*0.65).toFixed(2)}"
        opacity="0" class="spoke-badge" data-delay="${(+delay+100).toFixed(0)}" data-op="${op}"/>`;
      spokes += `<text x="${bx.toFixed(1)}" y="${(by+4).toFixed(1)}"
        font-size="12" font-family="var(--font-text)" text-anchor="middle"
        fill="${color}" opacity="0"
        class="spoke-badge" data-delay="${(+delay+100).toFixed(0)}" data-op="${Math.min(1,+op+0.2).toFixed(2)}">${item.c}</text>`;

      // Label text — fades in last
      const label = tone ? keywordPhrase(item.w, tone) : item.w;
      labels += `<g><title>${window.KirunaText.escape(item.w)} · ${item.c}</title><text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}"
        font-size="${tone ? 14 : 12}" font-family="var(--font-text)"
        text-anchor="${anchor}" dominant-baseline="middle"
        fill="#5a6270" opacity="0"
        class="spoke-label" data-delay="${(+delay+180).toFixed(0)}" data-op="${tone ? '1' : Math.min(1,+op+0.15).toFixed(2)}">${window.KirunaText.escape(label)}</text></g>`;
    });

    const ring = `<circle cx="${cx}" cy="${cy}" r="${innerR}" fill="none" stroke="${color}" stroke-width="1" stroke-opacity="0.18" stroke-dasharray="3 3"/>`;
    el.innerHTML = `<svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="overflow:visible;display:block">${ring}${spokes}${labels}</svg>`;
    const svg = el.querySelector('svg');
    if(!svg) return;
    if(tone){
      svg.dataset.phrasing = '';
      const desc = el.parentElement?.querySelector('.dc-chart-desc');
      if(desc) desc.textContent = phraseNote;
    }

    requestAnimationFrame(()=>{
      normalizeInlineSpokeScale(svg);
    });

    // Animate on viewport entry using IntersectionObserver
    let _spokeAnimated = false;
    const animateSpoke=()=>{
      if(_spokeAnimated) return;
      _spokeAnimated = true;
      if(tone) normalizeInlineSpokeScale(svg);
      // Spoke lines — draw from center
      svg.querySelectorAll<HTMLElement>('.spoke-line').forEach(line=>{
        const delay = Number(line.dataset.delay);
        const dur   = Number(line.dataset.dur);
        setTimeout(()=>{
          line.style.transition = `stroke-dashoffset ${dur}ms cubic-bezier(.22,1,.36,1)`;
          line.style.strokeDashoffset = '0';
        }, delay);
      });
      // Dots / badges / labels — fade in
      svg.querySelectorAll<HTMLElement>('.spoke-dot, .spoke-badge, .spoke-label').forEach(el2=>{
        const delay = Number(el2.dataset.delay);
        const op = el2.dataset.op??'1';
        setTimeout(()=>{
          el2.style.transition = 'opacity 280ms ease';
          el2.setAttribute('opacity', op);
        }, delay);
      });
    }
    const spokeObs = new IntersectionObserver(entries=>{
      if(entries[0].isIntersecting){
        animateSpoke();
      }
    },{threshold:0.1});
    spokeObs.observe(el);
  }

  /* ── Stacked Pills — top global keywords with cascade animation ── */
  function stackedPills(containerId: string, items: {w:string;c:number}[], color: string){
    const el = document.getElementById(containerId);
    if(!el) return;
    el.style.cssText = 'display:flex;flex-wrap:wrap;gap:5px 4px;align-items:center;padding:4px 0';
    render(h(KeywordPills, {container: el, items, color}), el);
  }

  function kwCloud(wrapId: string, tabsId: string, kwData: Record<string,{w:string;c:number}[]>, defaultKey: string, accentColor: string){
    const wrap = document.getElementById(wrapId);
    const tabsEl = document.getElementById(tabsId);
    if(!wrap || !tabsEl) return;
    const col = accentColor || '#1c1c1e';

    const render=(key: string)=>{
      const tone = key === 'Positive' ? 'pos' : key === 'Negative' ? 'neg' : undefined;
      const label = (word: string)=>window.KirunaText.escape(tone ? keywordPhrase(word, tone) : word);
      wrap.classList.toggle('has-phrasing', !!tone);
      const words = (kwData[key] || []).slice(0, 22);
      if(!words.length){ wrap.innerHTML=''; return; }
      const max = Math.max(1,...words.map(item=>item.c));
      const top = words.slice(0, 6);
      const rest = words.slice(6);

      /* ── Top-6 bubbles — start invisible, pop in on scroll ── */
      let html = tone ? `<div class="dc-chart-desc">${phraseNote}</div>` : '';
      html += '<div class="dc-wf-bubbles">';
      top.forEach((item, bi)=>{
        const t = item.c / max;
        const sz = Math.round(56 + t * 62);   /* smaller range: 56–118px so 6 fit in one row */
        const fs = Math.max(12, Math.round(sz * 0.22));
        const alpha = (0.28 + t * 0.72).toFixed(2);
        const wordW = Math.max(sz + 4, 64);
        html += `<div class="dc-wf-bubble-item" title="${window.KirunaText.escape(item.w)}: ${item.c} mentions"
          style="opacity:0;transform:translateY(12px) scale(.85);transition:opacity .38s cubic-bezier(.4,0,.2,1) ${bi*60}ms,transform .38s cubic-bezier(.4,0,.2,1) ${bi*60}ms"
          data-bubble-delay="${bi*60}" data-bubble-alpha="${alpha}">
          <div class="dc-wf-bubble" style="width:${sz}px;height:${sz}px;background:${col};opacity:${alpha};">
            <span class="dc-wf-bubble-count" style="font-size:${fs}px;">${item.c}</span>
          </div>
          <span class="dc-wf-bubble-word" style="max-width:${wordW}px;font-size:var(--text-small);">${label(item.w)}</span>
        </div>`;
      });
      html += '</div>';

      /* ── Divider + rest bars ── */
      if(rest.length){
        const multiCls = rest.length > 5 ? 'dc-wf-rows-wrap dc-wf-multi' : 'dc-wf-rows-wrap';
        html += '<div class="dc-wf-divider"></div>';
        html += '<div class="dc-wf-rest-label">Remaining keywords</div>';
        html += `<div class="${multiCls}">`;
        rest.forEach((item, ri)=>{
          const pct = Math.round(item.c / max * 100);
          const alpha = (0.3 + (item.c/max) * 0.7).toFixed(2);
          html += `<div class="dc-wf-row" title="${window.KirunaText.escape(item.w)}: ${item.c}"
            style="opacity:0;transform:translateX(-6px);transition:opacity .3s ease ${(top.length*60)+ri*20}ms,transform .3s cubic-bezier(.22,1,.36,1) ${(top.length*60)+ri*20}ms"
            data-row-delay="${(top.length*60)+ri*20}">
            <div class="dc-wf-label">${label(item.w)}</div>
            <div class="dc-wf-track">
              <div class="dc-wf-fill" style="width:0%;background:${col};opacity:${alpha};transition:width .55s cubic-bezier(.22,1,.36,1) ${(top.length*60)+80+ri*20}ms;" data-w="${pct}"></div>
            </div>
            <span class="dc-wf-count">${item.c}</span>
          </div>`;
        });
        html += '</div>';
      }

      wrap.innerHTML = html;

      /* Animate on viewport entry — fire once, then unobserve */
      const _triggerKwAnim=()=>{
        wrap.querySelectorAll<HTMLElement>('.dc-wf-bubble-item[data-bubble-delay]').forEach(el=>{
          el.style.opacity = el.dataset.bubbleAlpha??'';
          el.style.transform = 'translateY(0) scale(1)';
        });
        wrap.querySelectorAll<HTMLElement>('.dc-wf-row[data-row-delay]').forEach(el=>{
          el.style.opacity = '1';
          el.style.transform = 'translateX(0)';
        });
        wrap.querySelectorAll<HTMLElement>('.dc-wf-fill[data-w]').forEach(el2=>{
          el2.style.width = el2.dataset.w + '%';
        });
      }
      const kwObs = new IntersectionObserver(entries=>{
        if(entries[0].isIntersecting){
          _triggerKwAnim();
          kwObs.unobserve(wrap);
        }
      },{threshold:0.05});
      kwObs.observe(wrap);
    }

    /* Build tabs */
    Object.keys(kwData).forEach(key=>{
      const btn = document.createElement('button');
      btn.className = 'dc-kw-tab' + (key === defaultKey ? ' on' : '');
      btn.textContent = key;
      btn.dataset.key = key;
      btn.onclick = ()=>{
        tabsEl.querySelectorAll<HTMLElement>('.dc-kw-tab').forEach(t=> t.classList.remove('on'));
        btn.classList.add('on');
        // Smooth crossfade: fade out → render → fade in
        wrap.style.transition = 'opacity .18s ease';
        wrap.style.opacity = '0';
        setTimeout(()=>{
          render(key);
          wrap.style.opacity = '1';
          setTimeout(()=>{ wrap.style.transition = ''; }, 200);
        }, 180);
      };
      tabsEl.appendChild(btn);
    });
    render(defaultKey);
  }

// #endregion

// #region 04-chart-data
  /* ════════════════
     PANEL 1 — X POSTS
  ════════════════ */
  mkChart('xp-sent-donut',{type:'doughnut',
    data:{labels:D.charts['xp-sent-donut'].labels,datasets:[{
      data:D.charts['xp-sent-donut'].datasets[0].data,
      backgroundColor:[cPos,cNeu,cNeg],
      ...donutStyle
    }]},
    options: donutOpts(c=>` ${c.label}: ${c.raw} (${(Number(c.raw)/D.charts['xp-sent-donut'].datasets[0].data.reduce((sum,n)=>sum+n,0)*100).toFixed(1)}%)`)
  });
  mkChart('xp-eng-bar',{type:'bar',
    data:{labels:D.charts['xp-eng-bar'].labels,datasets:[{
      data:D.charts['xp-eng-bar'].datasets[0].data,
      backgroundColor:[cNeg,cNeu,cPos],
      borderRadius:6, borderSkipped:false, borderWidth:0,
      barPercentage:0.55
    }]},
    options: vBarOpts('Avg Likes')
  });
  mkChart('xp-year-bar',{type:'bar',
    data:{labels:D.charts['xp-year-bar'].labels,
      datasets:[
        {label:'Positive', data:D.charts['xp-year-bar'].datasets[0].data,  backgroundColor:cPos, borderRadius:4, borderWidth:0, borderSkipped:false},
        {label:'Neutral',  data:D.charts['xp-year-bar'].datasets[1].data,  backgroundColor:cNeu, borderRadius:0, borderWidth:0},
        {label:'Negative', data:D.charts['xp-year-bar'].datasets[2].data,   backgroundColor:cNeg, borderRadius:0, borderWidth:0}
      ]},
    options: stackedBarOpts()
  });
  const xpKw=D.keywords['xp-kw-cloud'];
  kwCloud('xp-kw-cloud','xp-kw-tabs',xpKw,'All',cBrand);
  radialSpoke('xp-pos-words',D.keywords['xp-kw-cloud']['Positive'],cPos,'pos');
  radialSpoke('xp-neg-words',D.keywords['xp-kw-cloud']['Negative'],cNeg,'neg');
  stackedPills('xp-top-bars',D.words['xp-top-bars'],cBrand);

  /* ════════════════
     PANEL 2 — X REPLIES
  ════════════════ */
  mkChart('xr-sent-donut',{type:'doughnut',
    data:{labels:D.charts['xr-sent-donut'].labels,datasets:[{
      data:D.charts['xr-sent-donut'].datasets[0].data,
      backgroundColor:[cPos,cNeu,cNeg],
      ...donutStyle
    }]},
    options: donutOpts(c=>` ${c.label}: ${c.raw} (${(Number(c.raw)/D.charts['xr-sent-donut'].datasets[0].data.reduce((sum,n)=>sum+n,0)*100).toFixed(1)}%)`)
  });
  mkChart('xr-likes-bar',{type:'bar',
    data:{labels:D.charts['xr-likes-bar'].labels,datasets:[{
      data:D.charts['xr-likes-bar'].datasets[0].data,
      backgroundColor:[cNeg,cNeu,cPos],
      borderRadius:6, borderSkipped:false, borderWidth:0,
      barPercentage:0.55
    }]},
    options: vBarOpts('Avg Likes')
  });
  mkChart('xr-year-line',{type:'line',
    data:{labels:D.charts['xr-year-line'].labels,
      datasets:[
        {label:'Positive', data:D.charts['xr-year-line'].datasets[0].data,  borderColor:cPos, backgroundColor:cPosA, tension:0.38, fill:true, pointRadius:3, pointBackgroundColor:cPos, borderWidth:2},
        {label:'Neutral',  data:D.charts['xr-year-line'].datasets[1].data,borderColor:cNeu, backgroundColor:cNeuA, tension:0.38, fill:true, pointRadius:3, pointBackgroundColor:cNeu, borderWidth:2},
        {label:'Negative', data:D.charts['xr-year-line'].datasets[2].data,      borderColor:cNeg, backgroundColor:cNegA, tension:0.38, fill:true, pointRadius:3, pointBackgroundColor:cNeg, borderWidth:2}
      ]},
    options: lineOpts()
  });
  const xrTagCounts=D.tables.xrTagCounts;
  mkChart('xr-tag-bar',{type:'bar',
    data:{labels:xrTagCounts.map(d=>d.t),datasets:[{
      data:xrTagCounts.map(d=>d.n),
      backgroundColor: xrTagCounts.map((_,i)=>{
        const t = i/xrTagCounts.length;
        return `rgba(93,122,150,${(0.9-t*0.45).toFixed(2)})`;
      }),
      borderRadius:4, borderWidth:0
    }]},
    options: hBarOpts()
  });
  const xrTagSent=D.tables.xrTagSent;
  const xrTbody=document.querySelector<HTMLElement>('#xr-tag-sent-table tbody');
  if(xrTbody) xrTagSent.forEach(d=>{
    const pr=((d.total?d.pos/d.total:0)*100).toFixed(0);
    const pw=Math.round((d.total?d.pos/d.total:0)*54),nw=Math.round((d.total?d.neg/d.total:0)*54),nuw=Math.round((d.total?d.neu/d.total:0)*54);
    const col=(d.total?d.pos/d.total:0)>0.3?cPos:(d.total?d.pos/d.total:0)>0.1?cNeu:'#909098';
    xrTbody.innerHTML+=`<tr><td style="font-weight:500">${window.KirunaText.escape(d.t)}</td><td>${d.total}</td><td style="color:${cPos}">${d.pos}</td><td style="color:${cNeg}">${d.neg}</td><td style="color:${col};font-weight:600">${pr}%</td><td><div style="display:flex;gap:1px;height:7px;width:54px"><div style="width:${pw}px;height:100%;background:${cPos}"></div><div style="width:${nuw}px;height:100%;background:${cNeu}"></div><div style="width:${nw}px;height:100%;background:${cNeg}"></div></div></td></tr>`;
  });
  const xrViewTag=D.tables.xrViewTag;
  const xrVtEl=document.getElementById('xr-view-tag');
  if(xrVtEl&&xrViewTag.length){
    const maxV = xrViewTag[0].v;
    /* Lollipop chart — connector line + dot end + value label */
    xrVtEl.style.cssText='display:flex;flex-direction:column;gap:0;padding:2px 0';
    xrVtEl.innerHTML = xrViewTag.map((item,i)=>{
      const pct = (item.v / maxV * 100).toFixed(1);
      const alpha = (0.32 + (item.v/maxV)*0.68).toFixed(2);
      const delay = i * 38;
      return `
      <div style="display:flex;align-items:center;gap:10px;padding:5px 0;cursor:default;opacity:0;transform:translateX(-10px);
        transition:opacity .32s ease ${delay}ms,transform .32s cubic-bezier(.22,1,.36,1) ${delay}ms"
        class="xr-vt-row">
        <span style="width:16px;font-size:var(--text-small);color:#b8c0c8;text-align:right;font-family:var(--font-text);flex-shrink:0">${i+1}</span>
        <span style="width:138px;font-size:var(--text-small);color:#3a4250;font-weight:500;flex-shrink:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${window.KirunaText.escape(item.t)}">${window.KirunaText.escape(item.t.replace(/_/g,' '))}</span>
        <div style="flex:1;position:relative;height:2px;background:#f0f1f3;border-radius:1px">
          <div style="position:absolute;left:0;top:0;height:2px;border-radius:1px;
            background:rgba(93,122,150,${alpha});width:0;
            transition:width .7s cubic-bezier(.22,1,.36,1) ${delay+80}ms"
            data-w="${pct}" class="xr-vt-fill"></div>
          <div style="position:absolute;top:50%;transform:translateY(-50%);
            width:7px;height:7px;border-radius:50%;
            background:rgba(93,122,150,${alpha});border:1.5px solid #fff;
            box-shadow:0 1px 4px rgba(0,0,0,.12);
            left:0;transition:left .7s cubic-bezier(.22,1,.36,1) ${delay+80}ms"
            class="xr-vt-dot" data-w="${pct}"></div>
        </div>
        <span style="min-width:60px;font-size:var(--text-small);color:#696970;text-align:right;font-family:var(--font-text);flex-shrink:0">${item.v}</span>
      </div>`;
    }).join('');

    /* Animate on viewport entry — reset on exit so re-entry re-animates */
    const vtObs = new IntersectionObserver(entries=>{
      if(entries[0].isIntersecting){
        xrVtEl.querySelectorAll<HTMLElement>('.xr-vt-row').forEach(r=>{
          r.style.opacity='1'; r.style.transform='translateX(0)';
        });
        xrVtEl.querySelectorAll<HTMLElement>('.xr-vt-fill').forEach(f=>{
          f.style.width = f.dataset.w + '%';
        });
        xrVtEl.querySelectorAll<HTMLElement>('.xr-vt-dot').forEach(d=>{
          d.style.left = 'calc('+d.dataset.w+'% - 3.5px)';
        });
      } else {
        xrVtEl.querySelectorAll<HTMLElement>('.xr-vt-row').forEach(r=>{
          r.style.opacity='0'; r.style.transform='translateX(-8px)';
        });
        xrVtEl.querySelectorAll<HTMLElement>('.xr-vt-fill').forEach(f=>{ f.style.width='0%'; });
        xrVtEl.querySelectorAll<HTMLElement>('.xr-vt-dot').forEach(d=>{ d.style.left='0%'; });
      }
    },{threshold:0.05});
    vtObs.observe(xrVtEl);
  }
  const xrKw=D.keywords['xr-kw-cloud'];
  kwCloud('xr-kw-cloud','xr-kw-tabs',xrKw,Object.keys(xrKw)[0],cBrand);
  radialSpoke('xr-pos-words',D.words['xr-pos-words'],cPos,'pos');
  radialSpoke('xr-neg-words',D.words['xr-neg-words'],cNeg,'neg');
  stackedPills('xr-top-bars',D.words['xr-top-bars'],cBrand);

  /* ════════════════
     PANEL 3 — REDDIT POSTS
  ════════════════ */
  mkChart('rp-sent-donut',{type:'doughnut',
    data:{labels:D.charts['rp-sent-donut'].labels,datasets:[{
      data:D.charts['rp-sent-donut'].datasets[0].data,
      backgroundColor:[cPos,cNeu,cNeg],
      ...donutStyle
    }]},
    options: donutOpts(c=>` ${c.label}: ${c.raw} (${(Number(c.raw)/D.charts['rp-sent-donut'].datasets[0].data.reduce((sum,n)=>sum+n,0)*100).toFixed(1)}%)`)
  });
  mkChart('rp-replies-bar',{type:'bar',
    data:{labels:D.charts['rp-replies-bar'].labels,datasets:[{
      data:D.charts['rp-replies-bar'].datasets[0].data,
      backgroundColor:[cNeg,cNeu,cPos],
      borderRadius:6, borderSkipped:false, borderWidth:0,
      barPercentage:0.55
    }]},
    options: vBarOpts('Avg Replies')
  });
  mkChart('rp-cat-sent-bar',{type:'bar',
    data:{labels:D.charts['rp-cat-sent-bar'].labels,
      datasets:[
        {label:'Positive', data:D.charts['rp-cat-sent-bar'].datasets[0].data,  backgroundColor:cPos, borderRadius:0, borderWidth:0},
        {label:'Neutral',  data:D.charts['rp-cat-sent-bar'].datasets[1].data, backgroundColor:cNeu, borderRadius:0, borderWidth:0},
        {label:'Negative', data:D.charts['rp-cat-sent-bar'].datasets[2].data,  backgroundColor:cNeg, borderRadius:0, borderWidth:0}
      ]},
    options: stackedBarOpts({xFont:{size:10}})
  });
  const categoryOptions = {responsive:true,maintainAspectRatio:false,cutout:'60%',
      plugins:{
        legend:{display:true,position:'bottom',labels:{boxWidth:8,boxHeight:8,borderRadius:2,font:{size:12},color:textC,padding:14,usePointStyle:true,pointStyle:'rectRounded'}},
        tooltip:{callbacks:{label:c=>` ${c.raw} posts`}}
      }} satisfies import("chart.js").ChartOptions<"doughnut">;
  mkChart('rp-cat-donut',{type:'doughnut',
    data:{labels:D.charts['rp-cat-donut'].labels,datasets:[{
      data:D.charts['rp-cat-donut'].datasets[0].data,
      backgroundColor:[cBrand,'#8fa5b8','#b8a48a'],
      ...donutStyle
    }]},
    options: categoryOptions
  });
  const rpSubData=D.tables.rpSubData;
  const rpSubEl=document.getElementById('rp-sub-bars');
  if(rpSubEl&&rpSubData.length){
    const maxS=rpSubData[0].c;
    rpSubEl.className='dc-rank-grid';
    rpSubEl.innerHTML=rpSubData.map((item,i)=>`
      <div class="dc-rank-row" style="opacity:0;transform:translateX(-8px);transition:opacity .32s ease ${i*28}ms,transform .32s cubic-bezier(.22,1,.36,1) ${i*28}ms">
        <span class="dc-rank-n">${i+1}</span>
        <span class="dc-rank-word" title="${window.KirunaText.escape(item.s)}" style="width:120px">${window.KirunaText.escape(item.s)}</span>
        <div class="dc-rank-track"><div class="dc-rank-fill" style="width:0%;background:${cReddit};opacity:${(0.35+item.c/maxS*0.65).toFixed(2)};transition:width .65s cubic-bezier(.22,1,.36,1) ${80+i*28}ms;" data-w="${Math.round(item.c/maxS*100)}"></div></div>
        <span class="dc-rank-val">${item.c}</span>
      </div>`).join('');
    _obsRevealBars(rpSubEl);
  }
  const rpKw=D.keywords['rp-kw-cloud'];
  kwCloud('rp-kw-cloud','rp-kw-tabs',rpKw,'All',cReddit);
  radialSpoke('rp-pos-words',D.words['rp-pos-words'],cPos,'pos');
  radialSpoke('rp-neg-words',D.words['rp-neg-words'],cNeg,'neg');
  stackedPills('rp-top-bars',D.words['rp-top-bars'],cReddit);

  /* ════════════════
     PANEL 4 — REDDIT REPLIES
  ════════════════ */
  mkChart('rr-sent-donut',{type:'doughnut',
    data:{labels:D.charts['rr-sent-donut'].labels,datasets:[{
      data:D.charts['rr-sent-donut'].datasets[0].data,
      backgroundColor:[cPos,cNeu,cNeg],
      ...donutStyle
    }]},
    options: donutOpts(c=>` ${c.label}: ${c.raw} (${(Number(c.raw)/D.charts['rr-sent-donut'].datasets[0].data.reduce((sum,n)=>sum+n,0)*100).toFixed(1)}%)`)
  });
  mkChart('rr-likes-bar',{type:'bar',
    data:{labels:D.charts['rr-likes-bar'].labels,datasets:[{
      data:D.charts['rr-likes-bar'].datasets[0].data,
      backgroundColor:[cNeg,cNeu,cPos],
      borderRadius:6, borderSkipped:false, borderWidth:0,
      barPercentage:0.55
    }]},
    options: vBarOpts('Avg Likes')
  });
  const rrTopicData=D.tables.rrTopicData;
  const rrCompLabels=Object.keys(rrTopicData);
  const rrCompVals=rrCompLabels.map(k=>rrTopicData[k].compound);
  mkChart('rr-compound-bar',{type:'bar',
    data:{labels:rrCompLabels,datasets:[{
      data:rrCompVals,
      backgroundColor:rrCompVals.map(v=>v<-0.1?cNeg:v>0.15?cPos:cNeu),
      borderRadius:4, borderWidth:0
    }]},
    options:{
      ...hBarOpts(),
      scales:{
        x:{ grid:{color:gridC}, border:{display:false}, suggestedMin:-0.4, suggestedMax:0.6, ticks:{color:textC} },
        y:{ grid:{display:false}, ticks:{font:{size:12},color:textC} }
      }
    }
  });
  mkChart('rr-topic-bar',{type:'bar',
    data:{labels:Object.keys(rrTopicData),datasets:[{
      data:D.charts['rr-topic-bar'].datasets[0].data,
      backgroundColor: Object.values(rrTopicData).map((_,i,arr)=>{
        const t = i/arr.length;
        return `rgba(93,122,150,${(0.88-t*0.42).toFixed(2)})`;
      }),
      borderRadius:4, borderWidth:0
    }]},
    options: hBarOpts()
  });
  const rrTbody=document.querySelector<HTMLElement>('#rr-sent-table tbody');
  if(rrTbody) Object.entries(rrTopicData).forEach(([topic,d])=>{
    const pr=((d.total?d.pos/d.total:0)*100).toFixed(0);
    const pw=Math.round((d.total?d.pos/d.total:0)*54),nw=Math.round((d.total?d.neg/d.total:0)*54),nuw=Math.round((d.total?d.neu/d.total:0)*54);
    let tone;
    if(d.compound<-0.1)tone=`<span style="color:${cNeg};font-weight:600">−${((d.total?d.neg/d.total:0)*100).toFixed(0)}% Neg</span>`;
    else if(d.compound>0.1)tone=`<span style="color:${cPos};font-weight:600">+${pr}% Pos</span>`;
    else tone=`<span style="color:#b0b8c0;font-weight:600">Neutral</span>`;
    rrTbody.innerHTML+=`<tr><td style="font-weight:500">${window.KirunaText.escape(topic)}</td><td>${d.total}</td><td style="color:${cPos}">${d.pos}</td><td style="color:${cNeg}">${d.neg}</td><td>${tone}</td><td><div style="display:flex;gap:1px;height:6px;width:54px;border-radius:3px;overflow:hidden"><div style="width:${pw}px;height:100%;background:${cPos}"></div><div style="width:${nuw}px;height:100%;background:${cNeu}"></div><div style="width:${nw}px;height:100%;background:${cNeg}"></div></div></td></tr>`;
  });
  const rrKw=D.keywords['rr-kw-cloud'];
  kwCloud('rr-kw-cloud','rr-kw-tabs',rrKw,Object.keys(rrKw)[0],cReddit);
  radialSpoke('rr-pos-words',rrKw['Positive'],cPos,'pos');
  radialSpoke('rr-neg-words',rrKw['Negative'],cNeg,'neg');
  radialSpoke('rr-neu-words',rrKw['Neutral'],cNeu);
  stackedPills('rr-top-bars',D.words['rr-top-bars'],cReddit);

// #endregion
  window._lbBindZoom(requiredElement('page-discourse'));
}
