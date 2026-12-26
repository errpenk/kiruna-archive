(function(){
  const navigation = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming)?.type;
  const from = document.referrer ? new URL(document.referrer) : null;
  const returning = navigation === 'reload' || navigation === 'back_forward';
  window.__kirunaFromWorkspace = from?.origin === location.origin && /^\/work(?:space|place)\/?$/.test(from.pathname);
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

  if (!overlay) return;
  const classes = document.body.classList;
  classes.add('kiruna-intro-pending');

  // Never leave the archive covered if the module fails to load or run.
  function uncover() {
    classes.remove('kiruna-intro-pending', 'kiruna-intro-revealing');
    overlay?.remove();
  }
  const timeout = setTimeout(uncover, 4500);
  overlay.addEventListener('intro-ended', () => {
    clearTimeout(timeout);
    uncover();
  }, {once:true});

  const script = document.createElement('script');
  script.type = 'module';
  script.src = './js/generated/intro.js';
  script.onerror = () => {
    clearTimeout(timeout);
    uncover();
  };
  document.body.append(script);
})();
