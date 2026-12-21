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
  out.push({...a,read:end.read,offset:a.read?null:a.bytes[0],data:end.read?end.bytes:a.bytes.slice(1),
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
 $('#right').innerHTML='<div class="right-block"><h4>如何看时间线</h4>关键命令按写入顺序排列。AppSel 是暂存配置，Apply 是提交请求。两者都不能单独证明切换成功。<br><br>展开任意一行可核对原始 CSV。Byte 用十进制，数据和页码用十六进制。L1–L8 为 Bank 内通道。</div><h4>数据范围</h4>仅处理当前浏览器内的文件。清除或刷新页面后释放分析结果。';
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
  el('Body').innerHTML='<div class="trIntro"><b>从总线记录还原主机操作</b><p>选择文件后，先查看 AppSel、Apply、TxDisable、DPDeinit 和 VDM 冻结请求的顺序。切到完整记录，可核对选页、寄存器轮询和读回值。</p><small>需要 Timestamp、Status、Address(7b)、RW、Data 列。原始 SCL / SDA 电平文件暂不支持。</small></div>';return
 }
 el('Name').textContent=s.name;el('Clear').hidden=false;el('Demo').hidden=true;
 const {key,tx}=s,first=tx[0].t;
 const fmt=t=>Number((t/1e6).toFixed(6)).toString();
 const data=x=>x.data.map(traceHex).join(' ');
 const offset=x=>x.offset==null?'?':x.offset+(x.data.length>1?'–'+(x.offset+x.data.length-1):'');
 const metrics=[['控制写入',new Set(key.map(x=>x.line)).size],['完整事务',tx.length],['选页写入',s.selects],['跨度 / s',((tx.at(-1).t-first)/1e9).toFixed(3)]];
 el('Body').innerHTML='<div class="trStats">'+metrics.map(([name,n])=>'<div>'+name+'<b>'+n+'</b></div>').join('')+'</div>'+
 '<p class="trNote">CMIS '+(s.revision||'版本未知')+' · 按 5.3 常用字段解码 0x50。只表示总线请求，不确认模块执行结果。'+(s.tx.some(x=>x.page==='?')?' 部分页码或地址未知，请查完整记录。':'')+'</p>'+
 '<div class="trNote">'+Object.entries(key.reduce((counts,x)=>{const name=x.label;counts[name]=(counts[name]||0)+1;return counts},{})).map(([name,n])=>esc(name)+' × '+n).join('　')+'</div>'+
 '<div class="trBar"><button id="trKey">关键命令</button><button id="trAll">完整记录</button><select id="trTime" aria-label="时间格式"><option>相对时间 / ms</option><option>原始时间</option></select></div>'+
 '<div class="trBar"><input type="search" id="trFind" placeholder="搜索命令、Byte 或数据" aria-label="搜索命令"><select id="trPage" aria-label="筛选页码"></select><select id="trDir" aria-label="读写方向"><option value="">全部方向</option><option>读</option><option>写</option><option>指针</option></select></div>'+
 '<p class="trNote" id="trCount"></p><div id="trRows"></div><div class="trBar"><button id="trPrev">上一页</button><span id="trNum"></span><button id="trNext">下一页</button></div>';
 let full=false,index=0;
 function switchMode(all){
  full=all;index=0;
  for(const id of ['Key','All'])el(id).setAttribute('aria-pressed',String((id==='All')===full));
  el('Dir').hidden=!full;el('Dir').value='';el('Find').value='';
  const pages=[...new Set((full?tx:key).map(x=>x.page))].sort();
  el('Page').innerHTML='<option value="">全部页码</option>'+pages.map(p=>'<option>'+p+'</option>').join('');
  draw()
 }
 function draw(){
  const q=el('Find').value.trim().toLowerCase(),p=el('Page').value,r=el('Dir').value;
  const list=(full?tx:key).filter(x=>(!p||p===x.page)&&(!r||r===x.kind)&&(!q||(/^\d+$/.test(q)&&x.offset!=null&&+q>=x.offset&&+q<x.offset+x.data.length)||[x.label,x.detail,offset(x),data(x),x.time].join(' ').toLowerCase().includes(q)));
  const pages=Math.max(1,Math.ceil(list.length/50));
  el('Count').textContent=list.length+(full?' 条事务':' 个控制字段')+' · Δ 为与上一条可见记录的起始时间差（ms）';
  el('Num').textContent=(index+1)+' / '+pages;el('Prev').disabled=!index;el('Next').disabled=index+1>=pages;
  el('Rows').innerHTML=list.slice(index*50,index*50+50).map((x,j)=>{
   const prev=list[index*50+j-1],v=data(x),source=x.origin||x;
   return '<details><summary><span class="trStamp">'+(el('Time').selectedIndex?esc(x.time):'+'+fmt(x.t-first))+'<small>Δ '+(prev?(x.source===prev.source?'同笔':fmt(x.t-prev.t)):'—')+'</small></span>'+
    '<span class="trTag tr'+x.kind+'">'+x.kind+'</span><span><strong>'+esc(x.label)+'</strong><small>'+esc(x.detail||'')+'</small></span>'+
    '<span class="trByte">'+x.page+' · B'+offset(x)+'<small>'+v.slice(0,23)+(v.length>23?' …':'')+'</small></span></summary>'+
    '<div class="trRaw">CSV 第 '+x.source+' 行 · '+esc(x.time)+' · 地址 0x'+traceHex(x.addr)+' · Bank '+traceHex(x.bank)+' · 起始 Byte '+offset(source)+'<pre>'+esc(x.raw)+'</pre></div></details>'
  }).join('')||'<div class="empty">'+(!full&&!key.length?'未识别到支持的控制写入，请查看完整记录。':'没有符合条件的操作。')+'</div>'
 }
 el('Key').onclick=()=>switchMode(false);el('All').onclick=()=>switchMode(true);
 for(const id of ['Find','Page','Dir'])el(id).oninput=()=>{index=0;draw()};
 el('Time').onchange=draw;
 for(const [id,d] of [['Prev',-1],['Next',1]])el(id).onclick=()=>{index+=d;draw();el('Count').scrollIntoView({block:'center'})};
 switchMode(false)
}

