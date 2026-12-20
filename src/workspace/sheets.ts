import { parse } from 'csv-parse/browser/esm/sync';
import readXlsxFile from 'read-excel-file';

export const fields = {
  title:['Name','Title','名称','名字','标题','姓名'],
  year:['Year','年份','年'],
  latitude:['Latitude','Lat','纬度'],
  longitude:['Longitude','Lng','Lon','Long','经度'],
  description:['Description','Text','Content','Body','描述','内容','正文'],
  reference:['Source','Reference','URL','来源','链接']
};
export type Key = keyof typeof fields;
export const keys = Object.keys(fields) as Key[];
export interface Sheet {
  file:string; headers:string[]; rows:string[][]; mapping:Record<Key,number>;
}
export async function readTable(file: File) {
  let data: unknown[][];
  if (/\.xlsx$/i.test(file.name)) {
    data = await readXlsxFile(file,{trim:false});
  } else if (/\.csv$/i.test(file.name)) {
    const text = await file.text();
    const header = text.split(/[\r\n]/,1)[0];
    const delimiter = [',',';','\t'].sort((a,b)=>header.split(b).length-header.split(a).length)[0];
    data = parse(text,{bom:true,delimiter,skip_empty_lines:false,relax_column_count:true});
  } else throw new Error('Choose a CSV or XLSX file.');
  return data.map(row=>row.map(cell=>cell instanceof Date ? cell.toISOString() : String(cell??'')));
}

export async function sheet(file: File):Promise<Sheet> {
  const [headers,...rows] = (await readTable(file)).map(row=>row.map(cell=>cell.trim()));
  if (!headers?.length || headers.length>100 || !rows.length || !headers.every(Boolean) ||
      new Set(headers).size!==headers.length || rows.some(row=>row.length>headers.length))
    throw new Error('Use 1–100 distinct, named columns and at least one data row.');
  const mapping = {} as Record<Key,number>;
  for (const key of keys) mapping[key]=headers.findIndex(h=>fields[key].some(name=>name.toLowerCase()===h.toLowerCase()));
  return {file:file.name,headers,rows,mapping};
}
export function collect(sheets:Sheet[]) {
  return sheets.flatMap(({file,headers,rows,mapping})=>{
    if (mapping.title<0 || mapping.year<0) throw new Error(file+' — Select Name and Year columns.');
    const assigned = keys.map(k=>mapping[k]).filter(i=>i>=0);
    if (new Set(assigned).size!==assigned.length) throw new Error(file+' — Use a different column for each field.');
    return rows.flatMap((cells,i)=>cells.some(Boolean) ? [{file,row:i+2,
      ...Object.fromEntries(keys.map(k=>[k,headers[mapping[k]] ? cells[mapping[k]]??'' : '']))}] : []);
  });
}
