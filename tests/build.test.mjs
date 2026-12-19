import { test } from 'node:test';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Vite builds six module entries and defers the chart bundle until requested', async () => {
  for (const view of ['archive', 'chat', 'discourse', 'gallery', 'timeline', 'outside-map']) {
    const page = ['timeline', 'outside-map'].includes(view) ? view : 'index';
    const html = await readFile(new URL(`../public/${page}.html`, import.meta.url), 'utf8');
    const filename = `js/generated/${view}.js`;
    const tag = html.split('<script').find(part => part.split('>')[0].includes(filename));
    assert.ok(tag, filename);
    const code = await readFile(new URL('../public/' + filename, import.meta.url), 'utf8');
    assert.ok(code.trim(), filename);
    assert.match(tag, /type="module"/);
    if (view === 'chat') assert.match(code, /chat-page-input/);
    const imports = [...code.matchAll(/from\s*["'](\.\/assets\/[^"']+\.js)["']/g)];
    if (view === 'discourse') {
      assert.doesNotMatch(html, /chart\.umd|chart-plugin\.js|chart-lightbox\.js|archive-index\.js/);
      const chartPath = code.match(/import\(["'`](\.\/assets\/charts-[\w-]+\.js)["'`]\)/)?.[1];
      assert.ok(chartPath, 'Charts load on demand');
      const charts = await readFile(new URL('../public/js/generated/' + chartPath, import.meta.url), 'utf8');
      assert.match(charts, /donutCentre/);
      assert.match(charts, /xp-sent-donut/);
    }
    assert.ok(imports.length, 'Shared Vue runtime for ' + view);
    for (const [,chunk] of imports) assert.ok((await readFile(new URL('../public/js/generated/' + chunk, import.meta.url))).length);
  }
});

test('all pages load compiled assets without inline JavaScript or the runtime template compiler', async () => {
  for (const name of ['index', 'timeline', 'outside-map']) {
    const html = await readFile(new URL('../public/' + name + '.html', import.meta.url), 'utf8');
    assert.doesNotMatch(html, /<script\b(?![^>]*\bsrc=)|\son(?:click|keydown|mouseover|mouseout)=|vue\.global|<template\b/i);
    for (const [,file] of html.matchAll(/<script[^>]+src="\.\/(js\/[^"]+)"/g)) {
      assert.ok((await readFile(new URL('../public/' + file, import.meta.url))).length, file);
    }
  }
});

test('archive entry only requests the opening video and animation on a fresh visit', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /<video[^>]+\ssrc=|<script[^>]+\/intro\.js|How the records were counted/);
  const loader = await readFile(new URL('../public/js/generated/loading.js', import.meta.url), 'utf8');
  const origin = 'https://archive.test';
  for (const [type, referrer, play] of [
    ['navigate', '', true],
    ['navigate', 'https://external.test/workspace', true],
    ['navigate', origin + '/workspace', false],
    ['navigate', origin + '/workspace/?tab=1', false],
    ['back_forward', '', false],
    ['reload', '', false]
  ]) {
    const video = {dataset:{src:'intro.mov'}};
    const requests = [];
    let removed = false;
    const document = {
      referrer, getElementById:()=>({remove(){removed=true;}}), querySelector:()=>video,
      createElement:()=>({}), body:{classList:{add(){}}, append(script){requests.push(script.src);}}
    };
    vm.runInNewContext(loader, {document, location:{origin}, window:{}, URL,
      performance:{getEntriesByType:()=>[{type}]}});
    assert.equal(removed, !play);
    assert.equal(video.src, play ? 'intro.mov' : undefined);
    assert.deepEqual(requests, play ? ['./js/generated/intro.js'] : []);
  }
});
