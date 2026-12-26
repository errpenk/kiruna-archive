import { test } from 'node:test';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { load } from 'cheerio';
import { withWorkspace } from '../lib/route-state.mjs';
import { planFlips } from '../src/brand-flips.ts';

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

test('archive entry only requests the SVG opening animation on a fresh visit', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /<video\b|<script[^>]+\/intro\.js|How the records were counted/);
  const loader = await readFile(new URL('../public/js/generated/loading.js', import.meta.url), 'utf8');
  const origin = 'https://archive.test';
  for (const [type, referrer, play, fromWorkspace = false] of [
    ['navigate', '', true],
    ['navigate', 'https://external.test/workspace', true],
    ['navigate', origin + '/workspace-notes', true],
    ['navigate', origin + '/workplace', false, true],
    ['navigate', origin + '/workspace', false, true],
    ['navigate', origin + '/workspace/?tab=1', false, true],
    ['back_forward', '', false],
    ['reload', '', false]
  ]) {
    const requests = [];
    let removed = false;
    const document = {
      referrer, getElementById:()=>({remove(){removed=true;}, addEventListener(){}}),
      createElement:()=>({}), body:{classList:{add(){}}, append(script){requests.push(script.src);}}
    };
    const window = {};
    vm.runInNewContext(loader, {document, location:{origin}, window, URL, setTimeout(){},
      performance:{getEntriesByType:()=>[{type}]}});
    assert.equal(window.__kirunaFromWorkspace, fromWorkspace);
    assert.equal(window.__kirunaSkipIntro, !play);
    assert.equal(removed, !play);
    assert.deepEqual(requests, play ? ['./js/generated/intro.js'] : []);
  }
});

test('Workplace label and red mark share one rotating face on both hosts', () => {
  for (const origin of ['', 'https://kirunas.space']) {
    const $ = load(withWorkspace('<!-- workspace-link -->', origin));
    const link = $('a.workspace-link');
    assert.equal(link.attr('href'), origin + '/workplace');
    assert.equal(link.attr('aria-label'), 'Workplace');
    const face = link.children('.brand-action');
    assert.equal(face.length, 1);
    assert.equal(face.children('.brand-destination').text(), 'Workplace');
    assert.equal(face.children('img[alt=""]').attr('src'), 'images/brand/workplace-mark.svg');
  }
});

test('Archive settles in black while both Workplace marks keep their red triangle', async () => {
  for (const name of ['kiruna-mark', 'kiruna-archive', 'kiruna-stacked', 'workplace-mark', 'workplace']) {
    const svg = await readFile(new URL(`../public/images/brand/${name}.svg`, import.meta.url), 'utf8');
    const $ = load(svg, {xml:true});
    const colors = new Set($('path').toArray().map(path => $(path).closest('[fill]').attr('fill')));
    const expected = name.startsWith('kiruna') ? ['#0a0a0a'] :
      name === 'workplace' ? ['#0a0a0a', '#ed4824'] : ['#ed4824'];
    assert.deepEqual(colors, new Set(expected), name);
  }
});

test('each brand letter can roll independently while its symbol stays intact', async () => {
  for (const [asset, words] of [
    ['kiruna-archive', ['KIRUNA','ARCHIVE']],
    ['kiruna-stacked', ['KIRUNA','ARCHIVE']],
    ['workplace', ['WORKPLACE']]
  ]) {
    const svg = await readFile(new URL(`../public/images/brand/${asset}.svg`, import.meta.url), 'utf8');
    const art = load(svg,{xml:true});
    assert.ok(art('svg > path').length, asset + ' has a separate symbol');
    const letters = art('svg > g').toArray().map(line => art(line).children('path').length);
    assert.deepEqual(letters, words.map(word => word.length),asset);
  }
});

test('the wave pairs a wide incoming letter with the last narrow letter it covers', () => {
  const narrow = [{left:0,right:8},{left:9,right:11},{left:13,right:22}];
  const wide = [{left:0,right:12},{left:13,right:23}];
  const out = planFlips(narrow,wide,true);
  const back = planFlips(narrow,wide,false);
  assert.deepEqual(out.map(s => s.front), narrow);
  assert.deepEqual(out.map(s => s.back), [undefined,...wide]);
  assert.deepEqual(back.map(s => s.front), [...narrow].reverse());
  assert.deepEqual(back.map(s => s.back), [...wide].reverse().concat(undefined));
  assert.deepEqual(planFlips(wide,narrow,true).map(s => s.back), narrow);
  assert.deepEqual(planFlips([],[],true), []);
});

test('the wave staggers overlapping turns and settles after 500 ms in both directions', () => {
  for (const count of [1, 13, 14]) {
    const letters = Array.from({length:count}, (_, i) => ({left:i, right:i+1}));
    for (const entering of [true,false]) {
      const turns = planFlips(letters,letters,entering);
      assert.equal(turns.length,count);
      assert.equal(turns[0].delay,0);
      assert.deepEqual(turns.map(t => t.front), entering ? letters : [...letters].reverse());
      for (let i = 1; i < turns.length; i++) {
        const previous = turns[i-1];
        assert.ok(turns[i].delay > previous.delay);
        assert.ok(turns[i].delay < previous.delay + previous.duration);
        assert.equal(turns[i].duration, previous.duration);
      }
      assert.equal(turns.at(-1).delay + turns.at(-1).duration,500);
    }
  }
});

test('Archive navigation keeps the same single-line wordmark on phones and desktops', async () => {
  const page = load(await readFile(new URL('../public/index.html', import.meta.url), 'utf8'));
  const logo = page('#logo-btn');
  assert.equal(logo.find('picture, source, img[srcset]').length, 0);
  assert.equal(logo.find('img').length, 1);
  assert.equal(logo.find('span.brand-name > img.logo-img').attr('src'), 'images/brand/kiruna-archive.svg');
});

test('the two lines in the alternate stacked Kiruna artwork share the same center', async () => {
  const art = load(await readFile(new URL('../public/images/brand/kiruna-stacked.svg', import.meta.url), 'utf8'), {xml:true});
  const centers = art('svg > g').toArray().map((g, row) => {
    const [x, , scale] = g.attribs.transform.match(/-?[\d.]+/g).map(Number);
    // The final A and E extend this far past their respective glyph origins.
    const last = art(g).find('path').last().attr('transform');
    const right = Number(last.match(/[\d.]+/)[0]) + [95.5, 71.5][row];
    return x + right * scale / 2;
  });
  assert.equal(centers.length, 2);
  assert.ok(Math.abs(centers[0] - centers[1]) < 0.001);
});

test('phone layout is applied before the navigation renders and the source return icon is SVG', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const beforeNav = html.slice(0,html.indexOf('<div id="nav">'));
  assert.match(beforeNav, /<script src="\.\/js\/generated\/adaptive-ui\.js"><\/script>/);
  assert.doesNotMatch(html.split('</head>')[1], /<link rel="stylesheet"/);
  assert.match(html, /<button id="chat-source-return-btn"[^>]*>\s*<svg[^>]*aria-hidden="true"[^>]*>\s*<path/);
});

test('only the initial Workspace record opens with direct positioning and a highlight', async () => {
  const routes = await readFile(new URL('../public/js/generated/routes.js', import.meta.url), 'utf8');
  const visits = [];
  const window = {__kirunaFromWorkspace:true, addEventListener(){}, showPage(){},
    applyTimeRoute(state){ visits.push([state.year, state.event, state.fromWorkspace]); }};
  const document = {addEventListener(){}, body:{classList:{remove(){}}},
    getElementById:()=>({contentWindow:window})};
  const location = new URL('https://archive.test/time/outside/overview?year=2014&event=46');
  vm.runInNewContext(routes, {URL, URLSearchParams, window, document, location, history:{replaceState(){}}});
  await window.KirunaRoutes.restore();
  location.search = '?year=2016&event=49';
  await window.KirunaRoutes.restore();
  assert.deepEqual(visits, [[2014,46,true],[2016,49,undefined]]);
});
