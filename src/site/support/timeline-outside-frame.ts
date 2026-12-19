
(function() {
  var wrap = document.getElementById('outside-frame-wrap');
  var frame = (document.getElementById('outside-frame') as HTMLIFrameElement);
  var shell = document.getElementById('shell');
  frame.addEventListener('load', function(){ window.alignHeaderCenterToParentTabs?.(); });

  document.addEventListener('mapViewChange', function(e) {
    var isOutside = e.detail && e.detail.view === 'outside';
    shell.classList.toggle('outside-active', isOutside);
    if (isOutside) {
      if (!frame.hasAttribute('src')) frame.src = frame.dataset.src;
      wrap.classList.remove('hiding');
      wrap.classList.add('visible');
    } else {
      if (wrap.classList.contains('visible')) {
        wrap.classList.add('hiding');
        wrap.classList.remove('visible');
        wrap.addEventListener('animationend', function handler() {
          wrap.removeEventListener('animationend', handler);
          wrap.classList.remove('hiding');
        });
      }
    }
  });
})();
