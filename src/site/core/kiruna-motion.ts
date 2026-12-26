/**
 * Kiruna Archive · 迁址 / Relocation
 * Self-contained SVG artwork. No installed typefaces, animation library or video required.
 *
 * const scene = createKirunaMotion(document.querySelector('svg')!)
 * scene.play()
 * scene.seek(920)    // pause on a frame, in ms
 * scene.dispose()    // stop playback and detach listeners
 */
export type Lockup = 'horizontal' | 'stacked'
export const duration = 1850

// Each outline is hand-lettered on a 100-unit cap height. Positions include optical kerning.
const glyphs = {
  K: 'M0 0H19V45L57 0H80L44 42L84 100H61L31 56.5L19 70V100H0Z',
  I: 'M0 0H19V100H0Z',
  R: 'M0 0H42C63 0 76 12 76 32C76 46.5 68 57 56 61L82.8 100H60L35.8 64H19V100H0ZM19 16.8V47.6H40.6C51 47.6 56.6 42.2 56.6 32.2C56.6 22 51 16.8 40.6 16.8Z',
  U: 'M0 0H19V61C19 76 26.4 84 41 84S63 76 63 61V0H82V62C82 87 66.8 101.6 41 101.6S0 87 0 62Z',
  N: 'M0 0H18.6L66 68V0H84.5V100H66L18.5 32V100H0Z',
  A: 'M0 100L36.5 0H59L95.5 100H75.4L68.2 79H26.6L19.4 100ZM32.2 62.5H62.6L47.4 18.4Z',
  C: 'M93.5 35H73.4C70.5 22.8 61.6 15.9 48.8 15.9C30.4 15.9 19.8 30.2 19.8 50S30.4 84.1 48.8 84.1C61.6 84.1 70.7 77 73.8 64.4H93.8C90.1 87.6 73.2 101.6 48.4 101.6C19.2 101.6 0 80.4 0 50S19.2 -1.6 48.4 -1.6C72.9 -1.6 90.1 12.8 93.5 35Z',
  H: 'M0 0H19V40.4H64V0H83V100H64V57.8H19V100H0Z',
  V: 'M0 0H20.7L47 77L73.5 0H93.7L57.6 100H36.1Z',
  E: 'M0 0H70.5V17H19V40.7H65.5V57.4H19V83H71.5V100H0Z'
} as const

const words = [
  {text:'KIRUNA', positions:[0, 94, 135, 227, 330, 426], right:521.5},
  {text:'ARCHIVE', positions:[0, 107, 197, 308, 413, 444, 549], right:620.5}
] as const

// The final three polygons use the original kiruna-mark.svg coordinates verbatim.
const left = 'M27 132L109 15H150L69 132Z'
const right = 'M158 43L180 16L259 132H217Z'
const town = 'M116 132L145 90L174 132Z'
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
function smooth(x: number) {
  const p = clamp(x)
  return p * p * (3 - 2 * p)
}
function glide(x: number) {
  const p = clamp(x)
  return p < 0.4 ? 0.5 * (p / 0.4) ** 2 : 1 - 0.5 * ((1 - p) / 0.6) ** 3
}
const round = (x: number) => Math.round(x * 100) / 100
const move = (x: number, y: number) => 'translate(' + round(x) + ' ' + round(y) + ')'
const zoom = (z: number) => 'scale(' + (Math.round(z*10000)/10000) + ')'
type Attrs = Record<string, number|string>
function attr(node: SVGElement, values: Attrs) {
  for (const [name, value] of Object.entries(values)) node.setAttribute(name, String(value))
}
function svg<K extends keyof SVGElementTagNameMap>(parent: SVGElement, name: K, values: Attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name)
  attr(el, values)
  parent.appendChild(el)
  return el
}

function typeLayout(stacked: boolean) {
  const size = stacked ? .71 : .82
  const gap = stacked ? 56 : 63
  const start = 259 + gap
  const advance = words[0].right + 58
  // Align the actual letter outlines, independent of the clipping margins.
  const width = stacked ? Math.max(...words.map(word => word.right)) : advance + words[1].right
  const lines = words.map((word, row) => ({
    word,
    x: start + size * (stacked ? (width - word.right) / 2 : row * advance),
    y: 73.5 - size*50 + (stacked ? (row ? 1 : -1)*size*58.5 : 0)
  }))
  return {size, lines, rightEdge:start + size*width}
}

function buildType(parent: SVGGElement, stacked: boolean) {
  const {size, lines, rightEdge} = typeLayout(stacked)
  const center = (27 + rightEdge) / 2
  const letters: {path: SVGPathElement, start: number, x: number}[] = []
  for (const [row, {word,x,y}] of lines.entries()) {
    const line = svg(parent,'g',{transform:`translate(${x} ${y})`+zoom(size)})
    // Clip with a nested viewport, so multiple instances need no shared mask IDs.
    const viewport = svg(line,'svg',{x:-10, y:-6, width:word.right+50, height:109, overflow:'hidden'})
    const lineArt = svg(viewport,'g',{transform:move(10,6),'fill-rule':'evenodd'})
    for (let j=0; j<word.text.length; j++) {
      const d = glyphs[word.text[j] as keyof typeof glyphs]
      const path = svg(lineArt,'path',{d})
      const start = 855 + j*(stacked ? 31 : 21) + row*(stacked ? 92 : 153)
      letters.push({path, start, x:word.positions[j]})
    }
  }
  return {center, draw(t: number) {
    for(const {path, start, x} of letters) {
      const k = glide((t-start)/345)
      attr(path, {transform:move(x - 7*(1-k), 107*(1-k))})
    }
  }}
}

export interface KirunaOptions {
  layout?: Lockup
  accent?: string
  ink?: string
  onFrame?: (milliseconds: number) => void
}

export function createKirunaMotion(root: SVGSVGElement, options: KirunaOptions = {}) {
  const {layout='horizontal', ink='currentColor', accent='#ed4824', onFrame} = options
  const stacked = layout === 'stacked'
  root.replaceChildren()
  attr(root, {viewBox:'-840 -450 1680 900', role:'img', 'aria-label':'Kiruna Archive', fill:ink})
  const scene = svg(root,'g')
  const l = svg(scene,'path',{d:left})
  const r = svg(scene,'path',{d:right})
  const marker = svg(scene,'g')
  svg(marker,'path',{d:town})
  const red = svg(marker,'path',{d:town,fill:accent})
  const title = svg(root,'g')
  const type = buildType(title,stacked)
  const scale = stacked ? 1.30 : .89
  const offset = (type.center - 145) * scale

  let time = 0, request = 0, last = 0, rate = 1
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  function draw(ms: number) {
    time = Math.max(0, Math.min(ms, duration))
    // The red triangle settles first. The two sides slide up along their own edges.
    const lock = glide((time-592)/620)
    const magnification = lerp(2.04, scale, lock)
    const land = glide(time / 385)
    attr(scene,{transform:move(-offset*lock,0)+zoom(magnification)+move(-145,-73.5)})
    attr(title,{transform:move(offset*(1-lock),0)+zoom(scale)+move(-type.center,-73.5)})
    attr(marker,{
      opacity:smooth(time/105),
      transform:move(145,lerp(73.5,118,land))+zoom(lerp(1.65,1,land))+move(-145,-118)
    })
    // Let the accent resolve to the same ink as the rest of the archive mark.
    attr(red,{opacity:1 - smooth((time-1280)/300)})
    const a = glide((time-135)/412)
    const b = glide((time-202)/412)
    attr(l,{transform:move(-46*(1-a),66*(1-a)),opacity:smooth(a*1.6)})
    attr(r,{transform:move(46*(1-b),66*(1-b)),opacity:smooth(b*1.6)})
    type.draw(time)
    onFrame?.(time)
  }

  function tick(now: number) {
    const elapsed = Math.max(0,now-last)
    last = now
    const next = time + elapsed * rate
    request = next < duration ? requestAnimationFrame(tick) : 0
    draw(next)
  }
  function pause() {
    cancelAnimationFrame(request)
    request = 0
  }
  function seek(ms: number) {
    pause()
    draw(ms)
  }
  function play(explicit=false) {
    pause()
    if (media.matches && !explicit) return draw(duration)
    if (time===duration) draw(0)
    last = performance.now()
    request = requestAnimationFrame(tick)
  }
  function onMotionChange() {
    if (media.matches) seek(duration)
  }
  media.addEventListener('change',onMotionChange)
  draw(media.matches ? duration : 0)
  return {
    play, pause, seek, mark:scene, title,
    setSpeed(speed: number) { if (speed>0 && Number.isFinite(speed)) rate = speed },
    get time() { return time },
    get playing() { return request!==0 },
    dispose() {
      pause()
      media.removeEventListener('change', onMotionChange)
    }
  }
}
