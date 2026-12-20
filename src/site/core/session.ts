import { readSession } from '../../session-imports';
import { buildInsideEventEntries, buildTimelineOutsideEntries, withImports } from '../../../lib/import-data.mjs';

// Each same-origin timeline frame loads its own copy of the archive data.
const rows = readSession();
if (rows.length) {
  const {inside,outside} = withImports({
    inside:window.KirunaArchiveData, outside:window.KirunaOutsideData, discourse:window.KirunaDiscourseData
  },rows);
  // The classic route script captured this object before the view modules ran.
  Object.assign(window.KirunaArchiveData.RANGE,inside.RANGE);
  window.KirunaArchiveData = inside;
  window.KirunaOutsideData = outside;
  if (window === window.top) {
    window.KirunaSessionEntries = [
      ...buildInsideEventEntries(inside), ...buildTimelineOutsideEntries(outside)
    ].filter(entry=>entry.imported);
    const stats:Record<string,number> = {insideCount:inside.EVENTS.length,startYear:inside.RANGE.start,
      yearSpan:inside.RANGE.end-inside.RANGE.start};
    document.querySelectorAll<HTMLElement>('[data-stat]').forEach(el=>{
      el.textContent = el.textContent?.replace(/\d+/,String(stats[el.dataset.stat!]))??'';
    });
    if (rows.some(row=>row.latitude!==null)) {
      document.getElementById('era-filter-btns')?.insertAdjacentHTML('beforeend',
        '<button class="era-opt" data-era="imported">Imported</button>');
      document.querySelector('#legend-body .leg-divider')?.insertAdjacentHTML('beforebegin',
        '<div class="leg-row"><div class="leg-dot" style="background:#656d78"></div>Imported</div>');
    }
  }
}
if (window===window.top) window.addEventListener('pageshow',event=>{
  if (event.persisted && JSON.stringify(rows)!==JSON.stringify(readSession())) location.reload();
});
