import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
import vue from '@vitejs/plugin-vue';
import { h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import * as cheerio from 'cheerio';

let server;
before(async () => {
  server = await createServer({
    configFile: false, plugins: [vue()],
    server: {middlewareMode: true, hmr: false},
    optimizeDeps: {noDiscovery: true}
  });
});
after(async () => server?.close());

async function render(name, props) {
  const component = await server.ssrLoadModule('/src/site/components/' + name + '.vue');
  return cheerio.load(await renderToString(h(component.default, props)));
}

test('editable map text is escaped at title, description, tag, stakeholder and related-topic sinks',async()=>{
  const value='<img src=x onerror="window.injected=true"> & "quoted"';
  const record={id:8,year:2004,cat:'urban',title:value,desc:value,loc:value,coords:'67°N',tags:[value],stakeholders:[value]};
  const $=await render('MapPopup',{record,category:'Urban Planning',
    related:[{event:{id:9,year:2012,title:value},topic:value}]});
  assert.equal($('img').length,0);
  assert.equal($('.popup-title').text(),value);
  assert.equal($('.popup-expand-tag').text(),value);
  assert.equal($('.popup-stakeholder-pill').text(),value);
  assert.equal($('.popup-related-link small').text(),value+' →');
});

test('each main page has a navigation tab and vice versa', async () => {
  const nav = await render('Navigation', {active:'home'});
  const page = cheerio.load(await readFile(new URL('../public/index.html', import.meta.url), 'utf8'));
  const targets = nav('.ntab').map((_,el)=>el.attribs.id.replace(/^ntab-/, 'page-')).get();
  assert.deepEqual(page('.page').map((_,el)=>el.attribs.id).get().sort(), targets.sort());
});

test('navigation and iframe controls preserve the original selectors and active states', async () => {
  const nav = await render('Navigation',{active:'timeline2'});
  assert.deepEqual(nav('.ntab').map((_,el)=>el.attribs.id).get(),
    ['ntab-home','ntab-archive','ntab-timeline2','ntab-gallery','ntab-discourse','ntab-chat']);
  assert.equal(nav('.ntab.on').text(),'Time');
  const tabs = await render('MapTabs',{view:'outside'});
  assert.equal(tabs('.map-tab.on').attr('id'),'map-tab-outside');
  const fields = await render('FieldOptions',{fields:{Planning:{cls:'p',color:'#abcdef'}},selected:'Planning'});
  assert.equal(fields('.yf-option').length,2);
  assert.equal(fields('.yf-option.selected').text(),'Planning');
});

test('chat keeps the source and action indices, pending state and external links', async () => {
  const text = '<img src=x onerror="bad()">';
  const turns = [
    {role:'user',text,id:'question'},
    {role:'assistant',id:'answer',text:'Archive results',actions:[{label:'Search',external:true}],sources:[
      {title:text,locator:{type:'event'}}, {title:'Web',url:'https://example.com/'}]},
    {role:'assistant',id:'pending',pending:true}
  ];
  const $ = await render('ChatThread',{turns,page:true,hidePrompt:false,limit:6,formatSeenDate:String});
  assert.equal($('.chat-turn').length,3);
  assert.equal($('.chat-loading-dot').length,3);
  assert.equal($('.chat-turn.user p').text(),text);
  assert.equal($('img').length,0);
  assert.equal($('.chat-turn-action').attr('data-action-index'),'0');
  assert.equal($('.chat-source-jump').attr('data-turn-id'),'answer');
  assert.equal($('.chat-source-jump').attr('data-source-index'),'0');
  assert.equal($('.chat-source-jump .chat-source-link').text(),'Locate on map →');
  assert.equal($('a.chat-source-card').attr('rel'),'noopener noreferrer');
});

test('gallery preserves previews and originals, comparison panels share the same data', async () => {
  const item={id:'inside-8',title:'Map',year:2004,imgUrl:'original.jpg',previewUrl:'small.webp'};
  const gallery = await render('GalleryGrid',{groups:[{year:'2004',label:'2004',items:[item]}],activeYear:'2004'});
  assert.equal(gallery('.gallery-tile').attr('data-gallery-img-url'),item.imgUrl);
  assert.equal(gallery('.gallery-tile-image').attr('src'),item.previewUrl);
  const module={sections:[{label:'Keywords',type:'pills',sets:[{name:'Posts',color:'#111',words:[{w:'<mine>',c:7}]}]}]};
  for (const fullscreen of [true,false]) {
    const grid=await render('ComparisonGrid',{module,fullscreen});
    assert.equal(grid('.cmp-pill').text().trim(),'<mine> 7');
    assert.equal(grid('mine').length,0);
  }
});
