import { createKirunaMotion, duration } from '../core/kiruna-motion';

function openArchive(logo: SVGSVGElement) {
  function finish() {
    logo.dispatchEvent(new Event('intro-ended', {bubbles:true}));
  }

  function dock() {
    scene.dispose();
    if (!logo.isConnected) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setTimeout(finish, 320);
      return;
    }

    // Measure the mark after the last SVG frame so the horizontal wordmark
    // lands at the navigation's actual scale on every screen.
    const target = document.querySelector('.logo-mark')?.getBoundingClientRect();
    const mark = scene.mark.getBoundingClientRect();
    const box = logo.getBoundingClientRect();
    if (!target?.height || !mark.height || !logo.animate) return finish();

    const scale = target.height / mark.height;
    const x = target.left - box.left - scale * (mark.left - box.left);
    const y = target.top - box.top - scale * (mark.top - box.top);
    const timing = {duration:660, easing:'cubic-bezier(.58,0,.2,1)', fill:'forwards'} as const;
    document.body.classList.add('kiruna-intro-revealing');
    const flight = logo.animate([
      {transform:'none'},
      {transform:`translate(${x}px,${y}px) scale(${scale})`}
    ], timing);
    const onResize = () => flight.finish();
    window.addEventListener('resize', onResize, {once:true});
    flight.finished.then(() => {
      window.removeEventListener('resize', onResize);
      finish();
    });
  }

  const scene = createKirunaMotion(logo, {
    layout:'horizontal',
    onFrame(time) {
      if (time === duration) requestAnimationFrame(dock);
    }
  });
  if (scene.time < duration) scene.play();
}

const logo = document.querySelector<SVGSVGElement>('#kiruna-intro-logo');
if (logo) openArchive(logo);
