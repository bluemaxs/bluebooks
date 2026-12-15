import { escapeHTML as e,STATUSES } from './core.js';
import { booklistPage, booklistResults } from './booklist-pages.js';
import { PROJECT_TYPES, money, priceSummary, projectRows } from './projects.js';

export function projectPage(kind,data,ui) {
  if(kind==='readers')return readerPage(data,ui);
  if(kind==='wishlist')return booklistPage(data,ui);
  const type=PROJECT_TYPES[kind];
  const head=`<div class="page-heading"><div><div class="eyebrow">READING VALUE</div><h1>${type.label}</h1><p>按设备整理书目价格，记录你的回收进度。</p></div><div class="heading-buttons"><button class="button primary" data-action="project-add">＋ 添加记录</button></div></div>`;
  if(!data.sections.length)return head+`<div class="empty-state"><h3>打开你的${type.label}</h3><p>选择 ${type.file}，即可载入从表格整理好的内容。本页的数据独立保存。</p><button class="button primary" data-action="open-json">打开${type.label} JSON</button></div>`;
  const summary=`<div class="project-device-grid">${data.sections.map(s=>{
    const x=priceSummary(s);const ratio=x.ratio===null?'未设成本':(x.ratio*100).toFixed(1)+'%';
    return `<section class="project-device"><div class="device-name">${e(s.name)}<span>${x.count} 条书目 · ${x.priced} 条计入金额</span></div><div class="device-value">${money(x.total)}<small>累计计入</small></div><div class="device-baseline"><span>设备成本 ${money(s.cost)}</span><strong>${ratio}</strong></div><div class="device-progress"><span style="width:${Math.min(100,Math.max(0,(x.ratio||0)*100))}%"></span></div><div class="device-foot">${x.remaining===0?'已回本':`距回本 ${money(x.remaining)}`} · ${x.targetRemaining===0?'已达两倍目标':`距两倍目标 ${money(x.targetRemaining)}`}</div></section>`;
  }).join('')}</div>`;
  const filters=`<div class="project-filter-bar"><label class="search-box"><input id="project-search" type="search" aria-label="搜索${type.label}" placeholder="搜索书名或备注…" value="${e(ui.query)}"></label><select class="filter-select" id="project-section" aria-label="设备分组"><option value="">全部设备</option>${data.sections.map(s=>`<option value="${e(s.id)}" ${ui.section===s.id?'selected':''}>${e(s.name)}</option>`).join('')}</select><span class="result-count" id="project-result-count"></span></div><div class="project-file-note">独立文件：${type.file} · 修改后在「备份与数据管理」保存，不会写入 library.json。</div>`;
  return head+summary+filters+'<div id="project-results"></div>';
}
export function projectResults(kind,data,ui) {
  const filtered=projectRows(kind,data,ui);
  if(kind==='readers')return {count:filtered.length,html:filtered.length?`<div class="project-table-scroll"><table class="project-table reader-table"><thead><tr><th>书名 / 作者</th><th>阅读状态</th><th>备注</th><th><span class="sr-only">操作</span></th></tr></thead><tbody>${filtered.map(r=>`<tr><td class="project-title">${e(r.title)}${r.author?`<small class="reader-author">${e(r.author)}</small>`:''}</td><td class="reader-status-cell"><select class="reader-status-select ${r.status}" data-reader-record="${e(r.id)}" aria-label="${e(r.title)}的阅读状态">${Object.entries(STATUSES).map(([value,label])=>`<option value="${value}" ${r.status===value?'selected':''}>${label}</option>`).join('')}</select></td><td class="project-notes" data-label="备注">${e(r.notes||'—')}</td><td><button class="list-action" data-project-edit="${e(r.id)}" aria-label="编辑${e(r.title)}">编辑</button></td></tr>`).join('')}</tbody></table></div>`:`<div class="empty-state"><h3>${(ui.query||(ui.status&&ui.status!=='all'))?'没有匹配的书目':`${e(data.devices.find(d=>d.id===(ui.device||'kindle'))?.name||'Kindle')} 里存了哪些书？`}</h3><p>${(ui.query||(ui.status&&ui.status!=='all'))?'换个关键词或阅读状态试试。':'添加书目，整理这台阅读器里的藏书。'}</p>${(ui.query||(ui.status&&ui.status!=='all'))?'':'<button class="button primary" data-action="project-add">＋ 添加书目</button>'}</div>`};
  if(kind==='prices'){
    const count=filtered.reduce((n,s)=>n+s.rows.length,0);
    return {count,html:count?filtered.filter(s=>s.rows.length).map(s=>{
      const sum=s.rows.reduce((n,r)=>n+(r.price===null?0:Math.round(r.price*100)),0)/100;
      return `<section class="project-section"><h2>${e(s.title)}</h2><div class="project-table-scroll"><table class="project-table price-table"><thead><tr><th>序号</th><th>书名</th><th>价格</th><th>备注</th><th><span class="sr-only">操作</span></th></tr></thead><tbody>${s.rows.map((r,i)=>`<tr><td class="row-number">${i+1}</td><td class="project-title">${e(r.title)}</td><td class="price-cell ${r.price===null?'missing-value':''}">${money(r.price)}</td><td class="project-notes">${e(r.notes||'—')}</td><td><button class="list-action" data-project-edit="${e(r.id)}">编辑</button></td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">${ui.query?'筛选小计':'合计'}</td><td class="price-cell">${money(sum)}</td><td colspan="2">${s.rows.filter(r=>r.price===null).length?`${s.rows.filter(r=>r.price===null).length} 条价格留空，未计入`:'按表内金额累计'}</td></tr></tfoot></table></div>${s.correction?`<p class="project-section-note">${e(s.correction)}</p>`:''}</section>`;
    }).join(''):'<div class="empty-state"><h3>没有匹配的价格记录</h3><p>换个关键词或设备分组。</p></div>'};
  }
  return booklistResults(data,ui,filtered);
}

function readerPage(data,ui) {
  const selected=data.devices.some(d=>d.id===ui.device)?ui.device:data.devices[0].id;
  const statusTags=[['all','全部'],['reading','在读'],['unread','未读'],['read','已读']];
  const tags=`<div class="reader-status-tags" role="group" aria-label="按阅读状态筛选">${statusTags.map(([value,label])=>`<button type="button" class="reader-status-tag ${(ui.status||'all')===value?'active':''}" data-reader-status="${value}" aria-pressed="${(ui.status||'all')===value}">${label}<span>${data.items.filter(r=>r.deviceId===selected&&(value==='all'||r.status===value)).length}</span></button>`).join('')}</div>`;
  return `<div class="page-heading"><div><div class="eyebrow">BOOKS ON MY READERS</div><h1>读书破万卷</h1><p>记录书籍放在哪台阅读器，找书时一目了然。</p></div><div class="heading-buttons"><button class="button" data-action="reader-device-add">＋ 添加阅读器</button><button class="button primary" data-action="project-add">＋ 添加书目</button></div></div><div class="toolbar reader-toolbar"><div class="tabs reader-tabs" role="tablist" aria-label="阅读器">${data.devices.map(d=>`<button type="button" id="reader-tab-${e(d.id)}" role="tab" aria-selected="${selected===d.id}" aria-controls="reader-panel" tabindex="${selected===d.id?'0':'-1'}" class="tab ${selected===d.id?'active':''}" data-reader-device="${e(d.id)}">${e(d.name)}<span>${data.items.filter(r=>r.deviceId===d.id).length}</span></button>`).join('')}</div></div><section id="reader-panel" role="tabpanel" aria-labelledby="reader-tab-${selected}">${tags}<div class="project-filter-bar"><label class="search-box"><input id="project-search" type="search" aria-label="搜索阅读器书单" placeholder="搜索书名、作者或备注…" value="${e(ui.query||'')}"></label><span class="result-count" id="project-result-count"></span></div><p class="project-file-note reader-file-note">所有阅读器共用一份 reader-contents.json。切换标签查看各自书单；同一本书可以分别记录在两台设备中。</p><div id="project-results"></div></section>`;
}
