import type { CalendarEntry } from '../../../lib/import-data.mjs';

export const categoryColors: Record<string,string> = {mine:'#b07070',urban:'#6e9ab8',infra:'#9b7fb3',social:'#6a9e7f',env:'#b8a868',imported:'#656d78'};
export const categoryLabels = {mine:'Mining History',urban:'Urban Planning',infra:'Infrastructure',social:'Social Culture',env:'Environment',imported:'Imported'};

// Start an unselected calendar near the latest import, keeping the usual period when possible.
export function calendarStartYear(entries: CalendarEntry[], fallback: number, start: number, size: number) {
  let latest = fallback;
  for(const entry of entries){
    if(entry.cat!=='imported') break;
    if(entry.year>=start && entry.year<start+size) return fallback;
    latest = entry.year;
  }
  return latest;
}

// Filtering a calendar by period or year preserves the imported group at the top.
export function calendarRows(entries: CalendarEntry[], render: (entry: CalendarEntry) => string) {
  const grouped = entries[0]?.cat === 'imported';
  return entries.map((entry,i)=>{
    const heading = grouped && (i===0 || (entry.cat!=='imported' && entries[i-1].cat==='imported'))
      ? `<div class="calendar-group">${i===0?'Imported':'Archive'}</div>` : '';
    return heading + render(entry);
  }).join('');
}

export function calendarCategory(entry: CalendarEntry) {
  if(entry.cat!=='imported') return categoryLabels[entry.cat];
  return 'outside' in entry ? 'Outside Map' : 'Inside Map';
}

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
