import { fingerprint, previewRows, type Imported } from '../lib/import-data.mjs';

const key = 'kiruna.workplace.imports.v1';
export function readSession(): Imported[] {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function clearSessionImports() {
  sessionStorage.removeItem(key);
}

export function previewSession(rows:unknown[], editId?:number) {
  const seen = new Set(readSession().filter(r=>r.id!==editId).map(fingerprint));
  return previewRows(rows,seen,editId);
}

export function changeSession(rows:unknown[], id?:number, remove=false) {
  const current = readSession();
  if (id && !current.some(row=>row.id===id)) throw new Error('Record no longer exists.');
  const {valid,duplicates,errors} = remove ? {valid:[],duplicates:0,errors:[]} : previewSession(rows,id);
  if (errors.length) throw new Error(errors[0]);
  // IDs are local to the tab and separate from the site's archive IDs.
  let next = Math.max(10000000,...current.map(row=>row.id));
  const result = id
    ? current.filter(row=>!remove || row.id!==id).map(row=>row.id===id ? {...valid[0],id} : row)
    : [...valid.map(item=>({...item,id:++next})).reverse(),...current];
  try {
    if (result.length) sessionStorage.setItem(key,JSON.stringify(result));
    else sessionStorage.removeItem(key);
  } catch {
    throw new Error('This tab has insufficient storage. Allow site storage or try a smaller file.');
  }
  return {saved:valid.length,duplicates};
}
