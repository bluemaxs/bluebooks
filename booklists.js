import { normalizeTitle, uid, validISBN } from './core.js';

const personal = { id: 'wishlist', name: '待看清单', source: '个人收藏' };
const text = (value, max = 50000) => String(value ?? '').slice(0, max);

export async function loadDefaultWishlist(fetcher = globalThis.fetch) {
  const response = await fetcher(new URL('./default-wishlist.json', import.meta.url));
  if (!response.ok) throw new Error('无法加载默认书单。');
  return importWishlist(await response.json());
}

// Start with the complete published snapshot only on a fresh browser. Existing
// drafts own their personal list and every collection previously installed.
export function initialWishlist(saved, defaults) {
  if (!saved) return importWishlist(defaults);
  const data = importWishlist(saved);
  if (!defaults) return data;
  const installed = new Set(data.installed);
  const newIds = new Set();
  for (const list of defaults.lists) {
    if (list.id === personal.id || installed.has(list.id)) continue;
    installed.add(list.id);
    if (!data.lists.some(other => other.id === list.id)) {
      data.lists.push(list);
      newIds.add(list.id);
    }
  }
  data.installed = [...installed];
  if (!newIds.size) return data;
  data.items = data.items.concat(defaults.items.filter(row => newIds.has(row.listId)));
  return importWishlist(data);
}

// An older backup owns only the personal list. Leave later lists and their edits intact.
export function importWishlist(input, current) {
  if (input?.app !== 'bluebooks-wishlist' || ![1, 2].includes(input.version))
    throw new Error('请选择书单文件 wishlist.json。');
  if (!Array.isArray(input.items)) throw new Error('书单缺少书目数组。');
  if (input.version === 1) {
    const lists = current?.lists.slice() || [];
    if (!lists.some(list => list.id === personal.id)) lists.push(personal);
    input = {
      ...current, ...input, version: 2, lists,
      items: [
        ...(current?.items || []).filter(row => row.listId !== personal.id),
        ...input.items.map(row => ({ ...row, listId: personal.id })),
      ],
      installed: current?.installed || [],
    };
  }

  if (!Array.isArray(input.lists) || !Array.isArray(input.installed ?? []))
    throw new Error('书单文件格式有误。');
  const { lists, items } = input;
  const installed = new Set(input.installed ?? lists.map(list => list?.id));
  if (items.length > 100000) throw new Error('书单最多支持 100,000 条书目。');
  const listIds = new Set(), rowIds = new Set();
  const cleanLists = lists.map(list => {
    const id = text(list?.id, 100).trim(), name = text(list?.name, 200).trim();
    if (!id || !name || listIds.has(id)) throw new Error('书单须有名称和唯一编号。');
    listIds.add(id);
    return { ...list, id, name, source: text(list.source), notes: text(list.notes) };
  });
  const cleanItems = items.map(row => {
    const title = text(row?.title, 500).trim();
    if (!title) throw new Error('书单记录缺少书名。');
    if (!listIds.has(row.listId)) throw new Error('书目所属书单不存在。');
    const id = text(row.id || uid(), 100).trim();
    if (!id || rowIds.has(id)) throw new Error('书目编号为空或重复。');
    rowIds.add(id);
    return {
      ...row, id, title, author: text(row.author, 200).trim(), isbn: text(row.isbn, 50),
      group: text(row.group, 200).trim(), reason: text(row.reason), source: text(row.source),
      location: text(row.location), notes: text(row.notes), originalFill: text(row.originalFill, 50),
      status: row.status === 'read' ? 'read' : 'unread',
    };
  });
  const keys = workKeys(cleanItems);
  const read = new Set(cleanItems.filter(row => row.status === 'read').map(row => keys.get(row.id)));
  for (const row of cleanItems) if (read.has(keys.get(row.id))) row.status = 'read';
  return { ...input, lists: cleanLists, items: cleanItems, installed: [...installed] };
}

// Only infer a missing author or ISBN when the title has a single possible match.
// In particular, a title-only row must never connect two known different authors.
function workKeys(items) {
  const authors = new Map(), editions = new Map();
  function remember(index, key, value) {
    if (value) index.set(key, !index.has(key) || index.get(key) === value ? value : '');
  }
  const works = items.map(row => {
    const title = normalizeTitle(row.title) || row.title;
    const author = row.author === '未知作者' ? '' : normalizeTitle(row.author);
    remember(authors, title, author);
    return { id: row.id, title, author, isbn: validISBN(row.isbn) };
  });
  for (const work of works) {
    work.key = JSON.stringify([work.title, work.author || authors.get(work.title) || '']);
    remember(editions, work.key, work.isbn);
  }
  return new Map(works.map(work => [work.id, work.isbn || editions.get(work.key) || work.key]));
}

export function setListRead(data, id, checked) {
  const keys = workKeys(data.items);
  const status = checked ? 'read' : 'unread';
  return { ...data, items: data.items.map(row =>
    keys.get(row.id) === keys.get(id) ? { ...row, status } : row) };
}

export function saveListItem(data, values, listId, id) {
  if (!id) return { ...data, items: [...data.items, { ...values, id: uid(), listId }] };
  const items = data.items.map(row => row.id === id ? { ...row, ...values } : row);
  // Renaming a checked item to an existing work should inherit that work's status.
  const keys = workKeys(items);
  const other = items.find(row => row.id !== id && keys.get(row.id) === keys.get(id));
  if (other) items.find(row => row.id === id).status = other.status;
  return { ...data, items };
}

export function listSummaries(data) {
  const counts = new Map(data.lists.map(list => [list.id, { ...list, total: 0, read: 0, groups: new Set() }]));
  for (const row of data.items) {
    const list = counts.get(row.listId);
    list.total++;
    if (row.status === 'read') list.read++;
    if (row.group) list.groups.add(row.group);
  }
  return [...counts.values()];
}
