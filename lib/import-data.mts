import { normalizeInside, normalizeOutside } from './normalize.mjs';
import type { loadArchiveData } from './archive-data.mjs';

type Archive = Awaited<ReturnType<typeof loadArchiveData>>;
export interface Imported {
  id: number; title: string; year: number; latitude: number | null; longitude: number | null;
  description: string; reference: string; file: string; row: number;
}
export type Input = Omit<Imported, 'id'>;

function clean(value: unknown, limit: number, label: string) {
  const text = String(value ?? '').trim();
  if (text.length > limit || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text))
    throw new Error(`Check ${label} (up to ${limit} characters).`);
  return text;
}
function validate(raw: Record<string, unknown>): Input {
  const title = clean(raw.title, 240, 'Name');
  if (!title) throw new Error('Name is required.');
  const year = clean(raw.year, 4, 'Year');
  if (!/^(18|19|20|21)\d\d$/.test(year)) throw new Error('Year must be between 1800 and 2199.');
  const lat = clean(raw.latitude, 32, 'Latitude');
  const lon = clean(raw.longitude, 32, 'Longitude');
  if (!!lat !== !!lon) throw new Error('Provide both coordinates or leave both blank.');
  function coordinate(value: string, limit: number, label: string) {
    if (!value) return null;
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) || Math.abs(Number(value)) > limit)
      throw new Error(`${label} must be between −${limit} and ${limit}.`);
    return Number(value);
  }
  const file = clean(raw.file, 255, 'File name');
  const row = Number(raw.row);
  if (!file || !Number.isSafeInteger(row) || row < 2) throw new Error('Invalid file or row number.');
  return {title, year:Number(year), file, row, latitude:coordinate(lat,90,'Latitude'),
    longitude:coordinate(lon,180,'Longitude'), description:clean(raw.description,5000,'Description'),
    reference:clean(raw.reference,500,'Source')};
}

export function fingerprint(item: Input) {
  return JSON.stringify([item.title.toLowerCase(),item.year,item.latitude,item.longitude,item.description,item.reference]);
}

export function previewRows(rows: unknown[], seen: Set<unknown>, editId?:number) {
  if (!Array.isArray(rows) || !rows.length || rows.length>2000 || (editId && rows.length!==1)) throw new Error('Choose 1–2,000 records.');
  const valid: Input[] = [], errors: string[] = [];
  let duplicates = 0;
  for (const raw of rows) {
    const input = (raw && typeof raw==='object' ? raw : {}) as Record<string,unknown>;
    try {
      const item = validate(input);
      const key = fingerprint(item);
      if (seen.has(key)) { duplicates++; continue; }
      seen.add(key);
      valid.push(item);
    } catch (e) {
      errors.push(`${input.file} · row ${input.row} — ${(e as Error).message}`);
    }
  }
  if (editId && duplicates) throw new Error('This record already exists.');
  return {valid,duplicates,errors};
}

export function withImports(base: Archive, items: Imported[]) {
  const {inside,outside,discourse} = base;
  const EVENTS = [...inside.EVENTS], DOCS = [...outside.DOCS];
  const RANGE = {...inside.RANGE}, FIELD_META = {...outside.FIELD_META};
  for (const item of items) {
    const {id,title,year,description,latitude,longitude,reference,file,row} = item;
    const origin = [reference, file + ' · row ' + row].filter(Boolean).join(' · ');
    const record = {id,title,date:String(year),description};
    RANGE.start = Math.min(RANGE.start,year);
    RANGE.end = Math.max(RANGE.end,year);
    if (latitude !== null && longitude !== null) {
      EVENTS.push(normalizeInside({...record,latitude,longitude,kind:'event',category:'imported',
        era:year<1950?'industrial':year<2004?'growth':'relocation',featured:false,
        location:origin,tags:[],stakeholders:[],sources:[]}));
    } else {
      FIELD_META.Imported ??= {cls:'b-imported',color:'#656d78'};
      DOCS.push(normalizeOutside({...record,imported:true,actor:origin,field:'Imported',label:'Record',hasImage:false},FIELD_META));
    }
  }
  return {inside:{EVENTS,RANGE},outside:{DOCS,FIELD_META},discourse};
}

export function buildInsideEventEntries({ EVENTS }: Archive["inside"]) {
  return EVENTS.map(ev => ({
      ...(ev.cat==='imported' ? {imported:true} : {}),
      heading: ev.title,
      text: [ev.year, ev.loc, ev.desc, ...(ev.tags || []), ...(ev.stakeholders || [])].filter(Boolean).join(" · "),
      pageId: "page-archive",
      sectionId: `inside-event-${ev.id}`,
      locationLabel: `Map · ${ev.year}`,
      sourceType: "event",
      eventId: ev.id,
      year: ev.year
    }));
}

export function buildTimelineOutsideEntries({DOCS}: Archive["outside"]) {
  return DOCS.map(doc => ({
    ...(doc.imported ? {imported:true} : {}),
    heading:doc.title,
    text:[doc.rawDate,doc.actor,doc.field,doc.label,doc.desc].join(" · "),
    pageId:"page-timeline2",sectionId:`outside-doc-${doc.id}`,
    locationLabel:`Time · Outside Map · ${doc.rawDate}`,
    sourceType:"outside-doc",docIdx:doc.id,year:doc.year,dataKind:doc.label.toLowerCase()
  }));
}

// Keep coordinate-free imports in the calendar without adding them to the map's event index.
export function calendarEntries(events: Archive['inside']['EVENTS'], docs: Archive['outside']['DOCS']) {
  const outside = docs.filter(doc=>doc.imported).map(doc=>({
    ...doc, cat:'imported' as const, featured:false, outside:true as const
  }));
  return [...events, ...outside].sort((a,b)=>
    Number(b.cat==='imported') - Number(a.cat==='imported') ||
    a.year-b.year || a.month-b.month || a.day-b.day || a.id-b.id);
}

export type CalendarEntry = ReturnType<typeof calendarEntries>[number];
