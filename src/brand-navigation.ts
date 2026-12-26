import archiveArt from '../public/images/brand/kiruna-archive.svg?raw';
import workplaceArt from '../public/images/brand/workplace.svg?raw';
import archiveMark from '../public/images/brand/kiruna-mark.svg?raw';
import workplaceMark from '../public/images/brand/workplace-mark.svg?raw';
import { planFlips } from './brand-flips';

const logoFlipTime = 310;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let finishRoll: (() => void) | undefined;

function svg(source: string) {
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  return document.importNode(doc.querySelector('svg')!, true);
}

// Animate an HTML layer so each part can turn on the compositor.
function glyph(art: SVGSVGElement, symbol = false) {
  const layer = document.createElement('span');
  layer.className = symbol ? 'rolling-symbol' : 'rolling-letter';
  layer.append(art);
  return layer;
}

// Keep the original SVG outlines, kerning and baseline on both faces.
function wordmark(workplace: boolean) {
  const art = svg(workplace ? workplaceArt : archiveArt);
  const face = document.createElement('span');
  face.className = 'brand-name rolling-face';
  for (const line of art.querySelectorAll('g')) {
    for (const path of Array.from(line.children)) {
      const layer = art.cloneNode(false) as SVGSVGElement;
      const row = line.cloneNode(false);
      row.appendChild(path);
      layer.append(row);
      face.append(glyph(layer));
    }
    line.remove();
  }
  face.append(glyph(art,true));
  return face;
}

function action(workplace: boolean, showLabel: boolean) {
  const face = document.createElement('span');
  face.className = 'brand-action rolling-face';
  if (showLabel) {
    const label = document.createElement('span');
    label.className = 'brand-destination';
    for (const char of workplace ? 'Back to archive' : 'Workplace') {
      if (char === ' ') {
        label.append(char);
        continue;
      }
      const letter = document.createElement('span');
      letter.className = 'rolling-letter';
      letter.textContent = char;
      label.append(letter);
    }
    face.append(label);
  }
  const mark = svg(workplace ? archiveMark : workplaceMark);
  if (workplace) mark.classList.add('archive-symbol');
  face.append(glyph(mark,true));
  return face;
}

// Measure before reparenting. The SVG for each outline spans the entire
// wordmark, whereas a text span is only as wide as its letter.
function measure(el: HTMLElement, origin: number) {
  const box = el.getBoundingClientRect();
  const ink = el.querySelector('path')?.getBoundingClientRect() ?? box;
  return {el, offset:box.left-origin, left:ink.left-origin, right:ink.right-origin};
}

type Side = ReturnType<typeof measure>;

function hinge(container: HTMLElement, front?: Side, back?: Side) {
  const pivot = document.createElement('span');
  pivot.className = 'brand-flip';
  const sides = [front, back].filter((s): s is Side => !!s);
  const left = Math.min(...sides.map(s => s.left));
  const right = Math.max(...sides.map(s => s.right));
  pivot.style.transformOrigin = (left+right)/2 + 'px 50%';
  for (const side of sides) {
    side.el.style.left = side.offset + 'px';
    side.el.classList.toggle('flip-back', side === back);
    pivot.append(side.el);
  }
  container.append(pivot);
  return pivot;
}

function roll(bar: HTMLElement, entering: boolean, leave?: () => void) {
  const name = bar.querySelector<HTMLElement>('.brand-name');
  const button = bar.querySelector<HTMLElement>('.brand-action');
  if (!name || !button || reduceMotion.matches || !bar.animate) return leave?.();
  finishRoll?.();
  // Follow the same CSS as the resting button, including landscape phones.
  const showLabel = Boolean(button.querySelector<HTMLElement>('.brand-destination')?.offsetWidth);
  const animations: Animation[] = [];
  const faces: HTMLElement[] = [];
  function turn(pivot: HTMLElement, delay: number, duration: number, perspective = '') {
    animations.push(pivot.animate({transform:[
      perspective + 'rotateX(0deg)', perspective + 'rotateX(180deg)'
    ]}, {
      delay, duration, direction:entering ? 'normal' : 'reverse',
      easing:'cubic-bezier(.32,.08,.68,.92)', fill:'both'
    }));
  }
  for (const slot of [name,button]) {
    const make = slot === name ? wordmark : (workplace: boolean) => action(workplace,showLabel);
    const pair = [make(false),make(true)];
    for (const face of pair) face.setAttribute('aria-hidden','true');
    slot.after(...pair);
    const box = slot.getBoundingClientRect();
    const [archive,workplace] = pair.map(face => ({
      mark:measure(face.querySelector<HTMLElement>('.rolling-symbol')!,box.left),
      letters:Array.from(face.querySelectorAll<HTMLElement>('.rolling-letter'), el => measure(el,box.left))
    }));
    const [surface,other] = pair;
    surface.style.width = box.width + 'px';
    surface.replaceChildren();
    other.remove();
    faces.push(surface);
    turn(hinge(surface,archive.mark,workplace.mark),0,logoFlipTime,'perspective(32px) ');
    for (const {front,back,delay,duration} of planFlips(archive.letters,workplace.letters,entering)) {
      turn(hinge(surface,front,back),delay,duration);
    }
  }
  bar.classList.add('brand-rolling');
  function cleanup() {
    window.removeEventListener('pagehide',cleanup);
    window.removeEventListener('resize',cleanup);
    animations.forEach(a => a.cancel());
    faces.forEach(face => face.remove());
    bar.classList.remove('brand-rolling');
    finishRoll = undefined;
  }
  finishRoll = cleanup;
  window.addEventListener('pagehide',cleanup);
  window.addEventListener('resize',cleanup);
  Promise.all(animations.map(a => a.finished)).then(() => {
    if (!leave) return cleanup();
    leave();
    // Keep the new lettering in place until the target takes over.
    setTimeout(() => { if (finishRoll === cleanup) cleanup(); }, 1800);
  }, () => { if (leave && document.visibilityState === 'visible') leave(); });
}

// A cross-document snapshot flattens a whole name into one image. Animate
// real letters in the incoming page before it paints, including history visits.
window.addEventListener('pagereveal', event => {
  if (!event.viewTransition) return;
  const bar = document.querySelector<HTMLElement>('#nav, .workplace-header');
  if (bar) roll(bar,bar.classList.contains('workplace-header'));
});

export function followBrandLink(event: MouseEvent, goBack = false) {
  if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.currentTarget as HTMLAnchorElement;
  const native = link.origin === location.origin && 'onpagereveal' in window && 'onpageswap' in window;
  if (native || reduceMotion.matches || !link.animate) {
    if (goBack) {
      event.preventDefault();
      history.back();
    }
    return;
  }
  const bar = link.closest<HTMLElement>('#nav, .workplace-header');
  if (!bar) return;
  event.preventDefault();
  if (bar.classList.contains('brand-rolling')) return;
  roll(bar,!bar.classList.contains('workplace-header'), () => {
    if (goBack) history.back();
    else location.assign(link.href);
  });
}
