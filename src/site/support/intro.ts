import { animate, svg, utils } from '../../../public/vendor/anime.esm.min.js';

(function(){
  var body=document.body;
  const logo=document.getElementById('kiruna-intro-logo');
  const markPath=document.getElementById('kiruna-mark-path');
  const title=document.getElementById('kiruna-title');
  if(!body || !logo || !markPath || !title) return;
  if(!body.classList.contains('kiruna-intro-pending') && !body.classList.contains('kiruna-intro-active')) return;
  var INTRO_TOTAL_MS=1830;
  var motionQuery=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  var reduceMotion=!!motionQuery?.matches;

  window.__kirunaPrepareIntroLogo=function(){
    try{utils.remove([logo, markPath, title]);}catch(e){}
    title.replaceChildren(document.createTextNode('Kiruna Archive'));
    logo.style.opacity='0';
    logo.style.transform='translateY(10px) scale(.985)';
    markPath.style.fillOpacity='0';
    markPath.style.strokeOpacity='1';
    markPath.style.strokeWidth='8';
    title.style.opacity='0';
    title.style.clipPath='inset(0 100% 0 0)';
  };

  window.__kirunaIntroUpdateProgress=function(){
    var fill=document.getElementById('mobile-intro-progress-fill');
    if(!fill) return;
    var elapsed=Date.now()-(window.__kirunaIntroEarlyStartedAt||Date.now());
    var ratio=Math.max(0, Math.min(1, elapsed/INTRO_TOTAL_MS));
    fill.style.transform='scaleX('+ratio.toFixed(4)+')';
  };

  window.__kirunaIntroProgressFrame=function(){
    window.__kirunaIntroUpdateProgress?.();
    if(!window.__kirunaIntroEarlyDone){
      window.__kirunaIntroProgressRaf=requestAnimationFrame(window.__kirunaIntroProgressFrame);
    }
  };

  window.__kirunaIntroStartProgressLoop=function(){
    cancelAnimationFrame(window.__kirunaIntroProgressRaf);
    window.__kirunaIntroProgressRaf=requestAnimationFrame(window.__kirunaIntroProgressFrame);
  };

  var markDone=function(type: string){
    window.__kirunaIntroUpdateProgress?.();
    window.__kirunaIntroEarlyDone=true;
    window.__kirunaIntroEarlyDoneType=type;
    try{
      window.dispatchEvent(new CustomEvent('kiruna-intro-early-done',{detail:{type:type}}));
    }catch(e){}
  };

  window.__kirunaIntroTryPlay=function(){
    if(window.__kirunaIntroEarlyDone) return;
    window.__kirunaPrepareIntroLogo?.();
    document.body.classList.add('kiruna-intro-logo-ready');
    window.__kirunaIntroStartProgressLoop?.();

    if(reduceMotion){
      logo.style.opacity='1';
      logo.style.transform='translateY(0) scale(1)';
      markPath.style.fillOpacity='1';
      markPath.style.strokeOpacity='0';
      title.style.opacity='1';
      title.style.clipPath='inset(0 0% 0 0)';
      setTimeout(function(){markDone('reduced-motion');}, 520);
      return;
    }

    var drawable;
    try{
      drawable=svg.createDrawable(markPath)[0];
    }catch(e){
      drawable=null;
    }

    animate(logo, {
      opacity:[0,1],
      translateY:[10,0],
      scale:[.985,1],
      duration:520,
      ease:'outCubic'
    });
    if(drawable){
      animate(drawable, {
        draw:['0 0','0 1'],
        duration:1200,
        ease:'inOutQuad'
      });
    }
    animate(markPath, {
      fillOpacity:[0,1],
      duration:700,
      delay:820,
      ease:'inOutQuad'
    });
    animate(markPath, {
      strokeOpacity:[1,0],
      strokeWidth:[8,2],
      duration:780,
      delay:1050,
      ease:'outQuad'
    });
    animate(title, {
      opacity:[0,1],
      clipPath:['inset(0 100% 0 0)','inset(0 0% 0 0)'],
      duration:760,
      delay:1070,
      ease:'outQuad'
    });
    clearTimeout(window.__kirunaIntroDoneTimer);
    window.__kirunaIntroDoneTimer=setTimeout(function(){markDone('ended');}, INTRO_TOTAL_MS);
  };

  window.__kirunaPrepareIntroLogo();
  window.__kirunaIntroEarlyStarted=true;
  window.__kirunaIntroEarlyStartedAt=Date.now();
  body.classList.remove('kiruna-intro-pending');
  body.classList.add('kiruna-intro-active');
  window.__kirunaIntroTryPlay();
})();
