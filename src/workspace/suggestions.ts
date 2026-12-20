export interface Filters { q:string; year:string; source:string }
export interface IndexedRecord {
  id:number;
  title:string;
  year:number;
  source:"inside" | "outside";
  terms:string;
}
export interface Suggestion extends IndexedRecord { count:number }

export function suggestions(index: IndexedRecord[], {q,year,source}: Filters) {
  const keyword = q.trim().toLowerCase();
  if (!keyword && !year) return {titles:[], years:[]};
  const matches = index.filter(row =>
    (!source || row.source === source) &&
    String(row.year).startsWith(year) &&
    row.terms.includes(keyword)
  );
  const rank = (row: IndexedRecord) => {
    const position = row.title.toLowerCase().indexOf(keyword);
    return position === 0 ? 0 : position > 0 ? 1 : 2;
  };
  if (keyword) matches.sort((a,b) => rank(a) - rank(b));

  const years = new Map<number,Suggestion>();
  for (const row of matches) {
    const existing = years.get(row.year);
    if (existing) existing.count++;
    else years.set(row.year, {...row, count:1});
  }
  return {
    titles: keyword ? matches.slice(0,8).map(row => ({...row, count:1})) : [],
    years: year ? [...years.values()].sort((a,b) => a.year-b.year) : []
  };
}
