import express from 'express';
import type { ArchiveStore } from './database.js';

export function workspace(store: ArchiveStore, worker: string, imports?: express.Router) {
  const api = express.Router();
  const endpoint = worker.replace(/\/+$/, '');
  api.use((req,res,next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET' && req.get('X-Kiruna-Workspace') !== '1') {
      return res.status(403).json({error: 'Use the workspace to submit changes.'});
    }
    next();
  });

  if (imports) api.use('/imports', imports);
  else api.get('/imports', (_req,res)=>res.json(null));
  api.get('/suggestions', (_req,res) => res.json(store.suggestionIndex()));

  api.get('/records', (req,res) => {
    const {q='', source='', year, page='1'} = req.query;
    // Keep range queries working for older clients.
    const from = year ?? req.query.from ?? '1800';
    const to = year ?? req.query.to ?? '2199';
    if ((year !== undefined && (req.query.from !== undefined || req.query.to !== undefined)) ||
        typeof q !== 'string' || q.length > 200 ||
        (source !== 'inside' && source !== 'outside' && source !== '') ||
        ![from,to,page].every(n => typeof n === 'string' && /^\d{1,7}$/.test(n)) ||
        +from < 1800 || +to > 2199 || +from > +to || +page < 1) {
      return res.status(400).json({error: 'Use a valid collection, years from 1800 to 2199 and a positive page number.'});
    }
    res.json(store.catalog({q: q.trim(), source, from: +from, to: +to, page: +page}));
  });

  api.get('/status', async (_req,res) => {
    let research = false;
    if (endpoint) {
      try {
        const response = await fetch(endpoint + '/health', {signal: AbortSignal.timeout(2000), redirect:'error'});
        research = response.ok && (await response.json()).ok === true;
      } catch { /* Standard mode also works without the worker. */ }
    }
    res.json({research});
  });

  let busy = false;
  api.post('/analyze', express.raw({type:'application/octet-stream', limit:'2mb', inflate:false}), async (req,res) => {
    const {fmt} = req.query;
    // Keep column names out of public access logs. Older clients may send a
    // column in the query string. A legacy title can never trigger a save.
    let column = req.query.column ?? '';
    try {
      const encoded = req.get('X-Kiruna-Column');
      if (encoded !== undefined) column = decodeURIComponent(encoded);
    } catch { return res.status(400).json({error:'Invalid text column.'}); }
    if (!endpoint) return res.status(503).json({error:'Analysis is offline.'});
    if ((fmt !== 'csv' && fmt !== 'xlsx') || typeof column !== 'string' || column.length > 160 ||
        !Buffer.isBuffer(req.body) || !req.body.length) {
      return res.status(400).json({error:'Upload a CSV or XLSX file up to 2 MiB.'});
    }
    if (busy) return res.status(429).json({error:'Another file is being analyzed. Try again shortly.'});
    busy = true;
    const controller = new AbortController();
    const idle = setTimeout(()=>controller.abort(), 90000);
    res.once('close',()=>controller.abort());
    try {
      const response = await fetch(endpoint + '/analyze?' + new URLSearchParams({fmt,column,stream:"true"}), {
        method:'POST', headers:{'content-type':'application/octet-stream'}, body:new Uint8Array(req.body),
        redirect:'error', signal:controller.signal
      });
      if (!response.ok || !response.body) {
        const result = await response.json();
        return res.status(422).json({error: typeof result.detail === 'string' ? result.detail : 'Check the file and column.'});
      }
      res.type('json');
      const reader = response.body.getReader();
      while (true) {
        const {done,value} = await reader.read();
        if (done) break;
        idle.refresh();
        res.write(value);
      }
      res.end();
    } catch (error) {
      if (res.headersSent || res.destroyed) return res.destroy();
      console.error('Analysis unavailable', error instanceof Error ? error.name : 'unknown');
      res.status(503).json({error:'Analysis unavailable. Check the research service or try a smaller file.'});
    } finally { clearTimeout(idle); busy = false; }
  });
  return api;
}
