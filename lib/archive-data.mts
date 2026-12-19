import type { Chart, Collections, Discourse, Fields, InsideRecord, Keyword, OutsideRecord } from './records.mjs';
import { readFile, open, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

type Name = keyof Collections;
export const DATA_DIR = fileURLToPath(new URL('../data/', import.meta.url));
export const COLLECTIONS = ['inside', 'outside', 'discourse'] as const;
const CATEGORIES = ['mine', 'urban', 'infra', 'social', 'env'];
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function text(value: unknown, label: string) {
  check(typeof value === 'string' && value.trim().length > 0, `${label} must be a non-empty string.`);
}
function number(value: number, label: string, min = 0, max = Infinity) {
  check(Number.isFinite(value) && value >= min && value <= max, `${label} must be between ${min} and ${max}.`);
}
export function dateParts(date: string) {
  check(typeof date === 'string' && /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(date), `Invalid date: ${date}. Use YYYY, YYYY-MM or YYYY-MM-DD.`);
  const [year, month = 1, day = 1] = date.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  check(year >= 1800 && year <= 2199 && parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day, `Invalid calendar date: ${date}.`);
  return {year, month, day, datePrecision: date.length === 10 ? 'day' : date.length === 7 ? 'month' : 'year'};
}
function validateStrings(values: unknown, label: string) {
  check(Array.isArray(values), `${label} must be an array.`);
  values.forEach((value, index) => text(value, `${label}[${index}]`));
}
function validateChart(chart: Chart, label: string) {
  check(chart && Array.isArray(chart.labels) && Array.isArray(chart.datasets), `${label} requires labels and datasets.`);
  check(chart.datasets.length > 0, `${label} needs at least one dataset.`);
  chart.labels.forEach(value => text([value].flat().join(' '), `${label}.labels`));
  chart.datasets.forEach(dataset => {
    check(Array.isArray(dataset.data) && dataset.data.length === chart.labels.length, `${label}: labels and dataset lengths must match.`);
    dataset.data.forEach(value => {
      number(value, `${label}.data`, chart.measure === 'score' ? -1 : 0);
      if(chart.measure === 'count') check(Number.isSafeInteger(value), `${label}: counts must be integers.`);
    });
  });
}
export function validateCollection<N extends Name>(name: N, input: unknown): Collections[N];
export function validateCollection(name: Name, input: unknown) {
  check(COLLECTIONS.includes(name), `Unknown collection: ${name}. Use ${COLLECTIONS.join(', ')}.`);
  check(input && typeof input === 'object' && !Array.isArray(input), `${name} must be a JSON object.`);
  if (name === 'discourse') {
    const collection = input as Discourse;
    for (const key of ['charts', 'keywords', 'words', 'tables'] as const) check(collection[key] && typeof collection[key] === 'object', `discourse.${key} is required.`);
    Object.entries(collection.charts).forEach(([id, chart]) => validateChart(chart, id));
    const counts = collection.coverage;
    if (counts) {
      for (const [field, value] of Object.entries(counts)) number(value, field);
      for (const prefix of ['xp', 'xr', 'rp', 'rr']) {
        const total = counts[prefix + 'Total'];
        const source = counts[prefix + 'Source'];
        const flagged = counts[prefix + 'Flagged'];
        const scored = collection.charts[prefix + '-sent-donut'].datasets[0].data.reduce((a,b) => a+b, 0);
        check([total, source, flagged].every(Number.isSafeInteger) && source >= total && total >= scored + flagged,
          prefix + ': source, collected, flagged and scored counts disagree.');
        const fields = ['Original','Translated','Removed','Unresolved'];
        if (fields.some(field => prefix + field in counts)) {
          const values = fields.map(field => counts[prefix + field]);
          const [original, translated, removed, unresolved] = values;
          check(values.every(n => Number.isSafeInteger(n) && n >= 0) &&
            original + translated === scored && scored + flagged + removed + unresolved === total,
            prefix + ': original, translated and unscored counts disagree.');
        }
        const split = {xp:'xp-year-bar',xr:'xr-year-line',rp:'rp-cat-sent-bar'}[prefix];
        if (split) {
          const donut = collection.charts[prefix + '-sent-donut'];
          const series = collection.charts[split].datasets;
          check(series.length === donut.labels.length && series.every((s,i) =>
            s.label === donut.labels[i] && s.data.reduce((a,b) => a+b, 0) === donut.datasets[0].data[i]),
            split + ': sentiment totals must match the corresponding donut.');
        }
      }
      check(collection.charts['rp-cat-donut'].datasets[0].data.reduce((a,b) => a+b, 0) === counts.rpTotal,
        'Reddit classifications must cover all post titles.');
      check(Object.values(collection.tables.rrTopicData).reduce((n,t) => n + (t.records ?? t.total), 0) === counts.rrRelated,
        'Reddit topic counts must cover all related replies.');
    }
    for(const [id,keys] of [['xp-kw-cloud',['Positive','Negative']],['rr-kw-cloud',['Positive','Negative','Neutral']]] as const) {
      check(collection.keywords[id] && keys.every(key=>Array.isArray(collection.keywords[id][key])), `${id} must retain its sentiment groups; use empty arrays for empty groups.`);
    }
    const words = [...Object.values(collection.words), ...Object.values(collection.keywords).flatMap(groups => Object.values(groups))];
    words.forEach(list => {
      check(Array.isArray(list), 'Keyword lists must be arrays.');
      list.forEach(item => {text(item.word, 'Keyword');check(Number.isSafeInteger(item.count) && item.count >= 0, 'Keyword counts must be non-negative integers.');});
    });
    for (const [key,label,value] of [['xrTagCounts','topic','count'],['xrViewTag','topic','views'],['rpSubData','subreddit','count']] as const) {
      check(Array.isArray(collection.tables[key]), `discourse.tables.${key} must be an array.`);
      for (const row of collection.tables[key]) {
        const fields: Record<string, string | number> = row;
        text(fields[label], key);
        check(typeof fields[value] === 'number', key + ' requires numbers.');
        number(fields[value], key);
      }
    }
    check(Array.isArray(collection.tables.xrTagSent), 'discourse.tables.xrTagSent must be an array.');
    check(collection.tables.rrTopicData && typeof collection.tables.rrTopicData === 'object', 'discourse.tables.rrTopicData is required.');
    for (const row of collection.tables.xrTagSent) {
      text(row.topic, 'Reply topic');
      for (const key of ['total','positive','negative','neutral'] as const) number(row[key], row.topic);
      check(row.positive+row.negative+row.neutral===row.total, `${row.topic}: sentiment counts must equal total.`);
    }
    for (const [topic, row] of Object.entries(collection.tables.rrTopicData || {})) {
      text(topic, 'Topic');
      for (const key of ['total','positive','negative','neutral'] as const) number(row[key], `${topic}.${key}`);
      check(row.positive + row.negative + row.neutral === row.total, `${topic}: positive + negative + neutral must equal total.`);
      if (row.records !== undefined) number(row.records, topic + '.records', row.total);
      number(row.compound, `${topic}.compound`, -1, 1);
    }
    return collection;
  }
  const collection = input as Collections['inside'] | Collections['outside'];
  const fields = (input as Collections['outside']).fields;
  check(Array.isArray(collection.records), `${name}.records must be an array.`);
  check(Number.isSafeInteger(collection.nextId) && collection.nextId > 0, `${name}.nextId must be a positive integer.`);
  const ids = new Set<number>();
  const allowed = name === 'inside'
    ? ['id','kind','date','title','description','category','era','featured','latitude','longitude','location','tags','stakeholders','sources','emoji']
    : ['id','date','title','description','actor','field','label','hasImage'];
  if (name === 'outside') {
    check(fields && Object.keys(fields).length > 0, 'outside.fields is required.');
    for (const [field, meta] of Object.entries(fields)) {
      text(field, 'Field name');
      check(meta && /^b-[a-z-]+$/.test(meta.cls) && /^#[0-9a-f]{6}$/i.test(meta.color), `Invalid field style: ${field}.`);
    }
  }
  for (const record of collection.records) {
    check(record && typeof record === 'object' && !Array.isArray(record), `${name}: each record must be an object.`);
    check(Object.keys(record).every(key => allowed.includes(key)), `${name} ${record.id}: unknown field ${Object.keys(record).find(key => !allowed.includes(key))}.`);
    check(Number.isSafeInteger(record.id) && record.id > 0 && record.id < collection.nextId && !ids.has(record.id), `${name}: duplicate or invalid ID ${record.id}; IDs must be positive and below nextId.`);
    ids.add(record.id);
    const parsedDate = dateParts(record.date);
    if (name === 'inside') check(parsedDate.year >= 1900, `${record.id}: Inside dates must be 1900 or later.`);
    for (const key of ['title','description'] as const) text(record[key], `${name} ${record.id}.${key}`);
    if (name === 'inside') {
      const inside = record as InsideRecord;
      check(['event','document'].includes(inside.kind), `${inside.id}: kind must be event or document.`);
      check(CATEGORIES.includes(inside.category), `${inside.id}: invalid category.`);
      check(['industrial','growth','relocation'].includes(inside.era), `${inside.id}: invalid era.`);
      number(inside.latitude, `${inside.id}.latitude`, -90, 90);
      number(inside.longitude, `${inside.id}.longitude`, -180, 180);
      check(typeof inside.featured === 'boolean', `${inside.id}.featured must be boolean.`);
      text(inside.location, `${inside.id}.location`);
      if(inside.emoji !== undefined) check(typeof inside.emoji === 'string', `${inside.id}.emoji must be a string.`);
      validateStrings(inside.tags, `${inside.id}.tags`);
      validateStrings(inside.stakeholders, `${inside.id}.stakeholders`);
      check(Array.isArray(inside.sources), `${inside.id}.sources must be an array.`);
      for (const source of inside.sources) {
        text(source.title, `${inside.id}.source.title`);
        let url;
        try {url = new URL(source.url);} catch {throw new Error(`${inside.id}: invalid source URL.`);}
        check(['http:','https:'].includes(url.protocol) && !url.username && !url.password, `${inside.id}: sources require public HTTP(S) URLs without credentials.`);
      }
    } else {
      const outside = record as OutsideRecord;
      for (const key of ['actor','field','label'] as const) text(outside[key], `${outside.id}.${key}`);
      check(Object.hasOwn(fields, outside.field), `${outside.id}: unknown field ${outside.field}.`);
      check(typeof outside.hasImage === 'boolean', `${outside.id}.hasImage must be boolean.`);
    }
  }
  return collection;
}
function collectionPath(name: Name, directory: string) {
  check(COLLECTIONS.includes(name), `Unknown collection: ${name}.`);
  return path.join(directory, name + '.json');
}
export async function readCollection<N extends Name>(name: N, directory = DATA_DIR) {
  const file = collectionPath(name, directory);
  return validateCollection(name, JSON.parse(await readFile(file, 'utf8')));
}
export async function editCollection<N extends Name, T>(name: N, edit: (collection: Collections[N]) => T, directory = DATA_DIR) {
  const file = collectionPath(name, directory);
  const lock = await open(file + '.lock', 'wx').catch(error => {
    if (error.code === 'EEXIST') throw new Error(`${name} is being edited by another command. Retry after it finishes.`);
    throw error;
  });
  const temporary = file + `.${process.pid}.tmp`;
  try {
    const collection = await readCollection(name, directory);
    const result = edit(collection);
    validateCollection(name, collection);
    await writeAtomic(temporary, file, collection);
    return result;
  } finally {
    await lock.close();
    await rm(file + '.lock');
    await rm(temporary, {force: true});
  }
}
async function writeAtomic(temporary: string, file: string, data: unknown) {
  const handle = await open(temporary, 'wx');
  try {await handle.writeFile(JSON.stringify(data, null, 2) + '\n');await handle.sync();}
  finally {await handle.close();}
  await rename(temporary, file);
}
export function normalizeInside(record: InsideRecord) {
  const parts = dateParts(record.date);
  const {latitude: lat, longitude: lng} = record;
  return {id:record.id,kind:record.kind,date:record.date,title:record.title,era:record.era,featured:record.featured,
    tags:record.tags,stakeholders:record.stakeholders,...parts,cat:record.category,lat,lng,
    desc:record.description, loc:record.location, emoji:record.kind === 'document' ? '📄' : record.emoji || '',
    dateLabel:parts.datePrecision === 'year' ? String(parts.year) : parts.datePrecision === 'month' ? `${MONTHS[parts.month - 1]} ${parts.year}` : `${MONTHS[parts.month - 1]} ${parts.day}, ${parts.year}`,
    coords:`${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E`,
    sources:record.sources.map(source => ({t:source.title,u:source.url}))};
}
export function normalizeOutside(record: OutsideRecord, fields: Fields) {
  const parts = dateParts(record.date);
  const month = parts.datePrecision === 'year' ? 0 : parts.month;
  return {id:record.id,title:record.title,date:record.date,actor:record.actor,field:record.field,label:record.label,
    ...parts,month,idx:record.id,desc:record.description,hasImg:record.hasImage,
    rawDate:month ? `${MONTHS[month - 1]} ${parts.year}` : String(parts.year),
    sk:parts.year * 100 + month, color:fields[record.field].color};
}
function normalizeDiscourse(source: Discourse) {
  const wordList=(items: Keyword[])=>items.map(item=>({w:item.word,c:item.count}));
  const words=Object.fromEntries(Object.entries(source.words).map(([id,items])=>[id,wordList(items)]));
  const keywords=Object.fromEntries(Object.entries(source.keywords).map(([id,groups])=>[id,
    Object.fromEntries(Object.entries(groups).map(([label,items])=>[label,wordList(items)]))]));
  for(const [prefix,key] of [['xp','Positive'],['xp','Negative'],['rr','Positive'],['rr','Negative'],['rr','Neutral']] as const) {
    const suffix={Positive:'pos',Negative:'neg',Neutral:'neu'}[key];
    words[`${prefix}-${suffix}-words`]=keywords[`${prefix}-kw-cloud`][key];
  }
  // The tabs keep full frequencies. Only the paired title charts and their
  // Compare / search counterparts omit words present in both top 12 lists.
  const positive = words['rp-pos-words']?.slice(0,12);
  const negative = words['rp-neg-words']?.slice(0,12);
  if (positive && negative) {
    const shared = new Set(positive.filter(p => negative.some(n => p.w === n.w)).map(p => p.w));
    words['rp-pos-words'] = positive.filter(item => !shared.has(item.w));
    words['rp-neg-words'] = negative.filter(item => !shared.has(item.w));
  }
  const tables={
    xrTagCounts:source.tables.xrTagCounts.map(row=>({t:row.topic,n:row.count})),
    xrTagSent:source.tables.xrTagSent.map(row=>({t:row.topic,total:row.total,pos:row.positive,neg:row.negative,neu:row.neutral})),
    xrViewTag:source.tables.xrViewTag.map(row=>({t:row.topic,v:row.views})),
    rpSubData:source.tables.rpSubData.map(row=>({s:row.subreddit,c:row.count})),
    rrTopicData:Object.fromEntries(Object.entries(source.tables.rrTopicData).map(([topic,row])=>[topic,
      {total:row.total,records:row.records ?? row.total,pos:row.positive,neg:row.negative,neu:row.neutral,compound:row.compound}]))
  };
  const data={...source,words,keywords,tables};
  return {...data,charts:discourseCharts(data)};
}
export function discourseCharts(data: {
  charts: Discourse['charts'];
  tables: { xrTagCounts: {t: string; n: number}[]; rrTopicData: Record<string, {compound: number; total: number; records: number}> };
}) {
  const charts = {...data.charts};
  const tags = data.tables.xrTagCounts;
  charts['xr-tag-bar'] = {labels:tags.map(row => row.t), datasets:[{data:tags.map(row => row.n)}], measure:'count'};
  const topics = Object.entries(data.tables.rrTopicData);
  charts['rr-compound-bar'] = {labels:topics.map(([topic]) => topic), datasets:[{data:topics.map(([,row]) => row.compound)}], measure:'score'};
  charts['rr-topic-bar'] = {labels:topics.map(([topic]) => topic), datasets:[{data:topics.map(([,row]) => row.records)}], measure:'count'};
  return charts;
}
export async function loadArchiveData(directory = DATA_DIR) {
  const [inside, outside, discourse] = await Promise.all([
    readCollection('inside', directory), readCollection('outside', directory), readCollection('discourse', directory)
  ]);
  const events = inside.records.map(normalizeInside);
  return {inside:{EVENTS:events,RANGE:{start:1900,end:Math.max(2035,...events.map(event=>event.year)),calendarYears:35}}, outside:{DOCS:outside.records.map(record => normalizeOutside(record, outside.fields)),FIELD_META:outside.fields},
    discourse:normalizeDiscourse(discourse)};
}

export function archiveSummary(data: Awaited<ReturnType<typeof loadArchiveData>>) {
  const summary: Record<string, number | string> = {
    insideCount:data.inside.EVENTS.length, outsideCount:data.outside.DOCS.length,
    startYear:data.inside.RANGE.start, endYear:data.inside.RANGE.end,
    yearSpan:data.inside.RANGE.end-data.inside.RANGE.start
  };
  const coverage = data.discourse.coverage;
  for (const key of ['xpSource','xrSource','rpSource','rrSource','fpSource','frSource','facebookReplyRows',
      'xpAuthors','xpAvgLikes','xpLikes','xpViews','xrHigh','xrFlagged','rpAvgReplies','rpReplies',
      'rpCommunities','rrRelated','rrHigh','rrFlagged']) {
    summary[key] = coverage?.[key]?.toLocaleString('en-US') ?? '—';
  }
  let total = 0, scored = 0, translated = 0;
  for (const prefix of ['xp','xr','rp','rr']) {
    const chart = data.discourse.charts[prefix + '-sent-donut'];
    const count = chart.datasets[0].data.reduce((sum, value) => sum + value, 0);
    const records = coverage?.[prefix + 'Total'] ?? count;
    summary[prefix + 'Total'] = records;
    summary[prefix + 'Scored'] = count;
    summary[prefix + 'Unscored'] = records - count;
    total += records;
    scored += count;
    const translations = coverage?.[prefix + 'Translated'] ?? 0;
    summary[prefix + 'Translated'] = translations.toLocaleString('en-US');
    translated += translations;
    chart.labels.forEach((label, index) => {
      if (prefix === 'rp') summary[prefix + label + 'Count'] = chart.datasets[0].data[index].toLocaleString('en-US');
      summary[prefix + label + 'Percent'] = count ? (chart.datasets[0].data[index] / count * 100).toFixed(1) : '0.0';
    });
  }
  summary.discourseScored = scored.toLocaleString('en-US');
  summary.discourseSample = translated
    ? `${(scored - translated).toLocaleString('en-US')} texts identified as English and ${translated.toLocaleString('en-US')} machine translations into English`
    : `${scored.toLocaleString('en-US')} texts identified as English`;
  summary.discourseTotal = total.toLocaleString('en-US');
  return summary;
}
