import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initialLibrary, loadDefaultLibrary } from '../default-library.js';
import { groupBooks, readingCount } from '../core.js';

test('first visit and legacy example drafts load the published default library',async()=>{
  let calls=0;
  const defaultState={books:[{id:'default'}],demo:false};
  const loader=async()=>{calls++;return defaultState;};
  assert.equal(await initialLibrary(null,loader),defaultState);
  assert.equal(await initialLibrary({books:[{id:'example'}],demo:true},loader),defaultState);
  assert.equal(calls,2);
});
test('existing user drafts, including deliberate empty libraries, survive website updates',async()=>{
  const loader=async()=>{throw Error('must not load');};
  const custom={books:[{id:'my-book',notes:'my edits'}],demo:false};
  const empty={books:[],demo:false};
  assert.equal(await initialLibrary(custom,loader),custom);
  assert.equal(await initialLibrary(empty,loader),empty);
});
test('default loading uses a module-relative URL and preserves read records',async()=>{
  const state=await loadDefaultLibrary(async url=>{
    assert.ok(url instanceof URL);
    assert.ok(url.pathname.endsWith('/default-library.json'));
    return {ok:true,json:async()=>({app:'bluebooks',version:1,books:[{id:'historical',workId:'volume-one',title:'A',status:'read',readCount:2,readYears:[2023,2026],sources:[]}]})};
  });
  assert.equal(state.demo,false);assert.equal(state.books[0].readCount,2);
  assert.deepEqual(state.books[0].readYears,[2023,2026]);assert.equal(state.books[0].finishedAt,null);
});
test('HTTP, network and invalid default data errors are exposed for retry',async()=>{
  await assert.rejects(loadDefaultLibrary(async()=>({ok:false})),/无法加载/);
  await assert.rejects(loadDefaultLibrary(async()=>{throw Error('offline');}),/offline/);
  await assert.rejects(loadDefaultLibrary(async()=>({ok:true,json:async()=>({version:2,books:[]})})),/版本/);
});
test('published default uses the December library with picture books and retains distinct reading units',async()=>{
  const input=JSON.parse(await readFile(new URL('../default-library.json',import.meta.url),'utf8'));
  const state=await loadDefaultLibrary(async()=>({ok:true,json:async()=>input}));
  const groups=groupBooks(state.books);
  assert.equal(groups.length,8560);assert.ok(groups.every(b=>b.ids.length===1));
  assert.equal(groups.filter(b=>b.status==='read').length,408);
  assert.equal(groups.filter(b=>b.status==='unread').length,8144);
  assert.equal(groups.filter(b=>b.status==='reading').length,8);
  assert.equal(groups.reduce((n,b)=>n+readingCount(b),0),423);
  assert.equal(groups.filter(b=>b.category==='绘本').length,53);
  for(const [title,year] of [['新推理要在晚餐后',2024],['变形记',2023],['半小时漫画经济学1',2022]]){
    const book=groups.find(b=>b.title===title);
    assert.equal(book.status,'read');assert.equal(book.readCount,1);
    assert.deepEqual(book.readYears,[year]);
  }
  assert.ok(groups.some(b=>b.title==='入夜时'));
  assert.ok(groups.some(b=>b.title==='入夜识'));
  assert.ok(groups.some(b=>b.title==='就喜欢你看不惯我又干不掉我的样子'));
  assert.ok(groups.some(b=>b.title==='就喜欢你看不惯我又干不掉我的样子(2015年版)'));
});

test('picture directory merges formats without inflating counts and follows every explicit read marker',async()=>{
  const input=JSON.parse(await readFile(new URL('../default-library.json',import.meta.url),'utf8'));
  const books=input.books.filter(b=>b.sources.some(s=>s.path.startsWith('目录清单：绘本/')));
  const readTitles=['生活蒙太奇','有你在可真好呀','看你一眼就会笑','《黑镜头》20周年纪念系列','今宵欢乐多（手账版）','是我把你弄哭了吗？','别想太多啦','100天后会死的鳄鱼君','忍不住想打扰你','人间小满','奇奇怪怪的生物们'];
  assert.equal(books.length,31);
  assert.deepEqual(books.filter(b=>b.status==='read').map(b=>b.title).sort(),readTitles.sort());
  const sources=books.flatMap(b=>b.sources.filter(s=>s.path.startsWith('目录清单：绘本/')));
  assert.equal(sources.length,82);
  assert.equal(new Set(sources.map(s=>s.path)).size,82);
  assert.ok(sources.every(s=>s.drive==='其他'&&s.url===''));
  for(const b of books){
    assert.equal(b.category,'绘本');
    if(!readTitles.includes(b.title)){
      assert.equal(b.status,'unread');assert.equal(b.readCount,0);
      assert.deepEqual(b.readYears,[]);assert.equal(b.finishedAt,null);
    }
    if(b.id.startsWith('picture-book-')){
      assert.deepEqual(b.readYears,[]);assert.equal(b.finishedAt,null);
    }
  }
  for(const title of ['生活蒙太奇','看你一眼就会笑','100天后会死的鳄鱼君']){
    const matches=books.filter(b=>b.title===title);
    assert.equal(matches.length,1);assert.equal(matches[0].readCount,1);
    assert.deepEqual(matches[0].readYears,[2021]);
  }
  assert.equal(books.find(b=>b.title==='100天后会死的鳄鱼君').sources.length,7);
  const owl=books.find(b=>b.title==='猫头鹰的咖啡馆');
  assert.equal(owl.sources.length,4);assert.equal(owl.author,'佐拉');
});
