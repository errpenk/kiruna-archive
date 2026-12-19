import express from 'express';
import type { ArchiveStore } from './database.js';

export function workspace(store: ArchiveStore, worker: string) {
  const api = express.Router();
  const endpoint = worker.replace(/\/+$/, '');
  api.use((req,res,next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET' && req.get('X-Kiruna-Workspace') !== '1') {
      return res.status(403).json({error: 'Use the local workspace to submit changes.'});
    }
    next();
  });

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

  api.get('/studies', (_req,res) => res.json(store.history()));
  api.delete('/studies/:id', (req,res) => {
    if (!/^\d{1,15}$/.test(req.params.id) || !store.remove(Number(req.params.id))) {
      return res.status(404).json({error: 'Study not found.'});
    }
    res.json({ok:true});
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
    const {fmt,column='',title=''} = req.query;
    if (!endpoint) return res.status(503).json({error:'Start the research profile to analyze files.'});
    if ((fmt !== 'csv' && fmt !== 'xlsx') || typeof column !== 'string' || column.length > 160 ||
        typeof title !== 'string' || title.length > 100 || !Buffer.isBuffer(req.body) || !req.body.length) {
      return res.status(400).json({error:'Upload a CSV or XLSX file up to 2 MiB.'});
    }
    if (busy) return res.status(429).json({error:'Another file is being analyzed. Try again shortly.'});
    busy = true;
    try {
      const response = await fetch(endpoint + '/analyze?' + new URLSearchParams({fmt,column}), {
        method:'POST', headers:{'content-type':'application/octet-stream'}, body:new Uint8Array(req.body),
        redirect:'error', signal: AbortSignal.timeout(90000)
      });
      const result = await response.json();
      if (!response.ok) return res.status(422).json({error: typeof result.detail === 'string' ? result.detail : 'Check the file and column.'});
      if (column && title.trim() && result.summary) result.id = store.save(title.trim(),result.summary);
      res.json(result);
    } catch (error) {
      console.error('Analysis unavailable', error instanceof Error ? error.name : 'unknown');
      res.status(503).json({error:'Analysis unavailable. Check the research service or try a smaller file.'});
    } finally { busy = false; }
  });
  return api;
}
