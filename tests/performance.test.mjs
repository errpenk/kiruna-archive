import { section } from './view-source.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import sharp from 'sharp';
import { buildPreviews, ensurePreview } from '../lib/previews.mjs';

const read = file => readFile(new URL('../' + file, import.meta.url), 'utf8');

test('hidden frames have no initial navigation and lightbox retains the original', async () => {
  const page = await read('public/index.html');
  const timeline = await read('public/timeline.html');
  for (const [html, id] of [[page, 'timeline2-frame'], [timeline, 'outside-frame']]) {
    const tag = html.match(new RegExp('<iframe[^>]+id="' + id + '"[^>]*>'))?.[0];
    assert.ok(tag);
    assert.doesNotMatch(tag, /\ssrc=/);
    assert.match(tag, /data-(?:base-)?src="\.\/.+\.html"/);
  }
  const gallery = await read('src/site/components/GalleryGrid.vue');
  assert.match(gallery, /:data-gallery-img-url="item.imgUrl/);
  assert.match(gallery, /:src="item.previewUrl"/);
  assert.doesNotMatch(await section('timeline','02-canvas'), /archiveImageBackground/);
});

test('the compiled page preserves CSS in source order across scripts and named sheets', async () => {
  async function sheets(file) {
    const html = await read(file);
    const paths = [...html.matchAll(/<link rel="stylesheet" href="\.\/(css\/[^"?]+)/g)];
    return Promise.all(paths.map(match => read('public/' + match[1])));
  }
  const original = await sheets('src/index.html');
  const built = await sheets('public/index.html');
  assert.ok(built.length < original.length);
  assert.equal(built.join('\n'), original.join('\n'));
  assert.match(await read('public/index.html'), /id="mobile-layout-fixes"/);
});

test('previews preserve originals, refresh on replacement and omit missing records', async t => {
  const root = await mkdtemp(join(tmpdir(), 'kiruna-preview-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'images', 'inside'), { recursive: true });
  const image = join(root, 'images', 'inside', 'inside-001.jpg');
  const input = new URL('../public/images/inside/inside-001.jpg', import.meta.url);
  await copyFile(input, image);
  const generate = () => ensurePreview(root, 'inside', '001');
  const [file, same] = await Promise.all([generate(), generate()]);
  assert.equal(file, same);
  const original = await readFile(input);
  assert.deepEqual(await readFile(image), original);
  const first = await readFile(file);
  const info = await sharp(first).metadata();
  assert.equal(info.format, 'webp');
  assert.ok(Math.max(info.width, info.height) <= 512);
  const before = await stat(file);
  await generate();
  assert.equal((await stat(file)).ino, before.ino);
  await copyFile(new URL('../public/images/inside/inside-002.jpg', import.meta.url), image);
  const later = new Date(Date.now() + 5000);
  await utimes(image, later, later);
  await generate();
  assert.notDeepEqual(await readFile(file), first);
  await rm(image);
  await buildPreviews(root, { inside: { EVENTS: [{ id: 1 }] }, outside: { DOCS: [] } });
  await assert.rejects(stat(file), { code: 'ENOENT' });
});

test('local index loads once, honors the site base path, and retries after a network error', async t => {
  const {loadArchiveIndex} = await import('../src/site/chat/load-index.ts');
  const scripts = [];
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  globalThis.window = {};
  globalThis.document = {
    baseURI: 'https://example.test/portable/',
    createElement: () => ({remove(){}}),
    head: {appendChild: script => scripts.push(script)}
  };
  const failed = loadArchiveIndex();
  assert.equal(loadArchiveIndex(), failed);
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].src, 'https://example.test/portable/js/generated/archive-index.js');
  scripts[0].onerror();
  await assert.rejects(failed, /unavailable/);
  const retry = loadArchiveIndex();
  window.KirunaArchiveIndex = [];
  scripts[1].onload();
  await retry;
  await loadArchiveIndex();
  assert.equal(scripts.length, 2);
});
