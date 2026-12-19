import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Vite builds the six entries and their shared Vue runtime for the correct documents', async () => {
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
