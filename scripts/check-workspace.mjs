// Exercise a running installation using only synthetic spreadsheet rows.
import assert from 'node:assert/strict';

const base = new URL(process.argv[2] || 'http://127.0.0.1:3000');
const get = path => fetch(new URL(path,base));
assert.match(await (await get('/')).text(), /href="\/workplace"/);
assert.equal((await get('/workplace')).status,200);
assert.equal(new URL((await get('/workspace')).url).pathname,'/workplace');
assert.ok(Array.isArray(await (await get('/api/workspace/imports')).json()));
assert.deepEqual(await (await get('/api/workspace/status')).json(),{research:true});
const index = await (await get('/api/workspace/suggestions')).json();
const catalogue = await (await get('/api/workspace/records')).json();
assert.equal(index.length, catalogue.total);
assert.ok(index.every(item => item.terms.includes(item.title.toLowerCase())));
const headers = {'Content-Type':'application/octet-stream','X-Kiruna-Workspace':'1'};
const body = 'id,text\n1,I love the beautiful new library in Kiruna.\n2,I am sad about moving away from home.';
async function upload(extraHeaders, legacy=''){
  const url = new URL('/api/workspace/analyze?fmt=csv'+legacy, base);
  const response = await fetch(url,{method:'POST', headers:{...headers,...extraHeaders}, body});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  return response.json();
}
assert.deepEqual((await upload({})).textColumns,['text']);
const report = await upload({'X-Kiruna-Column':'text'});
assert.equal(report.rows.length,2);
assert.equal(report.summary.total,2);
assert.equal(report.id,undefined);
assert.deepEqual(await upload({},'&column=text&title=legacy'),report);
assert.equal((await get('/api/workspace/studies')).status,404);
console.log('Workplace returned two rows without saving a study.');
