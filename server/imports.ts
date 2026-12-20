import express from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { previewRows, fingerprint, withImports, type Imported } from '../lib/import-data.mjs';
import type { loadArchiveData } from '../lib/archive-data.mjs';

type Archive = Awaited<ReturnType<typeof loadArchiveData>>;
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
    return withImports(this.base,this.list());
  }

  save(rows: unknown[], preview: boolean, editId?: number) {
    const seen = new Set(this.db.prepare('SELECT fingerprint FROM workplace_imports WHERE id<>?').all(editId ?? 0).map(r=>r.fingerprint));
    const {valid,duplicates,errors} = previewRows(rows,seen,editId);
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
