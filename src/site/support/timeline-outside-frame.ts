
(function() {
  const wrap = document.getElementById('outside-frame-wrap');
  var frame = (document.getElementById('outside-frame') as HTMLIFrameElement);
  const shell = document.getElementById('shell');
  if (!wrap || !shell || !frame) return;
  frame.addEventListener('load', function(){ window.alignHeaderCenterToParentTabs?.(); });

  document.addEventListener('mapViewChange', function(e) {
    var isOutside = e.detail && e.detail.view === 'outside';
    shell.classList.toggle('outside-active', isOutside);
    if (isOutside) {
      if (!frame.hasAttribute('src') && frame.dataset.src) frame.src = frame.dataset.src;
      wrap.classList.remove('hiding');
      wrap.classList.add('visible');
    } else {
      if (wrap.classList.contains('visible')) {
        wrap.classList.add('hiding');
        wrap.classList.remove('visible','workspace-arrival');
        wrap.addEventListener('animationend', function handler() {
          wrap.removeEventListener('animationend', handler);
          wrap.classList.remove('hiding');
        });
      }
    }
  });
})();
