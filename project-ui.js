import {escapeHTML as e,uid} from './core.js';
import {readDataset,writeDataset} from './storage.js';
import {PROJECT_TYPES,addReaderDevice,emptyProject,normalizeProject,projectRows} from './projects.js';
import {projectPage,projectResults} from './project-pages.js';
import {mountReaderBookPicker} from './reader-book-picker.js';
import {importWishlist,initialWishlist,loadDefaultWishlist,saveListItem,setListRead} from './booklists.js';

export class ProjectController {
  constructor(callbacks){this.callbacks=callbacks;this.data={};this.resetFilters();}
  async load(){
    try{this.wishlistDefaults=await loadDefaultWishlist();}
    catch{this.callbacks.toast('默认书单暂时无法加载，请刷新页面或打开书单备份。');}
    for(const [kind,type] of Object.entries(PROJECT_TYPES)){
      try{
        const saved=await readDataset(type.cache);
        this.data[kind]=saved?this.restore(kind,saved):this.defaults(kind);
      }catch{
        this.data[kind]=this.defaults(kind);
        this.callbacks.toast(`${type.label}缓存不可用，请重新打开对应 JSON。`);
      }
      const input=document.createElement('input');input.type='file';input.accept='.json,application/json';input.hidden=true;input.id=`open-${kind}-file`;document.body.append(input);
      input.addEventListener('change',async()=>{
        const file=input.files[0];input.value='';if(!file)return;
        try{
          if(file.size>25*1024*1024)throw new Error('文件不能超过25 MB。');
          const input=JSON.parse(await file.text());
          const legacy=kind==='wishlist'&&input?.version===1;
          const next=legacy?importWishlist(input,this.data.wishlist):this.restore(kind,input);
          const message=legacy
            ? `「${e(file.name)}」是旧版待看清单，将替换原待看清单，保留其他书单。同一本书的已读勾选会合并。`
            : `将使用「${e(file.name)}」替换${kind==='wishlist'?'所有书单和勾选状态':'本页草稿'}，不影响其他 JSON 文件。`;
          this.callbacks.confirm(`打开${type.label}？`,message,async()=>{
            if(!await this.save(kind,next))return false;
            this.callbacks.navigate(kind);this.callbacks.toast(`${type.label}已载入。`);
          },'确认打开');
        }catch(error){this.callbacks.toast('无法打开：'+error.message);}
      });
    }
    document.addEventListener('input',event=>{if(event.target.id==='project-search'){this.ui.query=event.target.value;this.renderResults();}});
    document.addEventListener('change',event=>{
      if(event.target.id==='project-section'){this.ui.section=event.target.value;this.renderResults();}
      if(event.target.id==='project-status'){this.ui.status=event.target.value;this.renderResults();}
      if(event.target.id==='list-switch')this.selectList(event.target.value);
      if(event.target.dataset.wishToggle)this.checkBook(event.target.dataset.wishToggle,event.target.checked);
      if(event.target.dataset.readerRecord){
        const id=event.target.dataset.readerRecord;
        const next={...this.data.readers,items:this.data.readers.items.map(r=>r.id===id?{...r,status:event.target.value}:r)};
        this.save('readers',next).then(saved=>{this.callbacks.render();if(saved)this.callbacks.toast('阅读器状态已更新。');});
      }
    });
    document.addEventListener('click',async event=>{
      const target=event.target.closest('button');if(!target)return;
      const kind=this.callbacks.page();if(!this.isProject(kind))return;
      if(kind==='readers'&&target.dataset.readerDevice)this.selectDevice(target.dataset.readerDevice);
      if(kind==='readers'&&target.dataset.action==='reader-device-add')this.addDevice();
      if(kind==='readers'&&target.dataset.readerStatus){
        this.ui.status=target.dataset.readerStatus;this.callbacks.render();
        document.querySelector(`[data-reader-status="${this.ui.status}"]`)?.focus();
      }
      if(target.dataset.action==='project-add')this.edit(kind);
      if(target.dataset.projectEdit)this.edit(kind,target.dataset.projectEdit);
      if(kind==='wishlist'){
        if(target.dataset.listOpen){
          const listId=target.dataset.listOpen, query=this.ui.query;
          const matched=query&&projectRows('wishlist',this.data.wishlist,{listId,query}).length;
          this.selectList(listId,matched?query:'',query);
        }
        if(target.dataset.action==='lists-back')this.selectList('',this.ui.overviewQuery);
        if(target.dataset.action==='list-clear')this.selectList(this.ui.listId);
        if(target.dataset.action==='list-add')this.editList();
        if(target.dataset.action==='list-edit')this.editList(this.ui.listId);
        if(target.dataset.action==='lists-reset')this.resetLists();
      }
    });
    document.addEventListener('keydown',event=>{
      if(this.callbacks.page()!=='readers'||!event.target.matches('[data-reader-device]'))return;
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
      event.preventDefault();
      const devices=this.data.readers.devices;
      const current=devices.findIndex(d=>d.id===this.ui.device);
      const index=event.key==='Home'?0:event.key==='End'?devices.length-1:(current+(event.key==='ArrowRight'?1:-1)+devices.length)%devices.length;
      this.selectDevice(devices[index].id);
    });
  }
  isProject(kind){return Object.hasOwn(PROJECT_TYPES,kind);}
  count(kind){return kind==='prices'?this.data.prices.sections.reduce((n,s)=>n+s.rows.length,0):this.data[kind].items.length;}
  resetFilters(){this.ui={query:'',section:'',status:'all',device:'kindle',listId:''};}
  selectList(id,query='',overviewQuery=''){
    this.resetFilters();
    this.ui.listId=id;
    this.ui.query=query;
    this.ui.overviewQuery=overviewQuery;
    history.replaceState(null,'',id?'#wishlist?list='+encodeURIComponent(id):'#wishlist');
    this.callbacks.render();
    window.scrollTo({top:0});
  }
  checkBook(id,checked){
    // Queue rapid changes against the latest saved snapshot.
    this.checks=(this.checks || Promise.resolve()).then(async()=>{
      await this.save('wishlist',setListRead(this.data.wishlist,id,checked));
      if(this.callbacks.page()!=='wishlist')return;
      const focus=document.activeElement?.dataset.wishToggle;
      this.renderResults();
      if(focus)document.querySelector(`[data-wish-toggle="${CSS.escape(focus)}"]`)?.focus({preventScroll:true});
    });
  }
  selectDevice(device){
    if(!this.data.readers.devices.some(d=>d.id===device))return;
    this.ui.device=device;this.ui.query='';this.callbacks.render();
    const tab=document.getElementById(`reader-tab-${device}`);
    tab?.focus();tab?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  render(kind){
    if(kind==='wishlist'&&this.ui.listId){
      const rows=this.data.wishlist.items;
      if(!this.data.wishlist.lists.some(l=>l.id===this.ui.listId))this.resetFilters();
      if(this.ui.section&&!rows.some(r=>r.listId===this.ui.listId&&r.group===this.ui.section))this.ui.section='';
    }
    if(kind==='readers'&&!this.data.readers.devices.some(d=>d.id===this.ui.device))this.ui.device=this.data.readers.devices[0].id;
    return projectPage(kind,this.data[kind],this.ui);
  }
  renderResults(){
    const kind=this.callbacks.page();if(!this.isProject(kind)||!document.querySelector('#project-results'))return;
    const result=projectResults(kind,this.data[kind],this.ui);
    document.querySelector('#project-results').innerHTML=result.html;
    document.querySelector('#project-result-count').textContent=`${kind==='readers'?this.data.readers.devices.find(d=>d.id===this.ui.device).name+' · ':''}${result.count} ${result.unit||'条记录'}`;
    if(result.progress)document.querySelector('.shelf-meter').innerHTML=result.progress;
  }
  openFile(kind){document.querySelector(`#open-${kind}-file`).click();}
  export(kind){
    const data={...this.data[kind],exportedAt:new Date().toISOString()};
    this.callbacks.download(PROJECT_TYPES[kind].file,JSON.stringify(data,null,2));
    this.callbacks.toast(`${PROJECT_TYPES[kind].file} 已下载。`);
  }
  defaults(kind){
    return kind==='wishlist'&&this.wishlistDefaults?initialWishlist(null,this.wishlistDefaults):emptyProject(kind);
  }
  restore(kind,saved){
    return kind==='wishlist'?initialWishlist(saved,this.wishlistDefaults):normalizeProject(kind,saved);
  }
  async reload(kind){const saved=await readDataset(PROJECT_TYPES[kind].cache);if(saved)this.data[kind]=this.restore(kind,saved);}
  async resetLists(){
    try{this.wishlistDefaults=await loadDefaultWishlist();}
    catch{this.callbacks.toast('无法载入默认书单，本机书单未改变。');return;}
    const {lists,items}=this.wishlistDefaults;
    this.callbacks.confirm('恢复默认书单？',
      `将用网站自带的 ${lists.length} 份书单（共 ${items.length} 条）替换本机全部书单、勾选和备注。请先保存书单备份。主书库不受影响。`,async()=>{
        if(!await this.save('wishlist',this.defaults('wishlist')))return false;
        this.selectList('');this.callbacks.toast('已恢复默认书单。');
      },'恢复默认书单');
  }
  async save(kind,next){
    try{
      const clean=normalizeProject(kind,next);await writeDataset(PROJECT_TYPES[kind].cache,clean);this.data[kind]=clean;this.callbacks.notify(kind);return true;
    }catch(error){this.callbacks.toast('保存失败：'+error.message);return false;}
  }
  addDevice(){
    const dialog=document.querySelector('#form-dialog');
    dialog.innerHTML=`<form id="reader-device-form"><div class="dialog-header"><h2>添加阅读器</h2><button type="button" class="icon-button" data-close="form-dialog" aria-label="关闭">×</button></div><div class="dialog-body"><p class="form-intro">给设备起个名字，单独整理它的书单。</p><label class="form-field">设备名称 *<input name="deviceName" required maxlength="80" placeholder="例如：Kobo、文石、我的 Kindle"></label><div id="reader-device-error" class="form-error" role="alert"></div></div><div class="dialog-footer"><span></span><button class="button primary" type="submit">添加设备</button></div></form>`;
    const form=dialog.querySelector('form');
    form.onsubmit=async event=>{
      event.preventDefault();const button=form.querySelector('[type="submit"]');button.disabled=true;
      try{
        const next=addReaderDevice(this.data.readers,new FormData(form).get('deviceName'));
        if(await this.save('readers',next)){
          this.ui.status='all';dialog.close();this.selectDevice(next.devices.at(-1).id);
          this.callbacks.toast('设备已添加，记得保存 reader-contents.json。');
        }
      }catch(error){dialog.querySelector('#reader-device-error').textContent=error.message;}
      finally{button.disabled=false;}
    };
    dialog.showModal();form.elements.deviceName.focus();
  }
  editList(id){
    const dialog=document.querySelector('#form-dialog');
    const list=this.data.wishlist.lists.find(l=>l.id===id);
    dialog.innerHTML=`<form id="list-form">
      <div class="dialog-header"><h2>${list?'编辑':'新建'}书单</h2><button type="button" class="icon-button" data-close="form-dialog" aria-label="关闭">×</button></div>
      <div class="dialog-body">
        <div class="form-grid">
          <label class="form-field full">书单名称 *<input name="name" maxlength="200" required value="${e(list?.name)}"></label>
          <label class="form-field full">来源<input name="source" maxlength="500" placeholder="例如：朋友推荐、读书会" value="${e(list?.source)}"></label>
          <label class="form-field full">书单备注<textarea name="notes" class="notes-field">${e(list?.notes)}</textarea></label>
          <label class="form-field full">${list?'追加':'批量添加'}书目（选填，每行一本）<textarea name="books" class="notes-field" placeholder="活着&#10;百年孤独"></textarea></label>
          <label class="form-field full">这批书的分组（选填）<input name="group" maxlength="200"></label>
        </div>
        <div class="form-error" role="alert"></div>
      </div>
      <div class="dialog-footer">
        ${list?'<button type="button" class="button danger small" id="list-remove">删除书单</button>':'<span></span>'}
        <button class="button primary" type="submit">${list?'保存书单':'创建书单'}</button>
      </div></form>`;
    const form=dialog.querySelector('form');
    form.onsubmit=async event=>{
      event.preventDefault();
      const {name,source,notes,books,group}=Object.fromEntries(new FormData(form));
      const titles=books.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
      const error=form.querySelector('.form-error');
      if(!name.trim()){error.textContent='请填写书单名称。';return;}
      if(titles.some(title=>title.length>500)){error.textContent='单本书名不能超过 500 字，请每行填写一本书。';return;}
      const data=this.data.wishlist;
      const entry={...list,id:id||uid(),name,source,notes};
      const lists=list?data.lists.map(l=>l.id===id?entry:l):[...data.lists,entry];
      const items=data.items.concat(titles.map(title=>({title,group,id:uid(),listId:entry.id})));
      const submit=form.querySelector('[type="submit"]');
      submit.disabled=true;
      if(await this.save('wishlist',{...data,lists,items})){
        dialog.close();this.selectList(entry.id);this.callbacks.toast('书单已保存。');
      }
      submit.disabled=false;
    };
    if(list)form.querySelector('#list-remove').onclick=()=>this.callbacks.confirm('删除这份书单？',
      `将删除「${e(list.name)}」和其中的书目，其他书单和主书库不受影响。`,async()=>{
        const data=this.data.wishlist;
        const next={...data,lists:data.lists.filter(l=>l.id!==id),items:data.items.filter(r=>r.listId!==id)};
        if(!await this.save('wishlist',next))return false;
        this.selectList('');this.callbacks.toast('书单已删除。');
      },'删除书单');
    dialog.showModal();form.elements.namedItem('name').focus();
  }
  edit(kind,id){
    const isPrice=kind==='prices',isReader=kind==='readers',data=this.data[kind];let record,section;
    if(isPrice){section=data.sections.find(s=>s.rows.some(r=>r.id===id));record=section?.rows.find(r=>r.id===id);}else record=data.items.find(r=>r.id===id);
    const dialog=document.querySelector('#form-dialog');
    const title=`${record?'编辑':'添加'}${isPrice?'价格记录':isReader?'阅读器书目':'书目'}`;
    const input=(name,label,value,extra='')=>`<label class="form-field ${name==='title'?'full':''}">${label}<input name="${name}" value="${e(value||'')}" ${extra}></label>`;
    let fields;
    if(isPrice){
      fields=data.sections.length?`<label class="form-field full">设备分组<select name="section">${data.sections.map(s=>`<option value="${e(s.id)}" ${section?.id===s.id?'selected':''}>${e(s.name)}</option>`).join('')}</select></label>`:`${input('deviceName','设备名称 *','','required maxlength="200"')}${input('cost','设备成本 *','','type="number" min="0" step="0.01" required')}${input('milestone','两倍回收目标 *','','type="number" min="0" step="0.01" required')}`;
      fields+=input('title','书名 *',record?.title,'required maxlength="500"')+`<label class="form-field full">价格（元，留空不计入）<input name="price" type="number" min="0" step="0.01" value="${record?.price===null||record?.price===undefined?'':e(record.price)}"></label>`;
    }else if(isReader){
      fields=`<label class="form-field">阅读器<select name="deviceId">${data.devices.map(d=>`<option value="${e(d.id)}" ${(record?.deviceId||this.ui.device)===d.id?'selected':''}>${e(d.name)}</option>`).join('')}</select></label><label class="form-field">阅读状态<select name="status">${Object.entries({unread:'未读',reading:'在读',read:'已读'}).map(([value,label])=>`<option value="${value}" ${(record?.status||'unread')===value?'selected':''}>${label}</option>`).join('')}</select></label><div class="form-field full reader-book-picker"><label for="reader-book-title">书名 *</label><input id="reader-book-title" name="title" value="${e(record?.title||'')}" required maxlength="500" placeholder="搜索书库中的书名或作者，也可手动输入" role="combobox" autocomplete="off" aria-autocomplete="list" aria-expanded="false" aria-controls="reader-book-options" aria-describedby="reader-book-hint"><div id="reader-book-options" class="reader-book-options" role="listbox" aria-label="书库搜索结果" hidden></div><small id="reader-book-hint" role="status">输入书名或作者搜索全部书籍，也可直接填写新书名。</small></div>`+input('author','作者（选填）',record?.author,'maxlength="200"')+`<label class="form-field full">存放位置（选填）<input name="location" maxlength="2000" value="${e(record?.location||'')}" placeholder="例如：documents/文学，或设备里的收藏夹名称"></label>`;
    }else{
      const groups=[...new Set(data.items.filter(r=>r.listId===this.ui.listId&&r.group).map(r=>r.group))];
      fields=input('title','书名 *',record?.title,'required maxlength="500"')
        +input('author','作者',record?.author,'maxlength="200"')+input('isbn','ISBN',record?.isbn,'maxlength="50"')
        +`<label class="form-field full">分组<input name="group" value="${e(record?.group??this.ui.section)}" list="list-groups" maxlength="200" placeholder="选择或输入分组">
          <datalist id="list-groups">${groups.map(g=>`<option value="${e(g)}"></option>`).join('')}</datalist></label>
          <label class="form-field full">推荐理由<textarea name="reason" class="notes-field">${e(record?.reason)}</textarea></label>
          <label class="form-field">来源<textarea name="source" class="notes-field">${e(record?.source)}</textarea></label>
          <label class="form-field">资源位置<textarea name="location" class="notes-field">${e(record?.location)}</textarea></label>`;
    }
    fields+=`<label class="form-field full">备注<textarea name="notes" class="notes-field">${e(record?.notes||'')}</textarea></label>`;
    dialog.innerHTML=`<form id="project-form"><div class="dialog-header"><h2>${title}</h2><button type="button" class="icon-button" data-close="form-dialog" aria-label="关闭">×</button></div><div class="dialog-body"><div class="form-grid">${fields}</div><div class="form-error" id="project-form-error" role="alert"></div></div><div class="dialog-footer">${record?'<button type="button" class="button danger small" id="project-remove">移除此记录</button>':'<span></span>'}<button class="button primary" type="submit">保存记录</button></div></form>`;
    if(isReader)mountReaderBookPicker(dialog.querySelector('.reader-book-picker'),this.callbacks.books?.()||[]);
    document.querySelector('#project-form').onsubmit=async event=>{
      event.preventDefault();const values=Object.fromEntries(new FormData(event.target));const title=values.title.trim();if(!title){document.querySelector('#project-form-error').textContent='请填写书名。';return;}
      let next;
      if(isPrice){
        const row={...record,id:record?.id||uid(),title,price:values.price===''?null:Number(values.price),notes:values.notes};
        let sections=data.sections;
        if(!sections.length)sections=[{id:uid(),name:values.deviceName.trim(),title:values.deviceName.trim(),cost:Number(values.cost),milestone:Number(values.milestone),costBreakdown:[],sourceTotal:null,rows:[]}];
        const chosen=values.section||sections[0].id;
        next={...data,sections:sections.map(s=>({...s,rows:[...s.rows.filter(r=>r.id!==id),...(s.id===chosen?[row]:[])]}))};
        // Preserve row order when editing within the same device.
        if(record&&section?.id===chosen)next.sections=next.sections.map(s=>s.id===chosen?{...s,rows:data.sections.find(x=>x.id===chosen).rows.map(r=>r.id===id?row:r)}:s);
      }else if(isReader){
        next={...data,items:record?data.items.map(r=>r.id===id?{...r,...values,title}:r):[...data.items,{...values,id:uid(),title}]};
      }else next=saveListItem(this.data.wishlist,{...values,title},this.ui.listId,id);
      try{normalizeProject(kind,next);}catch(error){document.querySelector('#project-form-error').textContent=error.message;return;}
      if(await this.save(kind,next)){dialog.close();this.callbacks.render();this.callbacks.toast(`记录已保存，记得保存 ${PROJECT_TYPES[kind].file}。`);}
    };
    if(record)document.querySelector('#project-remove').onclick=()=>this.callbacks.confirm('移除此记录？','此操作仅修改当前清单，不影响其他 JSON 文件。',async()=>{
      const next=isPrice?{...data,sections:data.sections.map(s=>({...s,rows:s.rows.filter(r=>r.id!==id)}))}:{...data,items:data.items.filter(r=>r.id!==id)};
      if(!await this.save(kind,next))return false;this.callbacks.render();this.callbacks.toast('记录已移除。');
    },'移除记录');
    dialog.showModal();
  }
}
