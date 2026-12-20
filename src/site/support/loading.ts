(function(){
  const navigation = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming)?.type;
  const from = document.referrer ? new URL(document.referrer) : null;
  const returning = navigation === 'reload' || navigation === 'back_forward';
  window.__kirunaFromWorkspace = (from?.origin === location.origin && /^\/workspace\/?$/.test(from.pathname))
    || (returning && window.history.state?.leftForWorkspace === true);
  window.__kirunaSkipIntro = window.__kirunaFromWorkspace || returning;
  // Keep the home page and the default Inside timeline out of the first paint.
  if (window.__kirunaFromWorkspace && location.pathname?.startsWith('/time/outside/')) {
    document.body.classList.add('workspace-outside-pending');
  }
  const overlay = document.getElementById('mobile-intro');
  if (window.__kirunaSkipIntro) {
    overlay?.remove();
    return;
  }

  // Set the source only on an initial visit so the browser cannot preload it on a return.
  document.body.classList.add('kiruna-intro-pending');
  const video = document.querySelector<HTMLVideoElement>('#kiruna-intro-video');
  if (video?.dataset.src) video.src = video.dataset.src;
  const script = document.createElement('script');
  script.type = 'module';
  script.src = './js/generated/intro.js';
  document.body.append(script);
})();
