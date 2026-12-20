import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { loadArchiveData } from '../lib/archive-data.mjs';

type Archive = Awaited<ReturnType<typeof loadArchiveData>>;
export type Collection = 'inside' | 'outside';
export interface Query { q: string; source: Collection | ''; from: number; to: number; page: number }
const PAGE_SIZE = 12;

// Keep the initial records and the editable imports separate. Only a new
// database needs the JSON seed. Pre-migration databases keep their records.
export class ArchiveStore {
  readonly db: DatabaseSync;

  static async open(file:string, seed:()=>Promise<Archive> = loadArchiveData) {
    const store = new ArchiveStore(file);
    try {
      if (!store.initialized()) store.initialize(await seed());
      return store;
    } catch (error) {
      store.db.close();
      throw error;
    }
  }

  constructor(file: string, data?: Archive) {
    if (file !== ':memory:') mkdirSync(dirname(file), {recursive: true});
    this.db = new DatabaseSync(file);
    try {
      // SQLite lower() only folds ASCII. Keep Unicode search consistent with Chat.
      this.db.function('fold', {deterministic:true}, value=>String(value).toLowerCase());
      this.db.exec(`
        PRAGMA busy_timeout=5000;
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS archive_state (
          id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL,
          range_json TEXT NOT NULL, fields_json TEXT NOT NULL, discourse_json TEXT NOT NULL
        ) STRICT;
        CREATE TABLE IF NOT EXISTS archive_records (
          source TEXT NOT NULL, id INTEGER NOT NULL, year INTEGER NOT NULL,
          title TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL,
          terms TEXT NOT NULL, payload TEXT NOT NULL, position INTEGER NOT NULL,
          PRIMARY KEY(source,id)
        ) STRICT;
        CREATE INDEX IF NOT EXISTS records_year ON archive_records(year,source,id);
        CREATE TRIGGER IF NOT EXISTS update_record_payload AFTER UPDATE OF payload ON archive_records
        BEGIN
          UPDATE archive_records SET title=new.payload->>'title', description=new.payload->>'desc',
            year=new.payload->>'year', category=coalesce(new.payload->>'cat',new.payload->>'field')
            WHERE source=new.source AND id=new.id;
        END;
        CREATE TEMP VIEW originals AS
          SELECT source,id,year,title,category,description,
            fold(concat_ws(' ',year,title,description,category,payload->>'loc',payload->>'actor',
              payload->>'label',payload->>'tags',payload->>'stakeholders')) AS terms
          FROM archive_records;
        CREATE TEMP VIEW catalogue AS SELECT * FROM originals;
      `);
      if (data && !this.initialized()) this.initialize(data);
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  private initialized() {
    const state = this.db.prepare('SELECT version FROM archive_state WHERE id=1').get();
    if (state && state.version !== 1) throw new Error('Unsupported archive database version.');
    return !!state;
  }

  private initialize(data: Archive) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      // Another process may have initialized the database while JSON was loading.
      if (!this.initialized()) {
        if (!this.db.prepare('SELECT 1 FROM archive_records LIMIT 1').get()) this.seedRecords(data);
        this.db.prepare('INSERT INTO archive_state VALUES (1,1,?,?,?)').run(
          JSON.stringify(data.inside.RANGE), JSON.stringify(data.outside.FIELD_META), JSON.stringify(data.discourse));
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private seedRecords(data:Archive) {
    const insert = this.db.prepare('INSERT INTO archive_records VALUES (?,?,?,?,?,?,?,?,?)');
    const write = (source: Collection, row: Archive['inside']['EVENTS'][number] | Archive['outside']['DOCS'][number], i: number) => {
      const category = 'cat' in row ? row.cat : row.field;
      const extra = 'cat' in row ? [row.loc, ...row.tags, ...row.stakeholders] : [row.actor,row.label];
      const terms = [row.year, row.title, row.desc, category, ...extra].join(' ').toLowerCase();
      insert.run(source, row.id, row.year, row.title, category, row.desc, terms, JSON.stringify(row), i);
    };
    data.inside.EVENTS.forEach((row,i) => write('inside', row, i));
    data.outside.DOCS.forEach((row,i) => write('outside', row, i));
  }

  snapshot(): Archive {
    const state = this.db.prepare('SELECT * FROM archive_state WHERE id=1').get();
    if (!state) throw new Error('Archive is not initialized.');
    const read = this.db.prepare('SELECT id,year,category,title,description,payload FROM archive_records WHERE source=? ORDER BY position');
    const records = (source: Collection) => read.all(source).map(row => ({
      ...JSON.parse(String(row.payload)), id:row.id, year:row.year, title:row.title, desc:row.description,
      [source==='inside'?'cat':'field']:row.category
    }));
    return {
      inside: {RANGE:JSON.parse(String(state.range_json)), EVENTS:records('inside')},
      outside: {FIELD_META:JSON.parse(String(state.fields_json)), DOCS:records('outside')},
      discourse: JSON.parse(String(state.discourse_json))
    };
  }

  // The view follows committed imports, edits and deletes without copying data.
  includeImports() {
    this.db.exec(`
      DROP VIEW temp.catalogue;
      CREATE TEMP VIEW catalogue AS
      SELECT * FROM originals
      UNION ALL
      SELECT CASE WHEN payload->>'latitude' IS NULL THEN 'outside' ELSE 'inside' END,
        id, payload->>'year', payload->>'title', 'imported', payload->>'description',
        fold(concat_ws(' ',payload->>'title',payload->>'year',payload->>'description',payload->>'reference',payload->>'file'))
      FROM workplace_imports;
    `);
  }

  // Share the catalogue's indexed text so suggestions can match places,
  // actors and tags across all pages without sending individual keystrokes.
  suggestionIndex() {
    return this.db.prepare(`SELECT source,id,year,title,terms FROM catalogue
      ORDER BY year,source,id`).all();
  }

  catalog({q,source,from,to,page}: Query) {
    const conditions = "year BETWEEN ? AND ? AND (?='' OR source=?) AND instr(terms,?)>0";
    const params = [from, to, source, source, q.toLowerCase()];
    const count = this.db.prepare('SELECT count(*) AS n FROM catalogue WHERE ' + conditions).get(...params);
    const rows = this.db.prepare(`SELECT source,id,year,title,category,description FROM catalogue
      WHERE ${conditions} ORDER BY year,source,id LIMIT ? OFFSET ?`).all(...params, PAGE_SIZE, (page-1)*PAGE_SIZE);
    return { total: Number(count?.n), page, pageSize: PAGE_SIZE, rows };
  }
}
