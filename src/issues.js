const editor=$('#issueEditor'), pub=$('#publishBox'), repo='kelvin-zhong-dev/engineering-notes';
const issueTemplate='## 问题描述\n\n\n## 解决办法\n\n';
let issueQuery='';
let db, current, files, dirty=false, preview=false, target;
const imageFile=n=>/\.(png|jpe?g|gif|webp)$/i.test(n);
const filePath=(id,n)=>'attachments/'+id+'/'+encodeURIComponent(n);
function renderIssue(body,items,id){
 const lines=body.split('\n'),out=[];let code=false;
 const inline=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/`([^`]+)`/g,'<code>$1</code>');
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  if(line.startsWith('```')){out.push(code?'</code></pre>':'<pre><code>');code=!code;continue}
  if(code){out.push(esc(line)+'\n');continue}
  const link=line.match(/^!?\[.*?\]\((attachments\/[^)]+)\)$/);
  const f=link&&items.find(x=>filePath(id,x.name)===link[1]||x.url===link[1]);
  if(f){out.push(imageFile(f.name)?'<img alt="'+esc(f.name)+'" src="'+esc(f.url)+'">':'<a download href="'+esc(f.url)+'">'+esc(f.name)+'</a>');continue}
  if(line.startsWith('|')&&/^\|[ :|-]+\|/.test(lines[i+1]||'')){
   const row=(s,k)=>'<tr>'+s.split('|').slice(1,-1).map(c=>'<'+k+'>'+inline(c.trim())+'</'+k+'>').join('')+'</tr>';
   out.push('<table>'+row(line,'th'));i++;
   while((lines[i+1]||'').startsWith('|'))out.push(row(lines[++i],'td'));
   out.push('</table>');continue
  }
  if(/^#{1,3} /.test(line))out.push('<h2 id="line-'+i+'">'+inline(line.replace(/^#+ /,''))+'</h2>');
  else if(line.trim())out.push('<div>'+inline(line.replace(/^- /,'• '))+'</div>');
 }
 return out.join('')+(code?'</code></pre>':'');
}
function hydrate(d){
 d.local=true;d.kind='issues';
 for(const f of d.attachments)if(f.blob)f.url=URL.createObjectURL(f.blob);
 d.html=renderIssue(d.text,d.attachments,d.id);
 d.toc=d.text.split('\n').flatMap((t,i)=>/^#{1,3} /.test(t)?[{title:t.replace(/^#+ /,''),id:'line-'+i,level:2}]:[]);
 docs=[d,...docs.filter(x=>x.id!==d.id)]
}
async function loadIssues(){
 try{
 db=await new Promise((ok,no)=>{const a=indexedDB.open('engineering-issues',1);a.onupgradeneeded=()=>a.result.createObjectStore('records',{keyPath:'id'});a.onsuccess=()=>ok(a.result);a.onerror=()=>no(a.error)});
 const rows=await new Promise((ok,no)=>{const a=db.transaction('records').objectStore('records').getAll();a.onsuccess=()=>ok(a.result);a.onerror=()=>no(a.error)});
 rows.forEach(d=>{if(d.draftKey){drafts.set(d.draftKey,d.data);return}const base=docs.find(x=>x.id===d.id);if(!d.synced||!base||base.revision===d.baseRevision)hydrate(d)})
 }catch{db=null}
}
function saveLocal(d,remove){
 return new Promise((ok,no)=>{
 if(!db)return no(Error('浏览器存储不可用，请允许站点存储或导出 Markdown。'));
 const tx=db.transaction('records','readwrite');if(d)tx.objectStore('records').put(d);if(remove)tx.objectStore('records').delete('draft:'+remove);
 tx.oncomplete=()=>ok();tx.onabort=()=>no(Error('保存失败，请检查浏览器剩余空间。'))
 })
}
function addBtn(parent,title,fn,cls=''){
 const b=document.createElement('button');b.type='button';b.textContent=title;b.className=cls;b.onclick=fn;parent.append(b);return b
}
let issueTag='',issueStatus='all';
function issueListButton(){
 issueTag=tagFilter;issueStatus=statusFilter;
 const reset=addBtn($('#main .filters'),'清除条件',()=>{
  tagFilter=issueQuery='';statusFilter='all';listing('issues');$('#issueSearch').focus()
 });
 reset.id='clearIssues';reset.hidden=!(issueQuery||tagFilter||statusFilter!=='all');

 const search=document.createElement('input');
 search.type='search';search.placeholder='搜索标题、项目分类或正文';search.setAttribute('aria-label','搜索问题');search.value=issueQuery;
 search.oninput=()=>{issueQuery=search.value;listing('issues',null,true)};
 search.id='issueSearch';
 const bar=document.createElement('div');bar.className='issueActions';$('#main .filters').before(bar);bar.append(search);addBtn(bar,drafts.has('new')?'继续新建草稿':'＋ 新建问题',()=>openEditor(),'primary')
}
function issueActions(){
 const navBox=$('#nav > details:nth-of-type(2) .nest');
 if(navBox){
 const summary=navBox.previousElementSibling;
 const link=document.createElement('a');link.href='#issues';link.className='issueJump';
 link.append(...summary.childNodes);summary.append(link)
 }
 const item=docs.find(d=>d.kind==='issues'&&location.hash==='#doc/'+d.id);
 if(!item)return;
 const bar=document.createElement('div');bar.className='issueActions';$('.doc-top').append(bar);
 addBtn(bar,'编辑问题',()=>openEditor(item),'primary');
 if(item.local&&!item.synced)addBtn(bar,'发布到 GitHub',()=>openPublish(item));
 const note=document.createElement('small');note.textContent='优先级 · '+(item.priority||'中');bar.append(note);
 if(item.synced){const a=document.createElement('a');a.href='https://github.com/'+repo+'/commit/'+item.commit;a.textContent='查看提交';bar.append(a)}
}
function openEditor(d){
 draftKey=d?.id||'new';
 const recovered=drafts.get(draftKey);
 d=recovered||d;
 current=d||{id:'issue-'+crypto.randomUUID(),attachments:[]};
 files=current.attachments.map(f=>f.blob?{...f,url:URL.createObjectURL(f.blob)}:{...f});
 $('#editHeading').textContent=draftKey!=='new'?'编辑问题':'新建问题';
 $('#categoryList').innerHTML=[...new Set(docs.filter(x=>x.kind!=='references').map(x=>x.category))].map(x=>'<option value="'+esc(x)+'"></option>').join('');
 for(const [key,value] of Object.entries({issueTitle:d?.title,issueState:d?.status||'open',priority:d?.priority||'中',category:d?.category||'嵌入式开发',issueTags:d?.tags.join(', '),summaryText:customSummary(d),issueBody:d?.text??issueTemplate}))$('#'+key).value=value||'';
 updateSummaryHint();editor.classList.toggle('creating',draftKey==='new');$('#editMsg').textContent=recovered?'已恢复本机草稿':'';$('#discardDraft').hidden=!recovered;dirty=false;setPreview(false);showFiles();editor.showModal();$('.editFields').scrollTop=0;$('#issueTitle').focus()
}
function setPreview(on){
 preview=on;$('#bodyLabel').hidden=on;$('#bodyLabel').style.display=on?'none':'block';$('#previewBody').hidden=!on;
 $('#previewBtn').textContent=on?'继续编辑':'预览';
 if(on)$('#previewBody').innerHTML=renderIssue($('#issueBody').value,files,current.id)
}
$('#previewBtn').onclick=()=>setPreview(!preview);

function customSummary(d){
 if(!d||d.autoSummary===true)return '';
 const old=(d.text.split('\n').find(l=>l.trim()&&!/^[#!\[]/.test(l))||d.title).slice(0,110);
 return d.autoSummary===undefined&&d.description===old?'':d.description
}
function issueSummary(d){
 const lines=d.text.split(/\r?\n/);
 const start=lines.findIndex(l=>/^#{1,6}\s+问题描述\s*$/.test(l.trim()));
 for(const raw of lines.slice(start+1)){
  const line=raw.trim();
  if(start>=0&&/^#{1,6}\s/.test(line))break;
  if(!line||/^(#|!|\[|\x60{3})/.test(line))continue;
  return Array.from(line.replace(/\*\*|\x60/g,'')).slice(0,110).join('')
 }
 return d.title
}
function updateSummaryHint(){
 const manual=$('#summaryText').value.trim();
 $('#resetSummary').hidden=!manual;
 const hint=$('#summaryHint');
 hint.style.cssText='display:block;overflow-wrap:anywhere;margin-top:6px';
 hint.textContent=manual?'自定义摘要不会随正文变化。':'自动摘要 · '+issueSummary({text:$('#issueBody').value,title:$('#issueTitle').value})
}
$('#resetSummary').onclick=()=>{$('#summaryText').value='';queueDraft()};
editor.oninput=()=>queueDraft();

editor.oncancel=e=>{e.preventDefault();closeDraft()};
$('#closeEdit').onclick=closeDraft;
window.addEventListener('beforeunload',e=>{if(dirty&&editor.open){e.preventDefault();e.returnValue=''}});
function fileText(f){return (imageFile(f.name)?'!':'')+'['+f.name.replace(/[\[\]]/g,'')+']('+filePath(current.id,f.name)+')'}
function insertFile(f){
 setPreview(false);const body=$('#issueBody');body.setRangeText('\n\n'+fileText(f)+'\n\n',body.selectionStart,body.selectionEnd,'end');queueDraft();body.focus()
}
function showFiles(){
 const box=$('#fileList');box.replaceChildren();
 files.forEach((f,i)=>{
 const row=document.createElement('div');row.className='editFile';
 if(imageFile(f.name)){const img=new Image();img.src=f.url;img.alt=f.name;row.append(img)}
 const label=document.createElement('span');label.textContent=f.name+' · '+Math.ceil(f.size/1024)+' KB';row.append(label);
 addBtn(row,'插入正文',()=>insertFile(f));
 if(f.blob&&!f.committed)addBtn(row,'移除',()=>{files.splice(i,1);const b=$('#issueBody');b.value=b.value.replaceAll(fileText(f),'');queueDraft();showFiles();setPreview(preview)});
 box.append(row)
 })
}
function attach(batch,paste=false){
 const errors=[];
 for(const raw of batch){
 if(!/\.(png|jpe?g|gif|webp|pptx?|docx?|xlsx?|pdf|csv|txt|log|zip|c|h|md|json|vcd|sal|wfm)$/i.test(raw.name)||raw.name.startsWith('.')||/[\\/\x00-\x1f]/.test(raw.name)){errors.push('不支持 '+raw.name);continue}
 if(raw.size+files.reduce((n,f)=>n+f.size,0)>20971520){errors.push('附件总量不能超过 20 MB');continue}
 let name=raw.name.replace(/[()]/g,'_'),n=1;while(files.some(f=>f.name===name))name=n+++'-'+raw.name.replace(/[()]/g,'_');
 const blob=raw.slice(0,raw.size,imageFile(name)?'image/'+name.split('.').pop().toLowerCase().replace(/^jpg$/,'jpeg'):'application/octet-stream');
 const f={name,size:raw.size,blob,url:URL.createObjectURL(blob)};files.push(f);queueDraft();if(paste)insertFile(f)
 }
 $('#editMsg').textContent=errors.join('，');showFiles()
}
$('#pick').onchange=e=>{attach(e.target.files);e.target.value=''};
const drop=$('#dropzone');drop.tabIndex=0;drop.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('#pick').click()}};
drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')};drop.ondragleave=()=>drop.classList.remove('over');drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');attach(e.dataTransfer.files)};
editor.onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();attach(e.clipboardData.files,true)}};
function capture(partial=false){
 const read=k=>$('#'+k).value.trim();
 const d={id:current.id,baseRevision:current.baseRevision??current.revision??null,revision:current.revision||null,title:read('issueTitle'),text:$('#issueBody').value,category:read('category'),status:read('issueState'),priority:read('priority'),tags:[...new Set(read('issueTags').split(/[,，、]/).map(s=>s.trim()).filter(Boolean))],description:read('summaryText'),updated:new Date().toLocaleDateString('sv-SE'),attachments:files};
 d.autoSummary=!d.description;
 if(partial)return d;
 if(!d.title||!d.category||!d.text.trim())throw Error('请填写标题、分类和正文。');
 if(d.autoSummary)d.description=issueSummary(d);
 return d
}
function markdown(d){
 const fields=['title','category','tags','status','priority','updated','description','autoSummary'];
 return '---\n'+fields.map(k=>k+': '+JSON.stringify(d[k])).join('\n')+'\n---\n'+d.text.trimEnd()+'\n'
}
$('#exportMD').onclick=()=>{try{const d=capture(),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([markdown(d)],{type:'text/markdown'}));a.download=d.id+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);$('#editMsg').textContent='已导出正文，附件需另存。'}catch(e){$('#editMsg').textContent=e.message}};
$('#issueForm').onsubmit=async e=>{
 e.preventDefault();try{const d=capture();clearTimeout(draftTimer);draftVersion++;await saveLocal(d,draftKey);drafts.delete(draftKey);hydrate(d);dirty=false;editor.close();location.hash='doc/'+d.id;route();window.scrollTo(0,0)}catch(err){$('#editMsg').textContent=err.message}
};
function openPublish(d){
 target=d;$('#publicInfo').textContent=repo+' / main · '+d.title+' · '+d.attachments.length+' 个附件';
 $('#pubMsg').textContent='';$('#ghAuth').value='';pub.showModal()
}
pub.onclose=()=>$('#ghAuth').value='';
$('#cancelPub').onclick=()=>pub.close();
async function publishIssue(d,token){
 async function api(path,body,method=body?'POST':'GET'){
 const r=await fetch('https://api.github.com/repos/'+repo+path,{method,headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','Content-Type':'application/json'},cache:'no-store',redirect:'error',body:body?JSON.stringify(body):undefined});
 if(!r.ok)throw Error(({401:'令牌无效或已过期',403:'请检查仓库 Contents 读写权限和访问限额',404:'仓库不可访问，请检查令牌授权范围',409:'仓库发生冲突，请核对最新版本',422:'分支已更新或提交受限，请核对最新版本'})[r.status]||'GitHub 请求失败 '+r.status);
 return r.json()
 }
 const head=await api('/commits/main'), path='content/issues/'+d.id+'.md';
 const listing=await api('/git/trees/'+head.commit.tree.sha+'?recursive=1');
 if(listing.truncated)throw Error('无法核对完整目录，已停止提交。');
 const lookup=p=>listing.tree.find(x=>x.path===p)?.sha||null;
 if(lookup(path)!==d.revision)throw Error('仓库中的记录已变化，未覆盖。请导出本机版本后与仓库核对。');
 const entries=[];
 for(const f of d.attachments.filter(f=>f.blob&&!f.committed)){
 const file='attachments/'+d.id+'/'+f.name;
 if(lookup(file))throw Error('仓库已有同名文件，请重命名后重试。');
 const bytes=new Uint8Array(await f.blob.arrayBuffer());let binary='';
 for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
 const blob=await api('/git/blobs',{encoding:'base64',content:btoa(binary)});
 entries.push({path:file,mode:'100644',type:'blob',sha:blob.sha})
 }
 const md=await api('/git/blobs',{encoding:'utf-8',content:markdown(d)});
 entries.push({path,mode:'100644',type:'blob',sha:md.sha});
 const tree=await api('/git/trees',{base_tree:head.commit.tree.sha,tree:entries});
 const commit=await api('/git/commits',{message:'Update issue: '+d.title,tree:tree.sha,parents:[head.sha]});
 await api('/git/refs/heads/main',{sha:commit.sha,force:false},'PATCH');
 d.synced=true;d.revision=md.sha;d.commit=commit.sha;d.attachments.forEach(f=>f.committed=true)
}
$('#publishForm').onsubmit=async e=>{
 e.preventDefault();const token=$('#ghAuth').value.trim();$('#ghAuth').value='';
 const buttons=pub.querySelectorAll('button');buttons.forEach(b=>b.disabled=true);pub.oncancel=e=>e.preventDefault();
 $('#pubMsg').textContent='正在核对版本并提交…';
 try{
 await publishIssue(target,token);await saveLocal(target);pub.close();route()
 }catch(err){$('#pubMsg').textContent=target.synced?'已提交，但未能更新本机状态。':err.message+'。本机记录已保留。'}
 finally{buttons.forEach(b=>b.disabled=false);pub.oncancel=null}
};

const drafts=new Map();
let draftKey,draftTimer,draftVersion=0;
const discard=addBtn($('.editFoot'),'丢弃草稿',async()=>{
 if(!confirm('删除这份本机草稿和其中未保存的附件？'))return;
 clearTimeout(draftTimer);draftVersion++;
 try{await saveLocal(null,draftKey);drafts.delete(draftKey);dirty=false;editor.close();route()}
 catch(e){$('#editMsg').textContent=e.message}
});
discard.id='discardDraft';discard.hidden=true;$('#exportMD').before(discard);
function queueDraft(){
 updateSummaryHint();
 dirty=true;draftVersion++;discard.hidden=false;
 clearTimeout(draftTimer);draftTimer=setTimeout(writeDraft,450)
}
async function writeDraft(){
 if(!dirty||!editor.open)return true;
 clearTimeout(draftTimer);
 const key=draftKey,version=draftVersion,data=capture(true);
 try{
  await saveLocal({id:'draft:'+key,draftKey:key,data});
  if(version!==draftVersion)return false;
  drafts.set(key,data);dirty=false;$('#editMsg').textContent='草稿已存至本机';return true
 }catch(e){$('#editMsg').textContent='草稿未保存，请导出或重试。';return false}
}
async function closeDraft(){
 if(await writeDraft()||confirm('草稿未保存，仍要关闭吗？')){editor.close();route()}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)writeDraft()});
function statePicker(d){
 return '<select class="statePicker '+esc(d.status)+'" data-issue="'+esc(d.id)+'" aria-label="'+esc(d.title)+' 的状态">'+Object.entries(statuses).map(([v,t])=>'<option value="'+v+'" '+(v===d.status?'selected':'')+'>'+t+'</option>').join('')+'</select>'
}
function issueTable(rows){
 if(!rows.length)return list([]);
 return '<div class="list issueRows"><table><thead><tr><th>问题标题</th><th>项目分类</th><th>状态</th><th>更新日期</th></tr></thead><tbody>'+rows.map(d=>'<tr><td><a href="#doc/'+esc(d.id)+'">'+esc(d.title)+'</a>'+(drafts.has(d.id)?' <small>有草稿</small>':d.local&&!d.synced?' <small>本机</small>':'')+'</td><td>'+esc(d.category.replaceAll('/',' / '))+'</td><td>'+statePicker(d)+'</td><td>'+esc(d.updated)+'</td></tr>').join('')+'</tbody></table></div>'
}
$('#main').addEventListener('change',async e=>{
 const el=e.target;if(!el.matches('.statePicker'))return;
 const d=docs.find(x=>x.id===el.dataset.issue);if(!d)return;
 el.disabled=true;
 const next={...d,local:true,synced:false,baseRevision:d.baseRevision??d.revision,status:el.value,updated:new Date().toLocaleDateString('sv-SE')};
 try{
  await saveLocal(next);Object.assign(d,next);
  const draft=drafts.get(d.id);
  if(draft){draft.status=d.status;await saveLocal({id:'draft:'+d.id,draftKey:d.id,data:draft})}
  route()
 }catch(err){el.value=d.status;el.disabled=false;alert(err.message)}
});
