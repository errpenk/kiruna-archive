// Contract shared by the Express adapter and the browser search module.
export interface Entry {
  heading: string; text: string; pageId: string; sectionId: string; locationLabel: string;
  imported?: boolean; dataset?: string; sourceType?: string; year?: number; docIdx?: number; eventId?: number; dataKind?: string; measure?: string;
}
export interface Locator extends Partial<Entry> {
  type?: string; matchText?: string; query?: string; highlightText?: string; queryTokens?: string[];
}
export interface Source {
  title: string; url: string; domain: string; snippet: string;
  kind?: string; sourceType?: string; locationLabel?: string; locator?: Locator | null;
  pageId?: string; sectionId?: string; heading?: string; answerText?: string;
}
export interface Chunk extends Entry { headingTokens: Set<string>; bodyTokens: Set<string> }
// Shared by the static chat and the server; no network or model is needed.
const STOPWORDS = new Set(('about after again also amid among been being before between both city from have into just more most only over same such than that their them then there these they this through very what when where which while with would your happened happen tell show find look inside index html content question answer please how why does did was were are can could many much the and for who explain give know ' +
  'che chi come dove quando qual quale quali per con sono una uno gli vorrei mostra dimmi trova spiega ' +
  'perche cosa cos quanto quanta quanti quante nel nella del della delle degli sul sulla stata stato successo').split(' '));
const CONTEXT_TOKENS = new Set(['kiruna', 'kirunavaara', 'lkab', 'norrbotten', 'sweden', 'swedish']);
const ITALIAN_ALIASES = {
  spostamento:'relocation', trasferimento:'relocation', trasloco:'relocation',
  sposta:'relocation', spostata:'relocation', spostato:'relocation', trasferita:'relocation', trasferito:'relocation',
  chiesa:'church', miniera:'mining', miniere:'mining', patrimonio:'heritage',
  risposte:'reply', commenti:'reply', sentimento:'sentiment', dati:'data',
  traduzioni:'translation', tradotti:'translation', tradotte:'translation',
  residenti:'resident', cittadini:'resident', sondaggio:'survey', indagine:'survey', risultati:'result',
  popolazione:'resident', abitanti:'resident', bilancio:'budget', costo:'cost', costa:'cost'
};
const ALIASES: Record<string,string> = {
  raddit:'reddit', redddit:'reddit', redit:'reddit', subreddits:'subreddit',
  twiter:'twitter', tweets:'twitter', tweet:'twitter', xcom:'twitter',
  discource:'discourse', discussion:'discourse', discussions:'discourse',
  dataset:'data', datasets:'data', statistic:'data', statistics:'data', stats:'data', records:'data',
  replies:'reply', replys:'reply', posts:'post', keywords:'keyword',
  translated:'translation', translations:'translation', scoring:'scored',
  mines:'mining', mine:'mining', move:'relocation', relocation:'relocation', relocated:'relocation', moving:'relocation', moved:'relocation',
  surveys:'survey', results:'result', inhabitants:'resident', residents:'resident', buildings:'building', likes:'like', years:'year',
  ...ITALIAN_ALIASES
};

// Short questions often contain only one Italian topic word and a place name.
const ITALIAN_WORDS = new Set(('che chi dove quando qual quale quali quanto quanta quanti quante perche cosa cos ' +
  'senza sono sei siamo voglio vorrei mostra dimmi trova spiega recenti ultimi ultime relazione discorso mappa tempo fuori archivio meteo domani').split(' ').concat(Object.keys(ITALIAN_ALIASES)));

export function localizeForQuestion(question: string, messages: {zh: string; en: string; it?: string}) {
  const text = String(question || '').toLowerCase();
  if (/[\u3400-\u9fff]/.test(text)) return messages.zh || messages.en;
  const words = text.split(/[^a-z]+/);
  const italian = /[àèéìòù]/.test(text) || words.some(word => ITALIAN_WORDS.has(word)) ||
    (text.match(/\b(il|lo|la|gli|le|un|uno|una|come|per|con|di|del|della)\b/g) || []).length >= 2;
  return (italian && messages.it) || messages.en;
}

// shortcut: topic mappings cover common archive questions, extend them for new languages/topics.
const TOPICS: [RegExp,string][] = [
  [/基律纳|基鲁纳|基律納/g, 'kiruna'], [/瑞典/g, 'sweden'],
  [/搬迁|搬遷|迁移|遷移|搬家|迁城|搬(?=[到走离去的了吗呢？?]|$)/g, 'relocation'], [/教堂/g, 'church'],
  [/市政厅|市政廳/g, 'city hall'], [/采矿|採礦|矿山|礦山|矿业|礦業/g, 'mining'],
  [/铁矿|鐵礦/g, 'iron ore'], [/铁路|鐵路/g, 'railway'],
  [/萨米|薩米|原住民/g, 'sami'], [/遗产|遺產/g, 'heritage'],
  [/地面沉降|沉降|塌陷/g, 'subsidence'], [/变形|變形/g, 'deformation'],
  [/旅游|旅遊/g, 'tourism'], [/航天|太空/g, 'space'], [/罢工|罷工/g, 'strike'],
  [/调查|調查|问卷|問卷/g, 'survey'], [/结果|結果/g, 'result'], [/人口|居民|市民/g, 'resident'], [/预算|預算/g, 'budget'], [/成本|费用|費用/g, 'cost'],
  [/评论|評論|回复|回覆/g, 'reply'], [/帖子|贴文|貼文/g, 'post'],
  [/情绪|情緒|情感/g, 'sentiment'], [/负面|負面|消极/g, 'negative'],
  [/正面|积极|積極/g, 'positive'], [/中性|中立/g, 'neutral'],
  [/关键词|關鍵詞/g, 'keyword'], [/数据|數據|统计|統計|记录|記錄/g, 'data'],
  [/翻译|翻譯|译文|譯文/g, 'translation'], [/评分|評分|打分/g, 'scored'],
  [/推特/g, 'twitter'], [/点赞|點讚/g, 'like']
];

export function tokenize(value: string) {
  let text = String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  for (const [pattern, replacement] of TOPICS) text = text.replace(pattern, ` ${replacement} `);
  return text.replace(/\bx\b/g, 'twitter').split(/[^a-z0-9]+/)
    .map(token => ALIASES[token] || token)
    .filter(token => token.length > 2 && !STOPWORDS.has(token));
}

export function extractQuestionYears(value: string) {
  return [...new Set(Array.from(String(value || '').matchAll(/(?:^|[^\d])((?:18|19|20|21)\d{2})(?!\d)/g), match => Number(match[1])))];
}

export function createArchiveIndex(entries: Entry[]) {
  return entries.map(entry => ({
    ...entry,
    headingTokens: new Set(tokenize(entry.heading)),
    bodyTokens: new Set(tokenize(entry.text))
  }));
}

// Distinguish public attitudes from counts, schedules and the mechanics of moving.
export function asksResidentViews(question: string) {
  const tokens = tokenize(question);
  return tokens.includes("resident") &&
    /\b(vedono|pensano|opinioni?|percepiscono|sentono|reazioni|views?|feel|think|perceive|opinions?|attitudes?|perceptions?|react|support)\b|看法|看待|怎么看|怎麼看|感受|态度|態度|支持|反应|反應/i.test(question);
}

export function searchArchiveIndex(question: string, index: Chunk[], limit = 6, options: {allowFallback?: boolean} = {}) {
  const years = extractQuestionYears(question);
  const tokens = [...new Set(tokenize(question))].filter(token => !/^\d{4}$/.test(token));
  const specific = tokens.filter(token => !CONTEXT_TOKENS.has(token));
  // Unmapped Chinese topics must not collapse into a generic match for "Kiruna".
  const unknownChinese = String(question).replace(/基律纳|基鲁纳|基律納|瑞典|请问|请|介绍|一下|什么|哪里|在哪|位于|关于|告诉我|我想了解|是/g, '');
  const literal=unknownChinese.trim().replace(/[?？。]+$/, '').toLowerCase();
  if (!specific.length && !years.length && (/[\u3400-\u9fff]/.test(unknownChinese) || !tokens.length) && literal) {
    return index.filter(e=>e.imported && (e.heading+' '+e.text).toLowerCase().includes(literal))
      .slice(0,limit).map(entry=>({...entry,score:30}));
  }
  const query = specific.length ? specific : tokens;
  if (!query.length && !years.length) return [];
  const weights = new Map(query.map(token => [token,
    1 + Math.log(1 + index.length / (1 + index.filter(item => item.headingTokens.has(token) || item.bodyTokens.has(token)).length))
  ]));
  const platforms = ['reddit', 'twitter'].filter(token => query.includes(token));
  const recordTypes = ['post', 'reply'].filter(token => query.includes(token));
  const discourseIntent = query.some(token => ['reddit','twitter','reply','post','sentiment','keyword','data','discourse','subreddit','vader','translation'].includes(token));
  const residentViews = !discourseIntent && asksResidentViews(question) && (query.includes('relocation') || query.includes('survey') || tokens.includes('kiruna'));
  const wantsSurvey = !discourseIntent && (residentViews || query.includes('survey'));
  const wantsCount = /how many|number of|多少|数量|數量|quanti|quante/i.test(question);
  const wantsDate = /\b(when|date|quando|data in cui)\b|什么时候|何时|哪年|哪天|几月|日期/i.test(question);
  // A budget is context for cost questions, but is not evidence of final spending.
  const asksRelocationCost = !discourseIntent && query.includes('relocation') && query.includes('cost');
  const hits = index.map(entry => {
    if (years.length && !years.some(year => extractQuestionYears(entry.heading + ' ' + entry.text).includes(year))) return null;
    if (!query.length && entry.year && !years.includes(Number(entry.year))) return null;
    if (entry.dataset) {
      const dataset = tokenize(entry.dataset);
      if (platforms.length === 1 && !dataset.includes(platforms[0])) return null;
      if (recordTypes.length === 1 && !dataset.includes(recordTypes[0])) return null;
    }
    const matched = query.filter(token => entry.headingTokens.has(token) || entry.bodyTokens.has(token) ||
      (asksRelocationCost && token === 'cost' && entry.bodyTokens.has('budget')));
    // A survey report may describe community priorities without repeating "residents" or "relocation".
    const survey = wantsSurvey && (entry.headingTokens.has('survey') || entry.bodyTokens.has('survey'));
    const findings = survey && /\b(compilation|results?|findings|priorities|identified|responses)\b/i.test(entry.heading+' '+entry.text);
    const communitySurvey = survey && /\b(residents?|citizens?|public|community|inhabitants?)\b/i.test(entry.text);
    const related = residentViews ? communitySurvey : survey && (query.includes('result') || query.length===1);
    const minimum = options.allowFallback ? 1 : Math.min(2, query.length);
    if (!related && (matched.length < minimum || (query.length && matched.length / query.length < .5))) return null;
    let score = years.length ? 18 : 0;
    for (const token of matched) {
      score += (entry.headingTokens.has(token) ? 6 : 3) * weights.get(token)!;
    }
    if (query.length && matched.length === query.length) score += 12;
    if (related) {
      // Use the survey's role, not the incidental wording of the question, to order these records.
      if (residentViews) score = years.length ? 18 : 0;
      score += 40;
      if (findings && !wantsDate) score += 30;
      if (entry.headingTokens.has('survey') && findings) score += 15;
    }
    if (!specific.length && !years.length && entry.sectionId === 'home-hero') score += 24;
    if (entry.heading.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === tokenize(question).join(' ')) score += 20;
    if (years.includes(Number(entry.year))) score += 12;
    if (entry.sectionId === 'digital-discourse-target' && !platforms.length && !recordTypes.length &&
        (query.includes('translation') || (wantsCount && query.includes('vader')))) score += 24;
    if (wantsCount && entry.dataKind === 'chart' && entry.measure === 'count') score += 12;
    // When a study and the actual event both match, prefer the completed milestone for dates.
    if (wantsDate && entry.dataKind === 'milestone' && matched.length === query.length) score += 8;
    if (entry.pageId === 'page-discourse' && !discourseIntent) score *= .45;
    return {...entry, score};
  }).filter(hit => hit !== null).sort((a, b) => b.score - a.score);
  const seen = new Set();
  return hits.filter(hit => {
    const key = [hit.pageId, hit.sourceType, hit.eventId, hit.docIdx, hit.sectionId || hit.heading].join(':');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, limit);
}

export function selectArchiveExcerpt(question: string, text: string, maxLength = 420) {
  const tokens = [...new Set(tokenize(question))];
  const sentences = String(text || '').replace(/\s+/g, ' ').trim().replace(/([.!?])\s+(?=[A-Z0-9])/g, '$1\n').split('\n');
  const ranked = sentences.map((sentence, index) => {
    const words = new Set(tokenize(sentence));
    return {sentence, index, score: tokens.filter(token => words.has(token)).length};
  }).sort((a, b) => b.score - a.score || a.index - b.index);
  const chosen = ranked.slice(0, 1);
  if (ranked[1]?.score > 0 && ranked[0].sentence.length + ranked[1].sentence.length < maxLength) chosen.push(ranked[1]);
  const selected = chosen.sort((a, b) => a.index - b.index).map(item => item.sentence).join(' ');
  if (selected.length <= maxLength) return selected;
  const end = selected.lastIndexOf(' ', maxLength);
  return selected.slice(0, end > maxLength / 2 ? end : maxLength) + '…';
}

export function archiveSourceFromHit(hit: Entry): Source {
  return {
    kind: 'archive', sourceType: hit.sourceType || 'text', title: hit.heading,
    domain: 'Kiruna Archive', url: '', snippet: hit.text.slice(0, 220),
    locationLabel: hit.locationLabel,
    locator: {
      type: hit.sourceType || 'text', pageId: hit.pageId, sectionId: hit.sectionId,
      imported: hit.imported, eventId: hit.eventId, docIdx: hit.docIdx, year: hit.year,
      heading: hit.heading, query: hit.text, matchText: hit.text,
      highlightText: hit.text.slice(0, 120), queryTokens: [...new Set(tokenize(hit.heading))]
    }
  };
}

export function isLocatableArchiveSource(source: Source) {
  const locator = source?.locator;
  if (source?.url || !locator || !['page-home', 'page-archive', 'page-timeline2', 'page-discourse'].includes(locator.pageId || '')) return false;
  if (locator.type === 'event') return Number.isSafeInteger(locator.eventId) && Number(locator.eventId) > 0;
  if (locator.type === 'outside-doc') return Number.isSafeInteger(locator.docIdx) && Number(locator.docIdx) > 0;
  return locator.type === 'text' && Boolean(locator.sectionId || locator.heading || locator.matchText);
}

export function archiveExcerpts(question: string, sources: Source[]) {
  return sources.slice(0, 3).map((source, index) =>
    `[${index + 1}] ${source.title}: ${selectArchiveExcerpt(question, source.answerText || source.locator?.matchText || source.snippet)}`
  ).join('\n\n');
}
