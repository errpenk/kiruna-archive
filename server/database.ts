import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { loadArchiveData } from '../lib/archive-data.mjs';

type Archive = Awaited<ReturnType<typeof loadArchiveData>>;
export type Collection = 'inside' | 'outside';
export interface Query { q: string; source: Collection | ''; from: number; to: number; page: number }
const PAGE_SIZE = 12;

// The catalogue is a replaceable projection of validated records. Saved research
// has its own lifecycle and is never part of a catalogue refresh.
export class ArchiveStore {
  readonly db: DatabaseSync;

  constructor(file: string, data: Archive) {
    if (file !== ':memory:') mkdirSync(dirname(file), {recursive: true});
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA busy_timeout=5000;
      PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS archive_records (
        source TEXT NOT NULL, id INTEGER NOT NULL, year INTEGER NOT NULL,
        title TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL,
        terms TEXT NOT NULL, payload TEXT NOT NULL, position INTEGER NOT NULL,
        PRIMARY KEY(source,id)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS records_year ON archive_records(year,source,id);
      CREATE TABLE IF NOT EXISTS saved_studies (
        id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, created TEXT NOT NULL,
        summary TEXT NOT NULL CHECK(json_valid(summary))
      ) STRICT;
    `);
    const insert = this.db.prepare('INSERT INTO archive_records VALUES (?,?,?,?,?,?,?,?,?)');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.exec('DELETE FROM archive_records');
      const write = (source: Collection, row: Archive['inside']['EVENTS'][number] | Archive['outside']['DOCS'][number], i: number) => {
        const category = 'cat' in row ? row.cat : row.field;
        const extra = 'cat' in row ? [row.loc, ...row.tags, ...row.stakeholders] : [row.actor,row.label];
        const terms = [row.year, row.title, row.desc, category, ...extra].join(' ').toLowerCase();
        insert.run(source, row.id, row.year, row.title, category, row.desc, terms, JSON.stringify(row), i);
      };
      data.inside.EVENTS.forEach((row,i) => write('inside', row, i));
      data.outside.DOCS.forEach((row,i) => write('outside', row, i));
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      this.db.close();
      throw error;
    }
  }

  snapshot(data: Archive): Archive {
    const read = this.db.prepare('SELECT payload FROM archive_records WHERE source=? ORDER BY position');
    const records = (source: Collection) => read.all(source).map(row => JSON.parse(String(row.payload)));
    return {
      inside: {...data.inside, EVENTS: records('inside')},
      outside: {...data.outside, DOCS: records('outside')},
      discourse: data.discourse
    };
  }

  catalog({q,source,from,to,page}: Query) {
    const conditions = "year BETWEEN ? AND ? AND (?='' OR source=?) AND instr(terms,?)>0";
    const params = [from, to, source, source, q.toLowerCase()];
    const count = this.db.prepare('SELECT count(*) AS n FROM archive_records WHERE ' + conditions).get(...params);
    const rows = this.db.prepare(`SELECT source,id,year,title,category,description FROM archive_records
      WHERE ${conditions} ORDER BY year,source,id LIMIT ? OFFSET ?`).all(...params, PAGE_SIZE, (page-1)*PAGE_SIZE);
    return { total: Number(count?.n), page, pageSize: PAGE_SIZE, rows };
  }

  save(title: string, summary: unknown) {
    const result = this.db.prepare('INSERT INTO saved_studies(title,created,summary) VALUES (?,?,?)')
      .run(title, new Date().toISOString(), JSON.stringify(summary));
    return Number(result.lastInsertRowid);
  }

  history() {
    return this.db.prepare('SELECT id,title,created,summary FROM saved_studies ORDER BY id DESC')
      .all().map(row => ({...row, summary: JSON.parse(String(row.summary))}));
  }

  remove(id: number) {
    return this.db.prepare('DELETE FROM saved_studies WHERE id=?').run(id).changes > 0;
  }
}
