import type { Fields, InsideRecord, OutsideRecord } from './records.mjs';

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
export function dateParts(date: string) {
  check(typeof date === 'string' && /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(date), `Invalid date: ${date}. Use YYYY, YYYY-MM or YYYY-MM-DD.`);
  const [year, month = 1, day = 1] = date.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  check(year >= 1800 && year <= 2199 && parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day, `Invalid calendar date: ${date}.`);
  return {year, month, day, datePrecision: date.length === 10 ? 'day' : date.length === 7 ? 'month' : 'year'};
}
export function normalizeInside(record: Omit<InsideRecord, 'category'> & {category: InsideRecord['category'] | 'imported'}) {
  const parts = dateParts(record.date);
  const {latitude: lat, longitude: lng} = record;
  return {id:record.id,kind:record.kind,date:record.date,title:record.title,era:record.era,featured:record.featured,
    tags:record.tags,stakeholders:record.stakeholders,...parts,cat:record.category,lat,lng,
    desc:record.description, loc:record.location, emoji:record.kind === 'document' ? '📄' : record.emoji || '',
    dateLabel:parts.datePrecision === 'year' ? String(parts.year) : parts.datePrecision === 'month' ? `${MONTHS[parts.month - 1]} ${parts.year}` : `${MONTHS[parts.month - 1]} ${parts.day}, ${parts.year}`,
    coords:`${Math.abs(lat).toFixed(4)}°${lat<0?'S':'N'}, ${Math.abs(lng).toFixed(4)}°${lng<0?'W':'E'}`,
    sources:record.sources.map(source => ({t:source.title,u:source.url}))};
}
export function normalizeOutside(record: OutsideRecord & {imported?:boolean}, fields: Fields) {
  const parts = dateParts(record.date);
  const month = parts.datePrecision === 'year' ? 0 : parts.month;
  return {...(record.imported ? {imported:true} : {}),id:record.id,title:record.title,date:record.date,actor:record.actor,field:record.field,label:record.label,
    ...parts,month,idx:record.id,desc:record.description,hasImg:record.hasImage,
    rawDate:month ? `${MONTHS[month - 1]} ${parts.year}` : String(parts.year),
    sk:parts.year * 100 + month, color:fields[record.field].color};
}
