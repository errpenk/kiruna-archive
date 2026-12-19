  /* ════════════════
     PANEL 1 — X POSTS
  ════════════════ */
  mkChart('xp-sent-donut',{type:'doughnut',
    data:{labels:D.charts['xp-sent-donut'].labels,datasets:[{
      data:D.charts['xp-sent-donut'].datasets[0].data,
      backgroundColor:[cPos,cNeu,cNeg],
      borderWidth:3, borderColor:'#ffffff',
      hoverBorderWidth:3, hoverOffset:4
    }]},
    options: donutOpts(c=>` ${c.label}: ${c.raw} (${(c.raw/D.charts['xp-sent-donut'].datasets[0].data.reduce((sum,n)=>sum+n,0)*100).toFixed(1)}%)`)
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
  radialSpoke('xp-pos-words',D.keywords['xp-kw-cloud']['Positive'],cPos);
  radialSpoke('xp-neg-words',D.keywords['xp-kw-cloud']['Negative'],cNeg);
  stackedPills('xp-top-bars',D.words['xp-top-bars'],cBrand);

  /* ════════════════
     PANEL 2 — X REPLIES
  ════════════════ */
  mkChart('xr-sent-donut',{type:'doughnut',
    data:{labels:D.charts['xr-sent-donut'].labels,datasets:[{
      data:D.charts['xr-sent-donut'].datasets[0].data,
      backgroundColor:[cPos,cNeu,cNeg],
      borderWidth:3, borderColor:'#ffffff',
      hoverBorderWidth:3, hoverOffset:4
    }]},
    options: donutOpts(c=>` ${c.label}: ${c.raw} (${(c.raw/D.charts['xr-sent-donut'].datasets[0].data.reduce((sum,n)=>sum+n,0)*100).toFixed(1)}%)`)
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
  const xrTbody=document.querySelector('#xr-tag-sent-table tbody');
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
        <span style="width:138px;font-size:var(--text-small);color:#3a4250;font-weight:500;flex-shrink:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${window.KirunaText.escape(item.t)}">${item.t.replace(/_/g,' ')}</span>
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
        <span style="width:36px;font-size:var(--text-small);color:#96a0aa;text-align:right;font-family:var(--font-text);flex-shrink:0">${item.v}</span>
      </div>`;
    }).join('');

    /* Animate on viewport entry — reset on exit so re-entry re-animates */
    const vtObs = new IntersectionObserver(entries=>{
      if(entries[0].isIntersecting){
        xrVtEl.querySelectorAll('.xr-vt-row').forEach(r=>{
          r.style.opacity='1'; r.style.transform='translateX(0)';
        });
        xrVtEl.querySelectorAll('.xr-vt-fill').forEach(f=>{
          f.style.width = f.dataset.w + '%';
        });
        xrVtEl.querySelectorAll('.xr-vt-dot').forEach(d=>{
          d.style.left = 'calc('+d.dataset.w+'% - 3.5px)';
        });
      } else {
        xrVtEl.querySelectorAll('.xr-vt-row').forEach(r=>{
          r.style.opacity='0'; r.style.transform='translateX(-8px)';
        });
        xrVtEl.querySelectorAll('.xr-vt-fill').forEach(f=>{ f.style.width='0%'; });
        xrVtEl.querySelectorAll('.xr-vt-dot').forEach(d=>{ d.style.left='0%'; });
      }
    },{threshold:0.05});
    vtObs.observe(xrVtEl);
  }
  const xrKw=D.keywords['xr-kw-cloud'];
  kwCloud('xr-kw-cloud','xr-kw-tabs',xrKw,'All (English)',cBrand);
  radialSpoke('xr-pos-words',D.words['xr-pos-words'],cPos);
  radialSpoke('xr-neg-words',D.words['xr-neg-words'],cNeg);
  stackedPills('xr-top-bars',D.words['xr-top-bars'],cBrand);

  /* ════════════════
     PANEL 3 — REDDIT POSTS
  ════════════════ */
  mkChart('rp-sent-donut',{type:'doughnut',
    data:{labels:D.charts['rp-sent-donut'].labels,datasets:[{
      data:D.charts['rp-sent-donut'].datasets[0].data,
      backgroundColor:[cPos,cNeu,cNeg],
      borderWidth:3, borderColor:'#ffffff',
      hoverBorderWidth:3, hoverOffset:4
    }]},
    options: donutOpts(c=>` ${c.label}: ${c.raw} (${(c.raw/D.charts['rp-sent-donut'].datasets[0].data.reduce((sum,n)=>sum+n,0)*100).toFixed(1)}%)`)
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
  mkChart('rp-cat-donut',{type:'doughnut',
    data:{labels:D.charts['rp-cat-donut'].labels,datasets:[{
      data:D.charts['rp-cat-donut'].datasets[0].data,
      backgroundColor:[cBrand,'#8fa5b8','#b8a48a'],
      borderWidth:3, borderColor:'#ffffff',
      hoverBorderWidth:3, hoverOffset:4
    }]},
    options:{responsive:true,maintainAspectRatio:false,cutout:'60%',
      plugins:{
        legend:{display:true,position:'bottom',labels:{boxWidth:8,boxHeight:8,borderRadius:2,font:{size:12},color:textC,padding:14,usePointStyle:true,pointStyle:'rectRounded'}},
        tooltip:{callbacks:{label:c=>` ${c.raw} posts`}}
      }}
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
  radialSpoke('rp-pos-words',D.words['rp-pos-words'],cPos);
  radialSpoke('rp-neg-words',D.words['rp-neg-words'],cNeg);
  stackedPills('rp-top-bars',D.words['rp-top-bars'],cReddit);

  /* ════════════════
     PANEL 4 — REDDIT REPLIES
  ════════════════ */
  mkChart('rr-sent-donut',{type:'doughnut',
    data:{labels:D.charts['rr-sent-donut'].labels,datasets:[{
      data:D.charts['rr-sent-donut'].datasets[0].data,
      backgroundColor:[cPos,cNeu,cNeg],
      borderWidth:3, borderColor:'#ffffff',
      hoverBorderWidth:3, hoverOffset:4
    }]},
    options: donutOpts(c=>` ${c.label}: ${c.raw} (${(c.raw/D.charts['rr-sent-donut'].datasets[0].data.reduce((sum,n)=>sum+n,0)*100).toFixed(1)}%)`)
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
        x:{ grid:{color:gridC, drawBorder:false}, border:{display:false}, min:-0.4, max:0.6, ticks:{color:textC} },
        y:{ grid:{display:false}, ticks:{font:{size:12},color:textC} }
      }
    }
  });
  mkChart('rr-topic-bar',{type:'bar',
    data:{labels:Object.keys(rrTopicData),datasets:[{
      data:Object.values(rrTopicData).map(d=>d.total),
      backgroundColor: Object.values(rrTopicData).map((_,i,arr)=>{
        const t = i/arr.length;
        return `rgba(93,122,150,${(0.88-t*0.42).toFixed(2)})`;
      }),
      borderRadius:4, borderWidth:0
    }]},
    options: hBarOpts()
  });
  const rrTbody=document.querySelector('#rr-sent-table tbody');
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
  kwCloud('rr-kw-cloud','rr-kw-tabs',rrKw,'All Topics',cReddit);
  radialSpoke('rr-pos-words',rrKw['Positive'],cPos);
  radialSpoke('rr-neg-words',rrKw['Negative'],cNeg);
  radialSpoke('rr-neu-words',rrKw['Neutral'],cNeu);
  stackedPills('rr-top-bars',D.words['rr-top-bars'],cReddit);

  /* Boot scroll-reveal for the first panel */
  setTimeout(initPageObserver,120);
  setTimeout(scheduleDataAside,120);
}

// The classic archive script calls this entry point when the view opens.
globalThis.initDiscourse = initDiscourse;
