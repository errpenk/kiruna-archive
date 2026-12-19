export function mixHexWithWhite(hex: string, colorWeight = 0.7){
  const raw = (hex || '').replace('#','');
  if(raw.length !== 6) return hex;
  const r = parseInt(raw.slice(0,2),16);
  const g = parseInt(raw.slice(2,4),16);
  const b = parseInt(raw.slice(4,6),16);
  const whiteWeight = 1 - colorWeight;
  const mix = (channel: number) => Math.round(channel * colorWeight + 255 * whiteWeight);
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}

export function ensureCalendarGrid(container: HTMLElement, count: number, cellClass: string){
  if(container.children.length === count) return;
  container.innerHTML = '';
  for(let i = 0; i < count; i++){
    const cell = document.createElement('div');
    cell.className = cellClass;
    cell.dataset.idx = String(i);
    container.appendChild(cell);
  }
}

export function renderCalendarCell(cell: HTMLElement, buildFn: (cell: HTMLElement) => void){
  cell.innerHTML = '';
  buildFn(cell);
}

export function triggerCalDayInteraction(cell: HTMLElement){
  if(!cell) return;
  cell.classList.remove('cp-click-anim');
  void cell.offsetWidth;
  cell.classList.add('cp-click-anim');
  if(cell._cpClickAnimTimer) clearTimeout(cell._cpClickAnimTimer);
  cell._cpClickAnimTimer = setTimeout(() => {
    cell.classList.remove('cp-click-anim');
    cell._cpClickAnimTimer=undefined;
  }, 540);
}
