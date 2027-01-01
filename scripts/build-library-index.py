import json, pathlib, unicodedata, re, collections
p=pathlib.Path(__file__).resolve().parents[1]/'data'
def rd(f):return json.loads((p/f).read_text())
hsk={r[0]:r for r in rd('hsk.json') if not r[7]}
aliases={}
for k,r in hsk.items():
 t=r[1]
 if t!=k and len(t)==len(k):aliases[t]=k if t not in aliases else None
meta=rd('hsk-meta.json')['multi']
def norm(s):return re.sub(r"[\s’'\-()]","",unicodedata.normalize('NFC',''.join(s) if isinstance(s,list) else s).lower())
out=[]
for f in ['three-body.json','bras-cubas.json','djavan.json']:
 d=rd(f); b=d['book']; ch=b.pop('chapters',None)
 if ch is None:ch=[c for part in d['parts'] for c in rd(part)]
 sizes=[sum(len(x[0]) for x in c['paras']) for c in ch]
 counts=collections.Counter(); dist=[0]*4
 for c in ch:
  for line in c['tokens']:
   for _,__,k,py in line:
    counts[k]+=1; r=hsk.get(k) or hsk.get(aliases.get(k)); l=r[3] if r else 0
    m=meta.get(r[0]) if r else None
    if m and py:
     exact=[x[1] for x in m['readings'] if x[0]==2 and norm(x[2])==norm(py)]
     l=min(exact or m['levels'][0] or [0])
    dist[3 if not l else 0 if l<=2 else 1 if l<=4 else 2]+=1
 b.update({'sourceFile':f,'sizes':sizes,'chapterIndex':[{'label':c.get('label',''),'labelPt':c.get('labelPt','')} for c in ch],'coverageIndex':{'entries':list(counts.items()),'dist':dist,'n':sum(counts.values())}})
 out.append(b)
(p/'library-index.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')))
print([(b['id'],b['coverageIndex']['n'],len(b['sizes'])) for b in out])
