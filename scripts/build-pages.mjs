import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { loadArchiveData } from '../lib/archive-data.mjs';
import { routeState, withWorkspace } from '../lib/route-state.mjs';

const output = new URL('../dist/', import.meta.url);
const repository = process.env.GITHUB_REPOSITORY?.split('/')[1];
const basePath = repository && !repository.endsWith('.github.io') ? `/${repository}/` : '/';
if (!/^\/[A-Za-z0-9._/-]*$/.test(basePath)) throw new Error('Invalid Pages base path.');
const data = await loadArchiveData();
const routes = routeState('https://archive.test' + basePath, data.inside.RANGE);
const template = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
if (!template.includes('<base href="/">')) throw new Error('The main template must retain <base href="/"> for portable deployments.');
const origin = process.env.WORKSPACE_ORIGIN || undefined;
const html = withWorkspace(template,origin).replace('<base href="/">', `<base href="${basePath}">`);
await rm(output, {recursive:true,force:true});
await cp(new URL('../public/', import.meta.url), output, {recursive:true});
if (origin) for (const name of ['workplace','workspace']) {
  const directory = new URL(name+'/', output);
  await mkdir(directory, {recursive:true});
  await writeFile(new URL('index.html', directory),
    `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${origin}/workplace"><title>Workplace</title><a href="${origin}/workplace">Open Workplace</a>`);
}
const states = ['home','archive','gallery','discourse','chat'].map(page => ({page}));
for (const view of ['overview','year','calendar']) {
  if (view === 'calendar') {
    for (let year=data.inside.RANGE.start;year<=data.inside.RANGE.end;year+=data.inside.RANGE.calendarYears) states.push({page:'timeline2',source:'inside',view,year});
  } else states.push({page:'timeline2',source:'inside',view});
}
for (const view of ['overview','cards']) states.push({page:'timeline2',source:'outside',view});
for (const panel of ['xpost','xreply','rpost','rreply']) states.push({page:'discourse',panel});
for (const event of data.inside.EVENTS) {
  states.push({page:'archive',event:event.id},{page:'gallery',source:'inside',item:event.id});
}
for (const doc of data.outside.DOCS) states.push({page:'gallery',source:'outside',item:doc.id});
const paths = new Set(states.map(state => new URL(routes.format(state), 'https://archive.test').pathname.slice(basePath.length)));
// Legacy module entry links resolve to the canonical route in routes.js.
for (const path of ['time','time/inside','time/outside','discourse']) paths.add(path);
for (const path of paths) {
  const directory = new URL(path ? path.replace(/\/$/,'') + '/' : './', output);
  await mkdir(directory, {recursive:true});
  await writeFile(new URL('index.html', directory), html);
}
await writeFile(new URL('404.html', output), html);
console.log(`Built Pages at ${basePath}: ${paths.size} direct-entry routes.`);
