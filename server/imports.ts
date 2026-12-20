import express from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { normalizeInside, normalizeOutside, type loadArchiveData } from '../lib/archive-data.mjs';

type Archive = Awaited<ReturnType<typeof loadArchiveData>>;
export interface Imported {
  id: number; title: string; year: number; latitude: number | null; longitude: number | null;
  description: string; reference: string; file: string; row: number;
}
type Input = Omit<Imported, 'id'>;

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

function fingerprint(item: Input) {
  return JSON.stringify([item.title.toLowerCase(),item.year,item.latitude,item.longitude,item.description,item.reference]);
}

export class Imports {
  constructor(private db: DatabaseSync, private base: Archive) {
    db.exec(`CREATE TABLE IF NOT EXISTS workplace_imports (
      id INTEGER PRIMARY KEY AUTOINCREMENT, fingerprint TEXT NOT NULL UNIQUE, payload TEXT NOT NULL
    ) STRICT;`);
    // Reserve a separate range for links to imports. Deleted IDs are never reused.
    const max = Math.max(1000000, ...base.inside.EVENTS.map(e=>e.id), ...base.outside.DOCS.map(e=>e.id));
    db.prepare("INSERT INTO sqlite_sequence(name,seq) SELECT 'workplace_imports',? WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name='workplace_imports')").run(max);
    db.prepare("UPDATE sqlite_sequence SET seq=max(seq,?) WHERE name='workplace_imports'").run(max);
  }

  list(): Imported[] {
    return this.db.prepare('SELECT id,payload FROM workplace_imports ORDER BY id DESC').all()
      .map(r=>({...JSON.parse(String(r.payload)),id:Number(r.id)}));
  }

  snapshot() {
    const {inside,outside,discourse} = this.base;
    const EVENTS = [...inside.EVENTS], DOCS = [...outside.DOCS];
    const RANGE = {...inside.RANGE}, FIELD_META = {...outside.FIELD_META};
    for (const item of this.list()) {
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

  save(rows: unknown[], preview: boolean, editId?: number) {
    if (!Array.isArray(rows) || !rows.length || rows.length>2000 || (editId && rows.length!==1)) throw new Error('Choose 1–2,000 records.');
    const seen = new Set(this.db.prepare('SELECT fingerprint FROM workplace_imports WHERE id<>?').all(editId ?? 0).map(r=>r.fingerprint));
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
    if (preview) return {valid,duplicates,errors};
    if (errors.length) throw new Error(errors[0]);
    const insert = this.db.prepare('INSERT INTO workplace_imports(fingerprint,payload) VALUES(?,?)');
    for (const item of valid) {
      const args = [fingerprint(item),JSON.stringify(item)];
      if (editId) {
        if (!this.db.prepare('UPDATE workplace_imports SET fingerprint=?,payload=? WHERE id=?').run(...args,editId).changes)
          throw new Error('Record no longer exists.');
      } else insert.run(...args);
    }
    return {saved:valid.length,duplicates};
  }

  router(prepare: (snapshot: Archive)=>()=>void) {
    const api = express.Router();
    api.get('/',(_req,res)=>res.json(this.list()));
    api.use((req,res,next)=>{
      const host = req.get('host') || '';
      const origin = req.get('origin');
      if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) ||
        (origin && origin !== 'http://'+host && origin !== 'https://'+host))
        return res.status(403).json({error:'Import from a local address only.'});
      next();
    });
    api.post('/preview',(req,res)=>{
      try { res.json(this.save(req.body?.rows ?? [],true)); }
      catch (e) { res.status(422).json({error:(e as Error).message}); }
    });
    api.all(['/', '/:id'],(req,res)=>{
      const id = 'id' in req.params && req.params.id !== undefined ? Number(req.params.id) : undefined;
      if (!(req.method==='POST' && id===undefined) &&
          !(['PUT','DELETE'].includes(req.method) && id && Number.isSafeInteger(id) && id>0))
        return res.sendStatus(405);
      let transaction = false;
      try {
        this.db.exec('BEGIN IMMEDIATE');
        transaction = true;
        let result;
        if (req.method==='DELETE') {
          if (!this.db.prepare('DELETE FROM workplace_imports WHERE id=?').run(id!).changes)
            throw new Error('Record no longer exists.');
          result = {deleted:1};
        } else result = this.save(req.body?.rows ?? [],false,id);
        const publish = prepare(this.snapshot());
        this.db.exec('COMMIT');
        transaction = false;
        publish();
        res.json(result);
      } catch (e) {
        if (transaction) this.db.exec('ROLLBACK');
        res.status(422).json({error:(e as Error).message});
      }
    });
    return api;
  }
}
