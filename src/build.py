from pathlib import Path
import re, json, shutil, subprocess, html
import yaml, hashlib
from urllib.parse import quote
root=Path(__file__).resolve().parents[1]
dist=root/'dist'
dist.mkdir(exist_ok=True)
def chart(src):
    nodes={}; edges=[]
    direction='TB'
    def node(s):
        s=s.strip()
        m=re.fullmatch(r'([\w]+)(?:\[(.*?)\]|\{(.*?)\}|\((.*?)\))?',s)
        if not m: raise ValueError(f'不支持的流程图节点: {s}')
        i,a,b,c=m.groups()
        if a is not None or b is not None or c is not None: nodes[i]=(a or b or c,'diamond' if b is not None else 'box')
        elif i not in nodes: nodes[i]=(i,'box')
        return i
    for line in src.splitlines():
        line=line.strip()
        if not line: continue
        if line.startswith(('flowchart ','graph ')):
            direction={'TD':'TB','TB':'TB','LR':'LR','RL':'RL','BT':'BT'}.get(line.split()[-1],'TB'); continue
        match=re.fullmatch(r'(.+?)\s*-->\s*(?:\|([^|]+)\|\s*)?(.+)',line)
        if match:
            a,l,b=match.groups(); edges.append((node(a),node(b),l or ''))
        else: node(line)
    q=lambda x: json.dumps(x,ensure_ascii=False)
    lines=['digraph G {','graph [bgcolor="transparent",rankdir='+direction+',pad="0.2"];','node [style="rounded,filled",fillcolor="#e8eff7",color="#8ba4ba",fontcolor="#23374a",fontname="Noto Sans CJK SC",fontsize=12,margin="0.18,0.12"];','edge [color="#72869a",fontcolor="#52677a",fontname="Noto Sans CJK SC",fontsize=11];']
    lines += [f'{q(i)} [label={q(t)},shape={s}];' for i,(t,s) in nodes.items()]
    lines += [f'{q(a)} -> {q(b)} [label={q(l)}];' for a,b,l in edges]
    svg=subprocess.check_output(['dot','-Tsvg'],input=('\n'.join(lines)+'\n}').encode()).decode()
    return '<div class="diagram">'+svg[svg.index('<svg'):]+'</div>'
docs=[]
for p in sorted((root/'content').rglob('*.md')):
    raw=p.read_text()
    m=re.match(r'^---\n(.*?)\n---\n(.*)$',raw,re.S)
    meta=yaml.safe_load(m.group(1)); md=m.group(2)
    kind=p.relative_to(root/'content').parts[0]; id=p.stem
    md=re.sub(r'```mermaid\s*\n(.*?)```',lambda x:chart(x.group(1)),md,flags=re.S)
    rendered=subprocess.check_output(['pandoc','-f','markdown+tex_math_dollars+raw_html','-t','html5','--mathml','--highlight-style=tango'],input=md.encode()).decode()
    toc=[{'id':i,'title':re.sub('<[^>]+>','',t),'level':int(l)} for l,i,t in re.findall(r'<h([2-3]) id="([^"]+)">(.*?)</h\1>',rendered,re.S)]
    attachment_dir=root/'attachments'/id
    attachments=[{'name':f.name,'url':quote(f.relative_to(root).as_posix()),'size':f.stat().st_size} for f in sorted(attachment_dir.glob('*')) if f.is_file() and not f.name.startswith('.')]
    docs.append({**meta,'updated':str(meta['updated']),'id':id,'kind':kind,'html':rendered,'toc':toc,'text':m.group(2),'revision':hashlib.sha1(b'blob '+str(len(p.read_bytes())).encode()+b'\0'+p.read_bytes()).hexdigest(),'attachments':attachments})
(dist/'docs.json').write_text(json.dumps(docs,ensure_ascii=False))
for folder in ['assets','attachments']:
    if (dist/folder).exists(): shutil.rmtree(dist/folder)
    shutil.copytree(root/folder,dist/folder)
for f in ['index.html','app.js','issues.js','trace.js','style.css']:
    shutil.copy2(root/'src'/f,dist/f)
print('Built',len(docs),'documents')
