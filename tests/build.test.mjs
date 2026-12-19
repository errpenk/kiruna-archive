import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';

test('Vite keeps the six view entries usable by the original script tags', async () => {
  for (const view of ['archive', 'chat', 'discourse', 'gallery', 'timeline', 'outside-map']) {
    const page = ['timeline', 'outside-map'].includes(view) ? view : 'index';
    const html = await readFile(new URL(`../public/${page}.html`, import.meta.url), 'utf8');
    const filename = `js/generated/${view}.js`;
    const tag = html.split('<script').find(part => part.split('>')[0].includes(filename));
    assert.ok(tag, filename);
    const code = await readFile(new URL('../public/' + filename, import.meta.url), 'utf8');
    assert.ok(code.trim(), filename);
    if (view === 'chat') {
      assert.match(tag, /type="module"/);
      assert.match(code, /chat-page-input/);
    } else {
      assert.doesNotMatch(tag.split('>')[0], /type="module"/);
      new Script(code, { filename });
    }
  }
});
