// One command for the standalone Node + Python edition and Railway.
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const root = new URL('../research/', import.meta.url);
const python = fileURLToPath(new URL(process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python', root));
if (process.argv.includes('--prepare-model')) {
  execFileSync(python, ['-B', '-m', 'text_analysis_toolkit.prepare_model', '.venv/m2m100'], {cwd:root, stdio:'inherit'});
}
const port = process.env.RESEARCH_PORT || '8000';
process.env.RESEARCH_URL = `http://127.0.0.1:${port}`;
process.env.ARCHIVE_BIND_HOST ??= '127.0.0.1';
const worker = spawn(python, ['-B', '-m', 'uvicorn', 'app:app', '--host', '127.0.0.1', '--port', port, '--no-access-log'],
  {cwd:root, stdio:'inherit', env:{PATH:process.env.PATH, SYSTEMROOT:process.env.SYSTEMROOT}});
worker.on('error', () => {
  console.error('Cannot start Python. Install research/requirements.txt in research/.venv.');
  process.exit(1);
});
worker.on('exit', code => process.exit(code || 1));
process.on('exit', () => worker.kill());
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => process.exit(0));

for (let i=0; i<100; i++) {
  await delay(200);
  const ready = await fetch(process.env.RESEARCH_URL + '/health', {signal:AbortSignal.timeout(1000)})
    .then(async r=>r.ok && (await r.json()).ok === true).catch(()=>false);
  if (ready) break;
  if (i===99) throw new Error('Analysis service did not start.');
}
await import('../server.js');
