(function(){
  const navigation = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming)?.type;
  window.__kirunaIsReload = navigation === 'reload';
  const from = document.referrer ? new URL(document.referrer) : null;
  const fromWorkspace = from?.origin === location.origin && /^\/workspace\/?$/.test(from.pathname);
  const overlay = document.getElementById('mobile-intro');
  if (fromWorkspace || window.__kirunaIsReload || navigation === 'back_forward') {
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
