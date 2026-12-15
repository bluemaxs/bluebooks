import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeProject, projectRows } from '../projects.js';
import { projectPage, projectResults } from '../project-pages.js';
import { importWishlist, initialWishlist, loadDefaultWishlist, listSummaries, saveListItem, setListRead } from '../booklists.js';

const legacy = items => ({app:'bluebooks-wishlist', version:1, items});
const defaults = await loadDefaultWishlist(async url => ({
  ok:true, json:async () => JSON.parse(await readFile(url,'utf8')),
}));
const freshLists = (items=[]) => initialWishlist(legacy(items), defaults);
const restore = data => normalizeProject('wishlist', JSON.parse(JSON.stringify(data)));
const personal = data => projectRows('wishlist', data, {listId:'wishlist'});
const matching = (data, title) => data.items.filter(row => row.title === title);
const progress = data => listSummaries(data).map(list => list.read);

test('fresh browsers display the entire merged snapshot, existing drafts keep their personal list', async () => {
  const first = initialWishlist(null, defaults);
  assert.equal(first.items.length,178);
  assert.deepEqual(progress(first),[5,0,0]);
  assert.deepEqual(listSummaries(first).map(list=>list.total),[94,48,36]);
  assert.deepEqual(first,defaults);
  first.items[0].title='new title in local draft';
  assert.notEqual(first.items[0].title,defaults.items[0].title);
  assert.deepEqual(initialWishlist(first,defaults),first);
  assert.deepEqual(initialWishlist(first,null),first);
  assert.equal(personal(freshLists()).length,0);
  await assert.rejects(loadDefaultWishlist(async()=>({ok:false})),/默认书单/);
});

test('both illustrated lists retain their groups, recommendations and repeated books', () => {
  const data = freshLists();
  assert.deepEqual(listSummaries(data).map(l => [l.name,l.total,l.groups.size]), [
    ['待看清单',0,0], ['48本补底子清单',48,6], ['外国文学补读清单',36,7],
  ]);
  const titles = data.items.map(row => row.title);
  assert.equal(new Set(titles).size,80);
  assert.deepEqual(titles.filter((title,i) => titles.indexOf(title) < i).sort(),
    ['老人与海','局外人','百年孤独','追风筝的人'].sort());
  assert.equal(data.items.filter(row => row.reason).length,9);
  assert.equal(matching(data,'不能承受的生命之轻')[0].author,'米兰·昆德拉');
  assert.deepEqual(progress(data),[0,0,0]);
  assert.deepEqual(restore(data),data);
});

test('v1 upgrades in place without dropping personal fields or taking data from the main library', () => {
  const old = {id:'a',title:'《老 人 与 海》',isbn:'',source:'朋友',location:'二层',notes:'旧备注',
    status:'read',originalFill:'green',sourceRow:12};
  const input = legacy([old]);
  const data = initialWishlist(input,defaults);
  assert.equal(data.version,2);
  for (const [field,value] of Object.entries(old)) assert.equal(personal(data)[0][field],value);
  assert.deepEqual(progress(data),[1,1,1]);
  assert.equal(input.items.length,1);
  assert.equal(input.items[0].listId,undefined);
  assert.throws(()=>importWishlist({app:'bluebooks',version:1,books:[]}));
});

test('checking or unchecking any occurrence survives export without synchronizing its private notes', () => {
  const data = freshLists();
  const [first,second] = matching(data,'追风筝的人');
  const edited = saveListItem(data,{notes:'自己的感想',source:'朋友'},first.listId,first.id);
  const checked = restore(setListRead(edited,second.id,true));
  assert.deepEqual(progress(checked),[0,1,1]);
  const rows = matching(checked,first.title);
  assert.equal(rows[0].notes,'自己的感想');
  assert.equal(rows[1].notes,'');
  assert.equal(rows[1].source,'');
  assert.ok(rows[1].reason.includes('畅销榜'));
  assert.equal(rows[0].reason,'');
  const added = restore(saveListItem(checked,{title:'《追风筝的人》'},'wishlist'));
  assert.deepEqual(progress(added),[1,1,1]);
  assert.deepEqual(progress(restore(setListRead(added,first.id,false))),[0,0,0]);
  assert.deepEqual(progress(data),[0,0,0]);
});

test('known authors, ambiguous titles and ISBNs do not bridge distinct works', () => {
  const data = importWishlist(legacy([
    {title:'同名',author:'甲',status:'read'}, {title:'同名',author:'乙'}, {title:'同名'},
    {title:'同 名',author:'甲'}, {title:'AA',isbn:'0-306-40615-2',status:'read'},
    {title:'另一个书名',isbn:'9780306406157'}, {title:'AA',isbn:'9780131103627'}, {title:'AA'},
    {title:'ＢＢ',author:'丙',isbn:'9780140328721',status:'read'}, {title:'bb'},
  ]));
  assert.deepEqual(personal(data).map(row=>row.status==='read'),
    [true,false,false,true,true,true,false,false,true,true]);
});

test('retitling an entry inherits the destination status and keeps other books unchanged', () => {
  const data = importWishlist(legacy([{id:'a',title:'一',status:'read'},{id:'b',title:'二'}]));
  const edited = restore(saveListItem(data,{title:'二'},'wishlist','a'));
  assert.deepEqual(personal(edited).map(row=>row.status),['unread','unread']);
  assert.deepEqual(personal(data).map(row=>row.status),['read','unread']);
});

test('opening another v1 file leaves custom lists, edits and deletions intact', () => {
  const data = freshLists([{title:'原书目'}]);
  data.lists = data.lists.filter(l=>l.id!=='foundation-48');
  data.items = data.items.filter(row=>row.listId!=='foundation-48'&&row.title!=='1984');
  data.lists.push({id:'extra',name:'我的新书单'});
  data.items.push({id:'local',listId:'extra',title:'新的书',notes:'保留我的笔记'});
  const next = restore(importWishlist(legacy([{id:'later',title:'新待看'}]),restore(data)));
  assert.deepEqual(personal(next).map(row=>row.id),['later']);
  assert.deepEqual(listSummaries(next).map(list=>list.total),[1,35,1]);
  assert.equal(matching(next,'新的书')[0].notes,'保留我的笔记');
  assert.equal(matching(next,'1984').length,0);
  assert.deepEqual(initialWishlist(restore(next),defaults),next);
});

test('overview searches all lists, details intersect group, status and keyword', () => {
  const data = freshLists();
  const first = matching(data,'局外人')[0];
  const checked = setListRead(data,first.id,true);
  assert.equal(projectResults('wishlist',checked,{query:'局外人'}).count,2);
  assert.equal(projectResults('wishlist',checked,{query:'个人收藏'}).count,1);
  const ui = {listId:first.listId,section:'补文学',status:'read'};
  const result = projectResults('wishlist',checked,ui);
  assert.equal(result.count,1);
  assert.match(result.html,/局外人 已读" checked/);
  assert.doesNotMatch(result.html,/补历史/);
  assert.match(result.progress,/1<\/b> \/ 48 本/);
  assert.equal(projectResults('wishlist',checked,{...ui,query:'围城'}).count,0);
  assert.equal(projectRows('wishlist',checked,{query:'通俗推理'}).length,1);
});

test('invalid backups fail before import and list text is rendered as text', () => {
  const data = freshLists();
  assert.throws(()=>restore({...data,version:3}));
  assert.throws(()=>restore({...data,lists:[]}));
  assert.throws(()=>restore({...data,lists:data.lists.concat(data.lists[0])}));
  assert.throws(()=>restore({...data,items:data.items.concat(data.items[0])}));
  assert.throws(()=>importWishlist(legacy([{title:'   '}])));
  const unsafe = '<img src=x onerror="bad()">';
  data.lists[0].name = unsafe;
  const saved = restore(saveListItem(data,{title:unsafe,group:unsafe,reason:unsafe},'wishlist'));
  const ui = {listId:'wishlist'};
  for (const html of [projectPage('wishlist',saved,ui), projectResults('wishlist',saved,ui).html,
    projectResults('wishlist',saved,{}).html]) {
    assert.doesNotMatch(html,/<img/);
    assert.match(html,/&lt;img/);
  }
});
