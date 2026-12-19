(function(){
  const INTRO_MIN_MS=320;
  const INTRO_EXIT_MS=300;

  function isAdaptiveEntryDevice(){
    return true;
  }

  function hasSeenIntro(){
    return window.__kirunaIsReload;
  }

  function markIntroSeen(){
  }

  function clearIntroClasses(){
    document.body.classList.remove('kiruna-intro-pending','kiruna-intro-active','kiruna-intro-exiting','kiruna-intro-revealing','kiruna-intro-logo-ready');
  }

  function finishIntro(){
    const body=document.body;
    if(body.dataset.introFinishing==='1') return;
    body.dataset.introFinishing='1';
    window.__kirunaIntroUpdateProgress?.();
    const fill=document.getElementById('mobile-intro-progress-fill');
    if(fill) fill.style.transform='scaleX(1)';
    markIntroSeen();
    body.classList.remove('kiruna-intro-active','kiruna-intro-pending');
    body.classList.add('kiruna-intro-exiting');
    setTimeout(()=>{
      body.classList.add('kiruna-intro-revealing');
    }, 120);
    setTimeout(()=>{
      body.classList.remove('kiruna-intro-exiting');
    }, INTRO_EXIT_MS);
    setTimeout(()=>{
      body.classList.remove('kiruna-intro-revealing');
      body.classList.remove('kiruna-intro-logo-ready');
      delete body.dataset.introFinishing;
      cancelAnimationFrame(window.__kirunaIntroProgressRaf);
    }, INTRO_EXIT_MS + 260);
  }

  function startIntro(){
    const overlay=document.getElementById('mobile-intro');
    const logo=document.getElementById('kiruna-intro-logo');
    const video=(document.getElementById('kiruna-intro-video') as HTMLVideoElement);
    if(!overlay || !logo || !isAdaptiveEntryDevice() || hasSeenIntro()){
      clearIntroClasses();
      return;
    }

    const body=document.body;
    const earlyStarted=window.__kirunaIntroEarlyStarted===true;
    body.classList.remove('kiruna-intro-pending');
    body.classList.add('kiruna-intro-active');
    if(!earlyStarted){
      window.__kirunaPrepareIntroLogo?.();
    }

    const startedAt=earlyStarted && window.__kirunaIntroEarlyStartedAt ? window.__kirunaIntroEarlyStartedAt : Date.now();
    const finishAfterMinimum=()=>{
      const elapsed=Date.now()-startedAt;
      setTimeout(finishIntro, Math.max(0, INTRO_MIN_MS-elapsed));
    };

    let fallbackTimer=setTimeout(finishAfterMinimum, 4500);
    const handleIntroDone=()=>{
      if(video && !video.error && !body.classList.contains('kiruna-intro-video-failed')) return;
      clearTimeout(fallbackTimer);
      finishAfterMinimum();
    };
    if(window.__kirunaIntroEarlyDone){
      handleIntroDone();
    }else{
      window.addEventListener('kiruna-intro-early-done',handleIntroDone,{once:true});
    }

    if(video){
      const finishVideo=()=>{
        clearTimeout(fallbackTimer);
        finishAfterMinimum();
      };
      const failVideo=()=>{
        body.classList.add('kiruna-intro-video-failed');
        if(window.__kirunaIntroEarlyDone) handleIntroDone();
      };
      video.addEventListener('ended',finishVideo,{once:true});
      video.addEventListener('error',failVideo,{once:true});
      if(video.ended) finishVideo();
      else if(video.error) failVideo();
      else video.play().catch(failVideo);
    }

    if(!earlyStarted){
      window.__kirunaIntroTryPlay?.();
    }
  }

  function scheduleIntroAttempt(attempt: number){
    setTimeout(()=>{
      if(hasSeenIntro()){
        clearIntroClasses();
        return;
      }
      if(isAdaptiveEntryDevice() || attempt>=6){
        startIntro();
        return;
      }
      scheduleIntroAttempt(attempt+1);
    }, attempt===0 ? 80 : 180);
  }

  if(document.readyState==='loading'){
    document.addEventListener('DOMContentLoaded',()=>scheduleIntroAttempt(0),{once:true});
  }else{
    scheduleIntroAttempt(0);
  }
})();
