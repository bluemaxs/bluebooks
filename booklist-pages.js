import { escapeHTML as e } from './core.js';
import { listSummaries } from './booklists.js';

function progress(list) {
  const percent = list.total ? Math.round(list.read / list.total * 100) : 0;
  return `<span class="shelf-progress">
    <span>已读 <b>${list.read}</b> / ${list.total} 本</span><span>${percent}%</span>
    <span class="device-progress"><span style="width:${percent}%"></span></span>
  </span>`;
}

export function booklistPage(data, ui) {
  const list = listSummaries(data).find(list => list.id === ui.listId);
  const search = list ? '搜索书名、作者、ISBN 或备注' : '搜索书单、来源或书名';
  const header = list ? `
    <div class="shelf-nav">
      <button class="list-action" data-action="lists-back">← 全部书单</button>
      <select class="filter-select" id="list-switch" aria-label="切换书单">
        ${data.lists.map(l => `<option value="${e(l.id)}" ${l.id === list.id ? 'selected' : ''}>${e(l.name)}</option>`).join('')}
      </select>
    </div>
    <div class="page-heading shelf-heading"><div>
      ${list.source ? `<div class="eyebrow">${e(list.source)}</div>` : ''}
      <h1>${e(list.name)}</h1>${list.notes ? `<p>${e(list.notes)}</p>` : ''}
    </div>
    <div class="heading-buttons">
      <button class="button" data-action="list-edit">编辑书单</button>
      <button class="button primary" data-action="project-add">＋ 添加书目</button>
    </div></div>
    <div class="shelf-meter" aria-live="polite">${progress(list)}</div>` : `
    <div class="page-heading shelf-heading">
      <div><div class="eyebrow">READING LISTS</div><h1>书单</h1>
        <p>同一本书在各书单中共享勾选状态，独立于主书库的「已读书籍」。</p>
      </div>
      <div class="heading-buttons"><button class="button primary" data-action="list-add">＋ 新建书单</button></div>
    </div>`;
  return header + `<div class="project-filter-bar shelf-filters">
    <label class="search-box"><input id="project-search" type="search" aria-label="${search}" placeholder="${search}…" value="${e(ui.query)}"></label>
    ${list?.groups.size ? `<select class="filter-select" id="project-section" aria-label="按分组筛选">
      <option value="">全部分组</option>
      ${[...list.groups].map(group => `<option ${group === ui.section ? 'selected' : ''} value="${e(group)}">${e(group)}</option>`).join('')}
    </select>` : ''}
    ${list ? `<select class="filter-select" id="project-status" aria-label="书单阅读状态">
      <option value="all">全部状态</option><option value="unread" ${ui.status === 'unread' ? 'selected' : ''}>未读</option>
      <option value="read" ${ui.status === 'read' ? 'selected' : ''}>已读</option>
    </select>` : ''}
    <span class="result-count" id="project-result-count" role="status"></span>
  </div>
  <div id="project-results"></div>
  <div class="shelf-files">
    <span>书单和勾选自动保存在本机，换设备时请保存并同步 wishlist.json。</span>
    <button class="list-action" data-action="lists-reset">恢复默认书单</button>
    <button class="list-action" data-action="open-json">打开书单备份</button>
    <button class="list-action" data-action="export-current">保存书单备份</button>
  </div>`;
}

// Small spine illustrations for the three initial collections.
const drawings = {
  'foundation-48': 'M9 33h44v11H9a5.5 5.5 0 0 1 0-11zM52 37H10m42 4H10M13 22h40a5.5 5.5 0 0 1 0 11H13zm6 4h33m-33 3h24M9 11h38v11H9a5.5 5.5 0 0 1 0-11zM43 15H10m33 3H10M39 33v16l-4-3-4 3V33',
  'world-literature': 'M30 35Q20 27 4 29v16q15-3 26 4 11-7 26-4V29q-16-2-26 6v14M9 29v-5q12 0 21 8 9-8 21-8v5M16 24A15 15 0 1 1 44 24M30 3q-13 11-2 26m2-26q13 11 2 26M15 18h30M19 9q11 5 22 0',
  personal: 'M14 49V12q0-5 5-5h27v36H19a5 5 0 1 0 0 10h28M21 7v36m12-36v16l4-3 4 3V7m3 36v10M20 48h24',
};

function card(list) {
  const kind = Object.hasOwn(drawings, list.id) ? list.id : 'personal';
  const caption = list.notes || [...list.groups].slice(0, 6).join('、') || (list.total ? '' : '添加第一本想读的书');
  return `<button type="button" class="shelf-card ${kind}" data-list-open="${e(list.id)}">
    <span class="shelf-art">
      <svg viewBox="0 0 60 58" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${drawings[kind]}"/></svg>
      <span>${e(list.source || '我的书单')}</span>
    </span>
    <span class="shelf-title">${e(list.name)}</span>
    <span class="shelf-caption">${e(caption)}</span>
    ${progress(list)}
  </button>`;
}

function entry(row) {
  const checked = row.status === 'read';
  const detail = [row.author, row.isbn && 'ISBN ' + row.isbn].filter(Boolean).join(' · ');
  return `<li class="shelf-entry ${checked ? 'wishlist-read' : ''}">
    <label><input type="checkbox" data-wish-toggle="${e(row.id)}" aria-label="${e(row.title)} 已读" ${checked ? 'checked' : ''}>
      <span>${e(row.title)}</span>
    </label>
    <button class="list-action" data-project-edit="${e(row.id)}" aria-label="编辑${e(row.title)}">编辑</button>
    ${detail ? `<small>${e(detail)}</small>` : ''}
    ${row.reason ? `<small class="shelf-reason">${e(row.reason)}</small>` : ''}
    ${row.source ? `<small>来源　${e(row.source)}</small>` : ''}
    ${row.location ? `<small>位置　${e(row.location)}</small>` : ''}
    ${row.notes ? `<small>备注　${e(row.notes)}</small>` : ''}
  </li>`;
}

export function booklistResults(data, ui, filtered) {
  if (!ui.listId) {
    const query = (ui.query || '').toLowerCase().trim();
    const matches = new Set(filtered.map(row => row.listId));
    const lists = listSummaries(data).filter(list => !query || matches.has(list.id) ||
      [list.name, list.source, list.notes].join(' ').toLowerCase().includes(query));
    return { count: lists.length, unit: '份书单', html: lists.length
      ? `<div class="shelf-cards">${lists.map(card).join('')}</div>`
      : `<div class="empty-state"><h3>${query ? '没有匹配的书单' : '新建你的第一份书单'}</h3></div>` };
  }
  const groups = new Map();
  for (const row of filtered) {
    if (!groups.has(row.group)) groups.set(row.group, []);
    groups.get(row.group).push(row);
  }
  const active = ui.query || ui.section || (ui.status && ui.status !== 'all');
  const html = [...groups].map(([group, rows]) => {
    const [, name, subtitle] = /^(.*?)（([^（）]+)）$/.exec(group) || [];
    const heading = group || (groups.size > 1 ? '未分组' : '');
    return `<section class="shelf-group${group ? '' : ' ungrouped'}">
      ${heading ? `<h2>${e(name || heading)}${subtitle ? `<small>${e(subtitle)}</small>` : ''}</h2>` : ''}
      <ul>${rows.map(entry).join('')}</ul></section>`;
  }).join('');
  const list = listSummaries(data).find(list => list.id === ui.listId);
  return { count: filtered.length, unit: '本', progress: progress(list), html: html
    ? `<div class="shelf-groups">${html}</div>`
    : `<div class="empty-state"><h3>${active ? '没有匹配的书目' : '这份书单还是空的'}</h3>
        <button class="button" data-action="${active ? 'list-clear' : 'project-add'}">${active ? '清除筛选' : '＋ 添加书目'}</button></div>` };
}
