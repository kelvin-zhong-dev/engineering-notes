// Acute MSO: only the first five fields are structural. ASCII may contain literal commas.
const traceHex=n=>n==null?'?':n.toString(16).toUpperCase().padStart(2,'0');
function acuteRows(csv){
 const lines=csv.replace(/^\uFEFF/,'').split(/\r?\n/);
 const fields=s=>s.split(',',5).map(x=>x.trim().replace(/^"|"$/g,'').trim());
 const header=fields(lines[0]).join(',').replace(/\s/g,'');
 if(!/^Timestamp[^,]*,Status,Address\(7b\),RW,Data$/i.test(header))
  throw Error('请从 Acute MSO 导出 I²C 解码 CSV，包含 Timestamp、Status、Address(7b)、RW 和 Data。');
 const rows=[];let day=0,last=0;
 for(let i=1;i<lines.length;i++){
  const raw=lines[i],line=i+1;
  if(!raw.trim()||/^,,,,,,\s*\*\*\* Repetitive 1 times\s*$/i.test(raw))continue;
  const [stamp,status,address,rw,data]=fields(raw);
  const match=stamp.match(/^(\d\d?):(\d\d):(\d\d)\.(\d{3})\.(\d{3})\.(\d{3})(?:\s|$)/);
  if(!match||!['Start','Repeat Start'].includes(status)||!/^([0-7]?[a-f0-9])$/i.test(address)||!['Wr','Rd'].includes(rw)||!data||!/^(?:[a-f0-9]{2}\s+)*[a-f0-9]{2}\*?$/i.test(data))
   throw Error('第 '+line+' 行格式或应答标记不支持，已停止解析，避免误判后续页地址。');
  const [,h,m,s,ms,us,ns]=match.map(Number);
  let t=((h*60+m)*60+s)*1e9+ms*1e6+us*1e3+ns+day;
  if(last-t>43200e9){day+=86400e9;t+=86400e9}
  if(t<last)throw Error('第 '+line+' 行时间倒序，请使用原始时间顺序。');
  last=t;
  rows.push({line,raw,t,time:match[0].trim(),status,addr:parseInt(address,16),read:rw==='Rd',
   bytes:data.replace('*','').split(/\s+/).map(b=>parseInt(b,16)),flag:data.endsWith('*')})
 }
 if(!rows.length)throw Error('没有找到 I²C 事务。');
 return rows
}
function i2cTransactions(rows){
 const out=[];
 for(let i=0;i<rows.length;i++){
  const a=rows[i],b=rows[i+1],pointer=!a.read&&a.bytes.length===1;
  const pair=pointer&&!a.flag&&b?.read&&b.addr===a.addr&&b.status==='Repeat Start';
  if(pair)i++;
  const end=pair?b:a;
  out.push({...a,paired:!!pair,read:end.read,offset:a.read?null:a.bytes[0],data:end.read?end.bytes:a.bytes.slice(1),
   raw:pair?a.raw+'\n'+b.raw:a.raw,source:pair?a.line+'–'+b.line:String(a.line)})
 }
 return out
}
function cmisTimeline(tx){
 let page=null,bank=null,revision='',selects=0;
 const key=[];
 for(const x of tx){
  const a=x.offset,z=a==null?null:a+x.data.length-1;
  x.bank=bank;x.page=a==null?'?':a<128?'Lower':page==null?'?':traceHex(page)+'h';
  x.kind=x.read?'读':x.data.length?'写':'指针';
  x.label=x.read?'读取寄存器':x.data.length?'写入寄存器':'设置地址指针';
  if(x.addr!==80){x.label='其他 I²C 设备';x.page='—';continue}
  if(a==null){x.label='当前地址读 · 起始地址未知';continue}
  if(!x.data.length)continue;
  if(!x.read&&x.flag){x.label='写入带 * 标记 · 结果未确认';if(a<=127&&z>=126)page=bank=null;continue}
  if(z>255||a<128&&z>=128){x.label='跨区访问 · 请核查原始数据';page=bank=null;continue}
  if(a<=126&&z>=126)bank=x.data[126-a];
  if(a<=127&&z>=127){
   page=x.data[127-a];
   if(!x.read)selects++;
   x.label=(x.read?'读到页码 ':'Page Select → ')+traceHex(page)+'h';
  }else if(a===126)x.label='Bank Select · '+traceHex(bank)+'h';
  if(a<=1&&z>=1&&x.read)revision=traceHex(x.data[1-a]).split('').join('.');
  if(a>=128&&page==null){x.label='页码未知 · 未解码';continue}
  const names=[];
  x.data.forEach((v,i)=>{
   const n=a+i,pg=n<128?null:page;
   const mark=(name,detail='',trigger=true)=>{
    names.push(name);
    if(!x.read&&trigger)key.push({...x,offset:n,data:[v],label:name,detail,origin:x})
   };
   const mask=(yes,no)=>{
    const lanes=Array.from({length:8},(_,j)=>j+1);
    const group=on=>lanes.filter(l=>Boolean(v&(1<<(l-1)))===on).join(',');
    if(x.read){mark(yes+' 读回');return}
    mark(v===255?yes:v===0?no:yes+' / '+no,
     [v?yes+' L'+group(true):'',v!==255?no+' L'+group(false):''].filter(Boolean).join(' · '))
   };
   if(pg===0x2f&&n===144)mark(x.read?'FreezeRequest':v&128?'VDM Freeze':'VDM Unfreeze','请求位 '+(v>>7));
   if(pg===0x2f&&n===145)mark('VDM 状态','',false);
   if(pg===0x10){
    if(n===128)mask('DPDeinit','DPInit');
    if(n===130)mask('TxDisable','TxEnable');
    for(const base of [143,178]){
     const d=n-base,scs=base===143?'SCS0':'SCS1';
     if(d===0||d===1)mark((d?'ApplyImmediate':'ApplyDPInit')+(x.read?' 读回':v?'':' · 未触发'),scs+' · L'+Array.from({length:8},(_,j)=>j+1).filter(l=>v&(1<<(l-1))).join(','),v!==0);
     if(d>=2&&d<=9)mark('AppSel '+(v>>4),scs+' · L'+(d-1)+' · DataPathID '+((v>>1)&7)+' · ExplicitControl '+(v&1))
    }
   }
   if(pg===17&&n===128)mark('Data Path 状态','',false);
   if(pg===17&&n===202)mark('ConfigStatus','',false);
  });
  if(names.length)x.label=[...new Set(names)].join(' · ');
 }
 return {tx,key,revision,selects}
}

let traceSession;
function tracePage(){
 const root=$('#main');
 root.innerHTML='<div class="crumb"><a href="#tools">实用工具</a> / Acute MSO · I²C</div><h1>CMIS 通信分析</h1><section id="trace"><div class="trDrop"><input hidden type="file" accept=".csv" id="trFile"><button class="trPrimary" id="trOpen">选择 CSV</button><span id="trName">或拖放 Acute MSO 的 I²C 解码文件</span><button id="trDemo">载入模拟示例</button><button id="trClear" hidden>清除</button></div><p id="trMsg" role="status"></p><div id="trBody"></div></section>';
 $('#right').innerHTML='<div class="right-block"><h4>如何看时间线</h4>默认仅看操作与时间差。读数变化不影响流程合并，写入参数不同则分开。AppSel 是暂存配置，Apply 是提交请求。两者都不能单独证明切换成功。<br><br>展开操作可查看 7 位地址、偏移和读写步骤。切到完整记录可核对原始 CSV。Byte 用十进制，数据和页码用十六进制。L1–L8 为 Bank 内通道。</div><h4>数据范围</h4>仅处理当前浏览器内的文件。清除或刷新页面后释放分析结果。';
 const el=id=>root.querySelector('#tr'+id);
 el('Open').onclick=()=>el('File').click();
 el('File').onchange=e=>{load(e.target.files[0]);e.target.value=''};
 const drop=root.querySelector('.trDrop');
 drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')};
 drop.ondragleave=()=>drop.classList.remove('over');
 drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');load(e.dataTransfer.files[0])};
 el('Clear').onclick=()=>{traceSession=null;tracePage()};
 el('Demo').onclick=()=>parse('模拟示例 · 非实际抓包','Timestamp (h:m:s.ms.us.ns dur),Status,Address(7b),RW,Data,ASCII,Information\n'+
 ['7F 10','82 FF','80 FF','91 20 20 20 20','8F 0F','80 F0','82 F0'].map((d,i)=>'10:00:00.0'+i+'0.000.000 0,Start,50,Wr,'+d+',,').join('\n'));
 async function load(f){
  if(!f)return;
  if(f.size>32*1024*1024){el('Msg').textContent='文件超过 32 MB，请分段导出。';return}
  const dest=el('Body');
  el('Msg').textContent='正在读取…';
  try{const text=await f.text();if(dest===el('Body'))parse(f.name,text)}
  catch{if(dest===el('Body'))el('Msg').textContent='文件读取失败，请重新选择。'}
 }
 function parse(name,text){
  try{
   const rows=acuteRows(text);
   traceSession={...cmisTimeline(i2cTransactions(rows)),name};
   tracePage()
  }catch(e){el('Msg').textContent=e.message+(traceSession?' 下方仍为上一份文件。':'')}
 }
 const s=traceSession;
 el('Msg').textContent='只在本机解析 · 仅限 Acute MSO 的 I²C 解码 CSV（7 位地址，≤ 32 MB）';
 if(!s){
  el('Body').innerHTML='<div class="trIntro"><b>从总线记录还原主机操作</b><p>选择文件后，先查看合并后的操作流程和时间差。切到完整记录，可核对选页、寄存器轮询和读回值。</p><small>需要 Timestamp、Status、Address(7b)、RW、Data 列。原始 SCL / SDA 电平文件暂不支持。</small></div>';return
 }
 el('Name').textContent=s.name;el('Clear').hidden=false;el('Demo').hidden=true;
 const {tx}=s,first=tx[0].t;
 const fmt=t=>Number((t/1e6).toFixed(6)).toString();
 const data=x=>x.data.map(traceHex).join(' ');
 const offset=x=>x.offset==null?'?':x.offset+(x.data.length>1?'–'+(x.offset+x.data.length-1):'');
 el('Body').innerHTML='<div class="trBar"><button id="trFlow">操作流程</button><button id="trAll">完整记录</button></div><div id="trOps"></div><div id="trDetail"><div class="trBar"><select id="trTime" aria-label="时间格式"><option>相对时间 / ms</option><option>原始时间</option></select></div>'+
 '<div class="trBar"><input type="search" id="trFind" placeholder="搜索命令、Byte 或数据" aria-label="搜索命令"><select id="trPage" aria-label="筛选页码"></select><select id="trDir" aria-label="读写方向"><option value="">全部方向</option><option>读</option><option>写</option><option>指针</option></select></div>'+
 '<p class="trNote" id="trCount"></p><div id="trRows"></div><div class="trBar"><button id="trPrev">上一页</button><span id="trNum"></span><button id="trNext">下一页</button></div></div>';
 let index=0;
 function switchMode(all){
  const flow=all===null;
  el('Flow').setAttribute('aria-pressed',String(flow));el('Ops').hidden=!flow;el('Detail').hidden=flow;
  index=0;
  el('All').setAttribute('aria-pressed',String(!flow));
  if(flow){if(!el('Ops').childElementCount)showFlows(el('Ops'),s);return}
  el('Dir').value='';el('Find').value='';
  const pages=[...new Set(tx.map(x=>x.page))].sort();
  el('Page').innerHTML='<option value="">全部页码</option>'+pages.map(p=>'<option>'+p+'</option>').join('');
  draw()
 }
 function draw(){
  const q=el('Find').value.trim().toLowerCase(),p=el('Page').value,r=el('Dir').value;
  const list=tx.filter(x=>(!p||p===x.page)&&(!r||r===x.kind)&&(!q||(/^\d+$/.test(q)&&x.offset!=null&&+q>=x.offset&&+q<x.offset+x.data.length)||[x.label,x.detail,offset(x),data(x),x.time].join(' ').toLowerCase().includes(q)));
  const pages=Math.max(1,Math.ceil(list.length/50));
  el('Count').textContent=list.length+' 条事务'+' · Δ 为与上一条可见记录的起始时间差（ms）';
  el('Num').textContent=(index+1)+' / '+pages;el('Prev').disabled=!index;el('Next').disabled=index+1>=pages;
  el('Rows').innerHTML=list.slice(index*50,index*50+50).map((x,j)=>{
   const prev=list[index*50+j-1],v=data(x),source=x.origin||x;
   return '<details><summary><span class="trStamp">'+(el('Time').selectedIndex?esc(x.time):'+'+fmt(x.t-first))+'<small>Δ '+(prev?(x.source===prev.source?'同笔':fmt(x.t-prev.t)):'—')+'</small></span>'+
    '<span class="trTag tr'+x.kind+'">'+x.kind+'</span><span><strong>'+esc(x.label)+'</strong><small>'+esc(x.detail||'')+'</small></span>'+
    '<span class="trByte">'+x.page+' · B'+offset(x)+'<small>'+v.slice(0,23)+(v.length>23?' …':'')+'</small></span></summary>'+
    '<div class="trRaw">CSV 第 '+x.source+' 行 · '+esc(x.time)+' · 地址 0x'+traceHex(x.addr)+' · Bank '+traceHex(x.bank)+' · 起始 Byte '+offset(source)+'<pre>'+esc(x.raw)+'</pre></div></details>'
  }).join('')||'<div class="empty">'+'没有符合条件的操作。'+'</div>'
 }
el('All').onclick=()=>switchMode(true);
 for(const id of ['Find','Page','Dir'])el(id).oninput=()=>{index=0;draw()};
 el('Time').onchange=draw;
 for(const [id,d] of [['Prev',-1],['Next',1]])el(id).onclick=()=>{index+=d;draw();el('Count').scrollIntoView({block:'center'})};
 el('Flow').onclick=()=>switchMode(null);switchMode(null)
}

// CMIS 5.3: describe fields covered by a read, never infer a returned value or host intent.
function readAction(x){
 const a=x.offset,b=a+x.data.length-1;
 const fields={
  Lower:[[0,2,'模块标识与版本'],[3,3,'模块状态'],[4,13,'告警标志'],[14,15,'温度'],[16,17,'VCC'],[18,25,'辅助监控'],[85,85,'介质类型'],[86,117,'应用能力'],[126,126,'Bank 选择'],[127,127,'页码']],
  '00h':[[129,189,'厂商信息'],[190,197,'生产日期']],
  '10h':[[128,128,'DPDeinit'],[130,130,'TxDisable'],[145,152,'AppSel 暂存配置'],[180,187,'AppSel 暂存配置 1']],
  '11h':[[128,131,'Data Path 状态'],[154,169,'Tx 光功率'],[170,185,'Tx 偏置电流'],[186,201,'Rx 光功率'],[202,205,'ConfigStatus'],[206,213,'当前 AppSel']],
  '2Fh':[[144,144,'冻结请求位'],[145,145,'VDM 状态']]
 };
 const names=(fields[x.page]||[]).filter(([l,h])=>a<=h&&b>=l).map(f=>f[2]);
 const page=x.page==='Lower'?'下半页':x.page==='?'?'未知页':x.page;
 if(a===0&&b===63&&x.page==='Lower')return '读取模块状态、温度、VCC 等';
 if(names.length)return '读取 '+names.join('、')+(x.data.length>=32?' 等（'+page+'）':'');
 const pages={'01h':'模块能力','02h':'告警阈值','13h':'诊断控制','14h':'诊断结果','24h':'VDM 监控','25h':'VDM 监控','26h':'VDM 监控','2Ch':'VDM 标志','2Dh':'VDM 告警掩码'};
 return '读取 '+(pages[x.page]||'寄存器')+'（'+page+' · B'+a+(a===b?'':'–'+b)+'）'
}
function operationFlows(s){
 const fields=new Map();
 for(const k of s.key){
  if(!fields.has(k.line))fields.set(k.line,[]);
  fields.get(k.line).push(k)
 }
 const ops=[];
 for(const x of s.tx){
  const a=x.offset,cmis=x.addr===80,lower=cmis&&x.page==='Lower';
  const select=lower&&a===127&&x.data.length===1;
  const changes=fields.get(x.line)||[];
  let label=x.label;
  if(!cmis)label=(x.read?'读取':'写入')+'设备 0x'+traceHex(x.addr)+' · B'+(a??'?');
  else if(x.read&&a!=null)label=readAction(x);
  else if(changes.length){
   const app=changes.filter(k=>k.label.startsWith('AppSel'));
   const identical=app.length>1&&app.length===changes.length&&app.every(k=>k.data[0]===app[0].data[0]&&k.offset-app[0].offset<8);
   if(identical){
    const lane=app[0].offset-(app[0].offset>=180?179:144);
    label='暂存 '+app[0].label+' · L'+lane+'–'+(lane+app.length-1)+' · DataPathID '+((app[0].data[0]>>1)&7)+' · ExplicitControl '+(app[0].data[0]&1)
   }else label=changes.map(k=>{
    if(k.label.startsWith('AppSel'))return '暂存 '+k.label+'（'+k.detail+'）';
    if(k.label.startsWith('VDM'))return k.label==='VDM Freeze'?'请求冻结 VDM':'请求解除 VDM 冻结';
    return k.label.startsWith('Apply')?'提交 '+k.label+' · '+k.detail:'设置 '+k.detail
   }).join('；')
  }else if(select&&!x.flag)label='切换到 Page '+traceHex(x.data[0])+'h';
  else if(!x.read&&!x.flag)label=(x.data.length?'写入 ':'设置地址指针 ')+x.page+' · B'+a+(x.data.length?' ← '+x.data.map(traceHex).join(' '):'');
  const sig=[x.addr,x.page,x.page==='Lower'?'':x.bank,x.kind,a,x.data.length,x.read?'':x.data.join('.'),x.flag].join('/');
  ops.push({transaction:x,label,sig,t:x.t,read:x.read,pageCheck:select&&x.read,
   scan:lower&&x.read&&a===0&&x.data.length>=32,
   vdm:select&&!x.read&&!x.flag&&x.data[0]===47,
   freeze:changes.some(k=>k.label==='VDM Freeze'),release:changes.some(k=>k.label==='VDM Unfreeze'),
   status:x.page==='2Fh'&&x.read&&a===145})
 }
 // Optional page pointer checks remain in the full trace.
 const steps=ops.some(o=>!o.pageCheck)?ops.filter(o=>!o.pageCheck):ops;
 steps.forEach((o,i)=>{o.order=i;o.dt=i?o.t-steps[i-1].t:null});
 const groups=[],seen=new Map();
 function add(part,type){
  if(!part.length)return;
  const signature=part.map(o=>o.sig).join('|');
  let g=seen.get(signature);
  if(!g){g={type,runs:[]};seen.set(signature,g);groups.push(g)}
  g.runs.push(part)
 }
 function segment(part,type){
  if(type||part.length<2){add(part,type);return}
  // Repeated transaction sequences, including consecutive single-register polls.
  let i=0,from=0;
  while(i<part.length){
   let width=0;
   for(let w=1;w<=128&&i+2*w<=part.length;w++){
    if(part[i].sig!==part[i+w].sig)continue;
    let n=1;while(n<w&&part[i+n].sig===part[i+w+n].sig)n++;
    if(n===w){width=w;break}
   }
   if(!width){i++;continue}
   add(part.slice(from,i),'');
   const pattern=part.slice(i,i+width);
   while(i+width<=part.length&&pattern.every((o,j)=>o.sig===part[i+j].sig)){
    add(part.slice(i,i+width),'');i+=width
   }
   from=i
  }
  add(part.slice(from),'')
 }
 let start=0,type='';
 for(let i=0;i<steps.length;i++){
  const o=steps[i];
  if(o.scan||o.vdm&&(steps[i+1]?.freeze||steps[i+2]?.freeze)){
   segment(steps.slice(start,i),type);start=i;type=o.scan?'常规轮询':'VDM 采集'
  }
  if(type==='VDM 采集'&&o.release){
   if(steps[i+1]?.status)i++;
   add(steps.slice(start,i+1),type);start=i+1;type=''
  }
 }
 segment(steps.slice(start),type);
 return groups
}
function flowTimeline(groups){
 return groups.flatMap((g,group)=>g.runs.map((run,round)=>({group,round,start:run[0]})))
  .sort((a,b)=>a.start.order-b.start.order)
  .map((event,i,events)=>({...event,gap:i?event.start.t-events[i-1].start.t:null}))
}
function busSteps(x){
 const address='0x'+traceHex(x.addr);
 const steps=[[x.status==='Repeat Start'?'Repeated START':'START','']];
 if(!x.read||x.paired){
  steps.push(['Write Slave Address',address],['Write Byte Offset','0x'+traceHex(x.offset)]);
  if(!x.read&&x.data.length)steps.push(['Write Data',x.data.map(v=>'0x'+traceHex(v)).join(' ')]);
 }
 if(x.read){
  if(x.paired)steps.push(['Repeated START','']);
  steps.push(['Read Slave Address',address],['Read Data',x.data.length+(x.data.length===1?' Byte':' Bytes')]);
 }
 return steps
}
function busOperation(o,elapsed){
 const steps=busSteps(o.transaction).map(([action,arg])=>'<li><span>'+action+'</span><code>'+arg+'</code></li>').join('');
 return '<details class="busOp"><summary class="opRow"><span><i class="'+(o.read?'opRead':'opWrite')+'"></i>'+esc(o.label)+'</span><time>'+elapsed(o.dt)+'</time></summary><ol>'+steps+'</ol></details>'
}
function showFlows(box,s,all=false,active=0){
 const groups=operationFlows(s);
 const elapsed=ns=>ns==null?'—':Number((ns/1e6).toFixed(6))+' ms';
 const events=flowTimeline(groups),cards=[],railTitle=g=>g.type||(g.runs.length>1?'重复操作':'操作序列');
 box.innerHTML='<section class="flowTop"><div class="flowHead"><strong>整体执行时间线</strong><button aria-label="上一次流程">←</button><button aria-label="下一次流程">→</button></div><p class="trNote">按实际顺序排列，间隔从上一次流程开始算起。点击查看该轮步骤。</p><div class="flowRail"></div></section><div class="flowTools"><span class="trNote">点击操作查看 I²C 步骤。间隔按相邻操作起点计算，省略单独回读页码。</span></div>';
 const rail=box.querySelector('.flowRail'),[back,next]=box.querySelectorAll('.flowHead button');
 const gap=t=>t===null?'起点':t>=1e9?'+'+Number((t/1e9).toFixed(6))+' s':'+'+elapsed(t);
 rail.innerHTML=events.map(({group,round,gap:t},i)=>'<button class="flowNode" data-tone="'+group%4+'"><span>'+railTitle(groups[group])+' · 第 '+(round+1)+' 轮</span><time>'+gap(t)+'</time></button>').join('');
 const toggle=document.createElement('button');
 toggle.textContent=all?'合并重复流程':'按时间展开全部操作';
 toggle.onclick=()=>showFlows(box,s,!all,active);box.querySelector('.flowTools').append(toggle);
 function choose(i,jump=true){
  if(!events[i])return;
  if(all&&jump){showFlows(box,s,false,i);return}
  rail.children[active]?.removeAttribute('aria-current');
  active=i;
  const node=rail.children[i];
  node.setAttribute('aria-current','step');
  rail.scrollLeft=node.offsetLeft-(rail.clientWidth-node.offsetWidth)/2;
  back.disabled=i===0;next.disabled=i===events.length-1;
  if(all)return;
  const {group,round}=events[i],target=cards[group];
  target.select.selectedIndex=round;target.render();
  for(const c of cards)c.card.classList.toggle('flowChosen',c===target);
  if(jump||i)box.querySelector('.flowTools').after(target.card)
 }
 rail.onclick=e=>{const b=e.target.closest('button');if(b)choose(Array.prototype.indexOf.call(rail.children,b))};
 back.onclick=()=>choose(active-1);next.onclick=()=>choose(active+1);
 const visible=all?[{type:'全部操作',runs:[groups.flatMap(g=>g.runs).flat().sort((a,b)=>a.order-b.order)]}]:groups;
 for(const [index,g] of visible.entries()){
  const card=document.createElement('section');card.className='opCard';
  const title=g.type||(g.runs.length>1?'重复操作':'操作序列');
  card.innerHTML='<div class="opHead"><strong>'+title+(all?'':'（共 '+g.runs.length+' 次）')+'</strong><select aria-label="选择流程 '+(index+1)+' 的轮次"></select></div><div class="opList"></div>';
  const select=card.querySelector('select'),list=card.querySelector('.opList');
  select.hidden=g.runs.length===1;
  select.innerHTML=g.runs.map((_,i)=>'<option>第 '+(i+1)+' / '+g.runs.length+' 轮</option>').join('');
  function render(){
   const run=g.runs[select.selectedIndex];let shown=0;
   list.innerHTML='<div class="opRow opCaption"><span>交换机操作</span><span>距上一步</span></div>';
   function more(){
    const end=Math.min(run.length,shown+80);
    list.insertAdjacentHTML('beforeend',run.slice(shown,end).map(o=>busOperation(o,elapsed)).join(''));
    shown=end;
    if(shown<run.length){const b=document.createElement('button');b.textContent='继续展开';b.onclick=()=>{b.remove();more()};list.append(b)}
   }
   more()
  }
  cards.push({card,select,render});
  select.onchange=()=>choose(events.findIndex(e=>e.group===index&&e.round===select.selectedIndex));
  render();box.append(card)
 }
 choose(active,false)

}
