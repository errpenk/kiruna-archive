(function(){
  window.__kirunaIsReload=(performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming)?.type==='reload';
  if(!window.__kirunaIsReload) document.body.classList.add('kiruna-intro-pending');
})();
