/* HSK Books — lógica de leitura, biblioteca, vocabulário e revisão. */
(async function initializeReader() {
'use strict';

// Corpus is versioned independently from the UI and cached only after successful JSON decoding.
// Browser cache failures (private mode / quota) never prevent network use.
const CORPUS_CACHE='hsk-books-corpus-20270101-harden';
async function loadJSON(path) {
  const url=path+(path.includes('?')?'&':'?')+'v=20270101-harden';let cache;
  try{cache=await window.caches?.open(CORPUS_CACHE);const prior=await cache?.match(url);if(prior)return await prior.json()}catch{}
  const response=await fetch(url);
  if(!response.ok)throw new Error(path+': HTTP '+response.status);
  const copy=cache?response.clone():null,data=await response.json();
  if(copy)cache.put(url,copy).catch(()=>{});
  return data;
}
async function loadBras(){
  const data=await loadJSON('./data/bras-cubas.json');
  const [chunks,alignmentParts]=await Promise.all([
    Promise.all(data.parts.map(p=>loadJSON('./data/'+p))),
    Promise.all(Array.from({length:5},(_,i)=>loadJSON('./data/bras-alignment-'+String(i+1).padStart(2,'0')+'.json')))
  ]);
  data.book.chapters=chunks.flat();
  const alignment=alignmentParts.flat();
  if(data.book.chapters.length!==161||alignment.length!==161)throw Error('Dados incompletos de Brás Cubas');
  // Keep the original Portuguese intact, while giving each small clause its own offsets.
  data.book.chapters.forEach((c,i)=>{
    if(c.paras.length!==alignment[i].length)throw Error('Alinhamento incompatível no capítulo '+i);
    c.alignment=alignment[i];
    c.translation=c.alignment.map(([pt,ranges],j)=>{
      let a=0,p=0;const result=ranges.map(([end,ptEnd])=>{
        if(end<=a||ptEnd<=p)throw Error('Intervalo de tradução inválido');
        const segment=[a,end,pt.slice(p,ptEnd).trim()];a=end;p=ptEnd;return segment;
      });
      if(a!==c.paras[j][1].length||p!==pt.length)throw Error('Alinhamento incompleto');
      return result;
    });
  });
  return data;
}
const [bookData,dictionaryData,hskRows,hskMeta,libraryIndex]=await Promise.all([
 loadJSON('./data/books.json'),loadJSON('./data/dictionary.json'),loadJSON('./data/hsk.json'),loadJSON('./data/hsk-meta.json'),loadJSON('./data/library-index.json')
]);
const DATA={...bookData,...dictionaryData};
const D=DATA.dict, LEX=DATA.lex, FRAG=DATA.fragments, $=id=>document.getElementById(id);
/* Local HSK dictionary, imported texts and file parsing. */
const HSK=(()=>{
 const words=new Map(),chars=new Map(),wordAliases=new Map(),charAliases=new Map();
 for(const r of hskRows)(r[7]?chars:words).set(r[0],r);
 // A traditional variant may have multiple simplified forms. Never resolve an
 // ambiguous variant to an arbitrary word, and never override an exact match.
 for(const [table,aliases] of [[words,wordAliases],[chars,charAliases]]){
  for(const r of table.values()){const t=r[1];if(t===r[0]||t.length!==r[0].length)continue;
   if(!aliases.has(t))aliases.set(t,r[0]);else if(aliases.get(t)!==r[0])aliases.set(t,null);
  }
  if(table.has('只')&&!table.has('隻'))aliases.set('隻','只');
 }
 return {words,chars,wordAliases,charAliases}
})();
function hskKey(key,table=HSK.words){
 if(table.has(key))return key;return (table===HSK.words?HSK.wordAliases:HSK.charAliases).get(key)||key
}
function hskRow(key,table=HSK.words){return table.get(hskKey(key,table))}
const pinyinKey=ps=>String(Array.isArray(ps)?ps.join(''):ps||'').normalize('NFC').toLowerCase().replace(/[\s’'\-()]/g,'');
function checkLevel(key,e){
 const row=hskRow(key),ch=hskRow(key,HSK.chars);
 e.l2=row?.[3]||0;e.l3=row?.[4]||0;
 const info=row&&hskMeta.multi[row[0]];
 e.levels=info?.levels||[[e.l2].filter(Boolean),[e.l3].filter(Boolean)];
 if(row&&e.l2+e.l3>0)e.charFallback=false;
 if(ch)e.char=[ch[3],ch[4]];else delete e.char;
 return e
}
function ensureCatalogEntry(key){
 const row=hskRow(key);if(!row)return LEX[key];
 key=row[0];let e=LEX[key];
 if(!e){e=LEX[key]={s:key,t:row[1],py:row[2],pos:row[5],pt:row[6],charFallback:false}}
 else{if(!e.pt?.length)e.pt=row[6];if(!e.py?.length)e.py=row[2]}
 return checkLevel(key,e)
}
function contextLevel(key,entry,py){
 const row=hskRow(key),meta=row&&hskMeta.multi[row[0]];
 if(!meta||!py?.length)return entry;
 const readings=meta.readings,k=pinyinKey(py),levels=[],bySpelling=[];
 for(const v of [2,3]){
  const rs=readings.filter(x=>x[0]===v),exact=rs.filter(x=>pinyinKey(x[2])===k);
  if(exact.length){levels.push([...new Set(exact.map(x=>x[1]))].sort((a,b)=>a-b));bySpelling.push(false)}
  else{levels.push(meta.levels[v-2]);bySpelling.push(rs.length>0&&meta.levels[v-2].length>0)}
 }
 return {...entry,levels,l2:levels[0][0]||0,l3:levels[1][0]||0,bySpelling};
}
function matchesLevel(e,field,n){if(!e)return false;return (e.levels?.[field==='l2'?0:1]||[e[field]]).includes(Number(n))}
for(const [key,e] of Object.entries(LEX))checkLevel(key,e);
function segmentImport(text){
 let simp='',trad='',tokens=[],i=0;const H=/[\u3400-\u9fff〇]/;
 while(i<text.length){let ch=text[i];if(!H.test(ch)){simp+=ch;trad+=ch;i++;continue}
 let key='',r=null,original='';
 for(let len=Math.min(12,text.length-i);len>=1;len--){let q=text.slice(i,i+len),k=LEX[q]?q:hskKey(q);if(!Array.from(q).every(c=>H.test(c)))continue;if(LEX[k]||HSK.words.has(k)){key=k;r=HSK.words.get(k);original=q;break}}
 if(!key){key=hskKey(ch,HSK.chars);original=ch;r=HSK.chars.get(key)}
 let entry=LEX[key];if(!entry){entry={s:key,t:r?.[1]||original,py:r?.[2]||[],l2:r&&!r[7]?r[3]:0,l3:r&&!r[7]?r[4]:0,pos:r?.[5]||'',pt:r?.[6]?.length?r[6]:['Tradução indisponível'],charFallback:!r||r[7]};if(r?.[7])entry.char=[r[3],r[4]];LEX[key]=entry}
 checkLevel(key,entry);let t=entry.t&&entry.t.length===key.length?entry.t:original;let s=key.length===original.length?key:original;
 let py=entry.py?.length===s.length?entry.py:Array.from(s,c=>HSK.chars.get(c)?.[2]?.[0]||'');
 for(let j=0;j<t.length;j++){let c=t[j],sc=s[j],row=HSK.chars.get(sc);if(!D[c])D[c]=[row?.[2]?.[0]||py[j]||'',row?.[6]?.[0]||'Tradução indisponível','',sc];if(row&&!DATA.charLevels[sc])DATA.charLevels[sc]=[row[3],row[4]]}
 tokens.push([i,i+s.length,key,py]);simp+=s;trad+=t;i+=original.length
 }
 return {pair:[trad,simp],tokens}
}
function hydrateImport(raw){
 let title=String(raw.title||'Texto importado').slice(0,150),zhTitle=String(raw.zhTitle||title).slice(0,150),t=segmentImport(zhTitle),ps=raw.lines,chapters=[];
 for(let offset=0;offset<ps.length;offset+=raw.kind==='song'?ps.length:35){let chunk=ps.slice(offset,offset+(raw.kind==='song'?ps.length:35));let c={label:String(chapters.length+1),paras:[],translation:[],tokens:[]};for(let l of chunk){let z=segmentImport(l[0]);c.paras.push(z.pair);c.tokens.push(z.tokens);c.translation.push(Array.isArray(l[2])&&l[2].length&&l[2].every((x,j)=>Array.isArray(x)&&x.length===3&&Number.isInteger(x[0])&&Number.isInteger(x[1])&&x[1]>x[0]&&x[0]===(j?l[2][j-1][1]:0)&&typeof x[2]==='string')&&l[2].at(-1)[1]===z.pair[1].length?l[2]:l[1]?[[0,z.pair[1].length,l[1]]]:[])}chapters.push(c)}
 return {id:raw.id,kind:raw.kind||'story',imported:true,title,zhTitle:t.pair,creator:raw.creator||'Conteúdo importado',author:['',''],authorTokens:[],titleTokens:t.tokens,year:'',summary:'Conteúdo importado localmente',sourceLabel:'Importação local',chapters}
}
function validateRaw(raw){return raw&&typeof raw.id==='string'&&/^local-[a-z0-9-]+$/.test(raw.id)&&typeof raw.title==='string'&&Array.isArray(raw.lines)&&raw.lines.length>0&&raw.lines.length<=3000&&raw.lines.every(l=>Array.isArray(l)&&typeof l[0]==='string'&&l[0].length<=10000&&typeof l[1]==='string'&&l[1].length<=20000)&&raw.lines.reduce((a,l)=>a+l[0].length+l[1].length,0)<=400000}
function parseCSV(text){let out=[],row=[],v='',quoted=false;let delimiter=text.split(/\r?\n/)[0].includes(';')?';':',';for(let i=0;i<text.length;i++){let c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){v+='"';i++}else quoted=!quoted}else if(c===delimiter&&!quoted){row.push(v);v=''}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(v);if(row.some(Boolean))out.push(row);row=[];v=''}else v+=c}row.push(v);if(row.some(Boolean))out.push(row);if(quoted)throw Error('Aspas não fechadas no CSV.');let header=out[0]?.map(x=>x.trim().toLowerCase())||[],zh=header.findIndex(x=>/hanzi|chinese|mandarim|中文|chinês|chines/.test(x)),pt=header.findIndex(x=>/portugu|tradu|pt-br/.test(x));if(zh>=0)out.shift();else zh=0;return out.map(r=>[r[zh]||'',pt>=0?r[pt]||'':header.some(x=>/pinyin|pinying|english|inglês/.test(x))?'':r[1]||'']).filter(r=>han.test(r[0]))}
function linesFromText(s){return s.replace(/^\uFEFF/,'').split(/\r?\n/).map(v=>v.trim()).filter(Boolean)}
/* ZIP central directory, standard EPUB compression using browser's raw deflate. No network. */
async function unzipEPUB(file){if(file.size>25*1024*1024)throw Error('EPUB acima de 25 MB.');let a=new Uint8Array(await file.arrayBuffer()),v=new DataView(a.buffer),end=-1;
 for(let i=a.length-22;i>=Math.max(0,a.length-65557);i--)if(v.getUint32(i,true)===0x06054b50){end=i;break}
 if(end<0)throw Error('EPUB inválido.');let count=v.getUint16(end+10,true),off=v.getUint32(end+16,true),files=new Map(),dec=new TextDecoder();if(count>4000)throw Error('EPUB muito grande.');
 for(let i=0;i<count;i++){if(v.getUint32(off,true)!==0x02014b50)throw Error('ZIP inválido.');let method=v.getUint16(off+10,true),size=v.getUint32(off+20,true),uncomp=v.getUint32(off+24,true),nl=v.getUint16(off+28,true),ex=v.getUint16(off+30,true),com=v.getUint16(off+32,true),loc=v.getUint32(off+42,true),name=dec.decode(a.slice(off+46,off+46+nl));files.set(name,{method,size,uncomp,loc});off+=46+nl+ex+com}
 async function get(name){let e=files.get(name);if(!e)throw Error('Arquivo interno do EPUB ausente: '+name);if(e.uncomp>8*1024*1024)throw Error('Capítulo muito grande.');let o=e.loc+30+v.getUint16(e.loc+26,true)+v.getUint16(e.loc+28,true),bytes=a.slice(o,o+e.size);if(e.method===8){let stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));let reader=stream.getReader(),chunks=[],n=0;while(true){let z=await reader.read();if(z.done)break;n+=z.value.length;if(n>8*1024*1024){reader.cancel();throw Error('Capítulo muito grande.')}chunks.push(z.value)}return new TextDecoder().decode(await new Blob(chunks).arrayBuffer())}if(e.method!==0)throw Error('Compressão não suportada.');return dec.decode(bytes)}
 let parser=new DOMParser(),xml=parser.parseFromString(await get('META-INF/container.xml'),'application/xml'),opf=xml.getElementsByTagNameNS('*','rootfile')[0]?.getAttribute('full-path');if(!opf)throw Error('EPUB sem manifesto.');let doc=parser.parseFromString(await get(opf),'application/xml'),base=opf.slice(0,opf.lastIndexOf('/')+1),manifest=new Map(Array.from(doc.getElementsByTagNameNS('*','item')).map(x=>[x.getAttribute('id'),x.getAttribute('href')])),lines=[];
 function path(h){let parts=[];for(let x of (base+decodeURIComponent(h.split('#')[0])).split('/')){if(x==='..')parts.pop();else if(x&&x!=='.')parts.push(x)}return parts.join('/')}
 for(const item of doc.getElementsByTagNameNS('*','itemref')){let href=manifest.get(item.getAttribute('idref'));if(!href)continue;let html=parser.parseFromString(await get(path(href)),'text/html');html.querySelectorAll('script,style,nav,svg,rt,rp').forEach(e=>e.remove());let nodes=html.querySelectorAll('p,h1,h2,h3,li,blockquote');let block=nodes.length?Array.from(nodes).filter(x=>!x.querySelector('p,h1,h2,h3,li,blockquote')).map(x=>x.textContent):[html.body.textContent];for(const txt of block)if(han.test(txt)&&txt.trim())lines.push(txt.trim());if(lines.join('').length>380000)throw Error('EPUB muito longo; importe uma parte por vez.')}
 return {title:doc.getElementsByTagNameNS('*','title')[0]?.textContent||file.name.replace(/\.epub$/i,''),lines:lines.map(z=>[z,''])}
}
function field(p,label,el){let div=document.createElement('div');div.className='apex-field';let l=document.createElement('label');l.textContent=label;let id='field-'+Math.random().toString(36).slice(2);el.id=id;l.htmlFor=id;div.append(l,el);p.append(div);return el}
function input(placeholder='',area=false){let e=document.createElement(area?'textarea':'input');e.className='apex-input';e.placeholder=placeholder;return e}
let importDraft=null;
function importPanel(){openPanel('import','Adicionar conteúdo','EPUB, TXT, CSV ou texto colado · offline');let p=$('panel'),title=field(p,'Título',input('Nome da obra')),zhTitle=field(p,'Título em mandarim (opcional)',input('中文标题')),kind=document.createElement('select');kind.className='apex-input';for(let [v,l] of [['story','Texto / conto / livro'],['song','Música · letra fornecida']]){let o=document.createElement('option');o.value=v;o.textContent=l;kind.append(o)}field(p,'Tipo',kind);
 let file=document.createElement('input');file.type='file';file.accept='.epub,.txt,.csv,text/plain,text/csv,application/epub+zip';field(p,'Importar arquivo (opcional)',file);
 let zh=field(p,'Texto em mandarim',input('Cole um parágrafo por linha',true)),pt=field(p,'Português (opcional, uma linha correspondente a cada linha chinesa)',input('Cole a tradução fornecida',true)),status=document.createElement('p');status.className='apex-error';status.setAttribute('role','alert');p.append(status);let loading=false;
 title.required=true;zh.required=true;const draftKey=KEY+'.importDraft';let draft={};try{draft=JSON.parse(localStorage.getItem(draftKey)||'{}')}catch{}
 draft=importDraft||draft;for(const [el,k] of [[title,'title'],[zhTitle,'zhTitle'],[kind,'kind'],[zh,'zh'],[pt,'pt']])if(typeof draft[k]==='string')el.value=draft[k];
 function saveDraft(){importDraft={title:title.value,zhTitle:zhTitle.value,kind:kind.value,zh:zh.value,pt:pt.value};try{localStorage.setItem(draftKey,JSON.stringify(importDraft))}catch{status.textContent='Rascunho apenas na memória desta sessão.'}}
 for(const el of [title,zhTitle,kind,zh,pt])el.addEventListener('input',()=>{el.removeAttribute('aria-invalid');saveDraft()});
 function clearDraft(){importDraft=null;try{localStorage.removeItem(draftKey)}catch{}}
 function errorField(el,msg){el.setAttribute('aria-invalid','true');el.setAttribute('aria-describedby','import-error');status.id='import-error';el.focus();throw Error(msg)}
 p.append(studyBtn('Descartar rascunho',()=>{if(confirm('Descartar o rascunho de importação?')){clearDraft();importPanel()}}));

 file.onchange=async()=>{let f=file.files[0];if(!f)return;loading=true;status.textContent='Lendo arquivo…';try{let res;if(/\.epub$/i.test(f.name))res=await unzipEPUB(f);else{if(f.size>2*1024*1024)throw Error('Arquivo muito grande.');let t=(await f.text()).replace(/^\uFEFF/,'');res={title:f.name.replace(/\.[^.]+$/,''),lines:/\.csv$/i.test(f.name)?parseCSV(t):linesFromText(t).map(z=>[z,''])}}if(!res.lines.length)throw Error('Não encontrei texto chinês.');title.value=res.title;zh.value=res.lines.map(l=>l[0].replace(/\s*\n\s*/g,' ')).join('\n');pt.value=res.lines.map(l=>l[1].replace(/\s*\n\s*/g,' ')).join('\n');saveDraft();status.textContent='Arquivo lido. Confira antes de adicionar.'}catch(e){status.textContent=e.message}finally{loading=false}};
 p.append(note('A segmentação e a pronúncia vêm da base HSK e são aproximações para conteúdo novo. Não há tradução automática de frases. O texto original é mantido; a escrita alternativa usa variantes disponíveis no dicionário.'));
 p.append(studyBtn('Adicionar à biblioteca',()=>{if(loading)return;try{let lines=linesFromText(zh.value),translations=pt.value.trim()?pt.value.replace(/\r/g,'').split('\n'):[];if(!title.value.trim())errorField(title,'Informe o título da obra.');if(!lines.length||!han.test(zh.value))errorField(zh,'Informe o texto em mandarim.');if(translations.length&&translations.length!==lines.length)errorField(pt,'A tradução deve ter o mesmo número de linhas do texto ('+lines.length+').');let raw={id:'local-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),title:title.value.trim(),zhTitle:zhTitle.value.trim(),kind:kind.value,lines:lines.map((z,i)=>[z,translations[i]?.trim()||''])};if(!validateRaw(raw))throw Error('Limite: 3.000 linhas e 400 mil caracteres combinados.');let b=hydrateImport(raw);imports.push(raw);BOOKS.push(b);if(!store()){imports.pop();BOOKS.pop();throw Error('Armazenamento cheio ou bloqueado. Faça backup e tente um texto menor.')}clearDraft();libraryQuery='';libraryFilter='all';selectBook(b.id);showToast('Conteúdo adicionado')}catch(e){status.textContent=e.message}},true));
 let actions=document.createElement('div');actions.className='apex-actions';actions.append(studyBtn('Voltar à biblioteca',libraryPage));p.append(actions)
}
function downloadJSON(obj,name){let a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
function isRecord(v){return !!v&&typeof v==='object'&&!Array.isArray(v)}
function parseBackup(o){
 if(!isRecord(o)||!['hsk-books-v3','apex-reader-v2'].includes(o.format)||!isRecord(o.data))throw Error('Este arquivo não é um backup do HSK Books.');
 const d=o.data;
 for(const name of ['prefs','positions','known','cards','activity'])if(!isRecord(d[name]))throw Error('Dados incompletos: '+name+'.');
 for(const name of ['vocab','mastery'])if(d[name]!==undefined&&!isRecord(d[name]))throw Error('Dados inválidos: '+name+'.');
 if(!Array.isArray(d.imports)||!d.imports.every(validateRaw))throw Error('Obras importadas inválidas.');
 if(new Set(d.imports.map(x=>x.id)).size!==d.imports.length)throw Error('Obras duplicadas no backup.');
 for(const name of ['positions','cards','known','vocab','mastery','activity'])if(Object.keys(d[name]||{}).some(k=>['__proto__','constructor','prototype'].includes(k)))throw Error('Chave inválida no backup.');
 for(const [key,pos] of Object.entries(d.positions)){
   if(!isRecord(pos)||!Number.isInteger(pos.chapter)||pos.chapter<0||!Number.isFinite(pos.ratio)||pos.ratio<0||pos.ratio>1||['scrollTop','para','char','fraction','lineOffset','songIndex'].some(k=>pos[k]!==undefined&&!Number.isFinite(pos[k]))||pos.layout!==undefined&&typeof pos.layout!=='string')throw Error('Posição inválida em '+key+'.');
 }
 const strings=x=>Array.isArray(x)&&x.every(v=>typeof v==='string');
 const optionalString=(o,k)=>o[k]===undefined||typeof o[k]==='string';
 const optionalNumber=(o,k)=>o[k]===undefined||Number.isFinite(o[k]);
 for(const [key,card] of Object.entries(d.cards)){
  if(!isRecord(card)||!key||card.key!==key||!Number.isFinite(card.due)||card.due<0||
   (card.py!==undefined&&!strings(card.py))||!optionalString(card,'meaning')||
   (card.state!==undefined&&!['new','learning','relearning','review'].includes(card.state))||
   !['s','d','reps','lapses','last','ivl','step','ease','buriedUntil'].every(k=>optionalNumber(card,k))||
   (card.suspended!==undefined&&typeof card.suspended!=='boolean')||
   (card.context!==undefined&&card.context!==null&&(!isRecord(card.context)||!['zh','trad','pt','book','bookId'].every(k=>optionalString(card.context,k))||!['chapter','pi','a','b'].every(k=>optionalNumber(card.context,k))||(card.context.py!==undefined&&!strings(card.context.py)))))throw Error('Flashcard inválido: '+key+'.');
 }
 for(const [k,v] of Object.entries(d.vocab||{}))if(!isRecord(v)||!['py','meaning','simplified'].every(x=>optionalString(v,x)))throw Error('Hanzi salvo inválido: '+k);
 for(const [k,v] of Object.entries(d.mastery||{}))if(!Number.isInteger(v)||v<0||v>4)throw Error('Domínio inválido: '+k);
 for(const [k,v] of Object.entries(d.activity)){
  if(!isRecord(v)||!['seconds','lookups','reviews','mastered','newStarted'].every(x=>optionalNumber(v,x))||v.retention!==undefined&&(!isRecord(v.retention)||Object.values(v.retention).some(r=>!isRecord(r)||!Number.isFinite(r.total)||!Number.isFinite(r.correct)||r.correct<0||r.correct>r.total))||v.directions!==undefined&&(!isRecord(v.directions)||Object.values(v.directions).some(x=>!Number.isFinite(x))))throw Error('Estatística inválida: '+k);
 }
 for(const [k,v] of Object.entries(d.prefs))if(v!==null&&!['string','number','boolean'].includes(typeof v)||typeof v==='number'&&!Number.isFinite(v))throw Error('Preferência inválida: '+k);
 for(const [k,v] of Object.entries(d.known))if(v!==true&&(!isRecord(v)||!['py','meaning','trad'].every(x=>optionalString(v,x))))throw Error('Vocabulário inválido: '+k);
 for(const [key,value] of Object.entries(d.known)){if(value===true)d.known[key]={};else if(!isRecord(value))throw Error('Vocabulário inválido.')}
 if(typeof d.bookId!=='string'||d.bookId.length>180)throw Error('Última obra inválida.');
 return {...d,vocab:d.vocab||{},mastery:d.mastery||{},lastBackupAt:Number(d.lastBackupAt)||0};
}
function backupPanel(){
 store();openPanel('backup','Backup e restauração','Seus dados, sob seu controle');
 const p=$('panel'),back=studyBtn('Voltar à biblioteca',libraryPage);
 const stats=document.createElement('div');stats.className='backup-summary';
 stats.innerHTML='<strong>Dados neste dispositivo</strong><div class="backup-grid"><span><b>'+Object.keys(positions).length+'</b> obras com posição</span><span><b>'+Object.keys(known).length+'</b> palavras conhecidas</span><span><b>'+Object.keys(cards).length+'</b> flashcards</span><span><b>'+imports.length+'</b> importações</span></div>';p.append(stats);
 const exportBox=document.createElement('section');exportBox.className='backup-block';
 exportBox.append(studySection('Baixar seus dados','<p>Salva a última leitura, progressos, vocabulário, flashcards, preferências, estatísticas e textos importados em um arquivo JSON.</p>'));
 const last=note(lastBackupAt?'Última exportação: '+new Date(lastBackupAt).toLocaleString('pt-BR'):'Nenhum backup exportado ainda.');
 const download=studyBtn('Baixar backup JSON',()=>{
   lastBackupAt=Date.now();const saved=store();
   downloadJSON({format:'hsk-books-v3',version:3,exportedAt:new Date(lastBackupAt).toISOString(),data:stateSnapshot()},'HSK_Books_backup_'+localDate()+'.json');
   last.textContent='Exportação iniciada: '+new Date(lastBackupAt).toLocaleString('pt-BR')+(saved?'':' · armazenamento local indisponível');showToast('Backup preparado');
 },true);
 exportBox.append(download,last);p.append(exportBox);
 const importBox=document.createElement('section');importBox.className='backup-block';
 importBox.append(studySection('Importar um backup','<p>A restauração substitui os dados deste navegador. Baixe uma cópia atual antes de continuar. Backups antigos do Apex Reader também são aceitos.</p>'));
 const f=document.createElement('input');f.type='file';f.accept='.json,application/json';field(importBox,'Selecionar arquivo JSON',f);
 const status=document.createElement('p');status.className='backup-status';status.setAttribute('role','status');importBox.append(status);
 let candidate=null;
 const restore=studyBtn('Restaurar dados',()=>{
   if(!candidate||!confirm('Restaurar o backup? Seus dados atuais serão substituídos.'))return;
   restoring=true;
   try{
     const before=JSON.stringify(stateSnapshot()),next=JSON.stringify(candidate);
     // The current state is recoverable even if loading the restored data fails.
     localStorage.setItem(KEY+'.beforeRestore',before);
     localStorage.setItem(KEY,next);
     location.reload();
   }
   catch(e){restoring=false;status.textContent='Não foi possível restaurar. Verifique o espaço ou as permissões do navegador.';status.classList.add('is-error')}
 },true);restore.disabled=true;importBox.append(restore);
 f.onchange=async()=>{candidate=null;restore.disabled=true;status.textContent='';status.classList.remove('is-error');
   try{const file=f.files[0];if(!file)return;if(file.size>8*1024*1024)throw Error('Backup acima de 8 MB.');
     const raw=JSON.parse(await file.text());candidate=parseBackup(raw);for(const item of candidate.imports){if(!item.lines.some(l=>han.test(l[0])))throw Error('Obra importada sem texto em mandarim.');}const n=Object.keys(candidate.positions).length,k=Object.keys(candidate.cards).length,w=Object.keys(candidate.known).length;
     status.textContent='Backup válido: '+n+' posições de leitura, '+k+' flashcards, '+w+' palavras conhecidas e '+candidate.imports.length+' obras importadas. Pronto para restaurar.';restore.disabled=false;
   }catch(e){status.textContent=e instanceof SyntaxError?'Arquivo JSON inválido.':e.message;status.classList.add('is-error')}
 };
 const rollback=studyBtn('Recuperar dados anteriores à última restauração',()=>{
  if(!confirm('Voltar aos dados anteriores à restauração? Exporte o estado atual antes de continuar.'))return;
  try{const prior=localStorage.getItem(KEY+'.beforeRestore');if(!prior)throw Error('Não há cópia anterior.');const now=localStorage.getItem(KEY);localStorage.setItem(KEY,prior);try{if(now)localStorage.setItem(KEY+'.beforeRestore',now)}catch{}restoring=true;location.reload()}catch(e){status.textContent='Não foi possível recuperar a cópia anterior.'}
 });try{if(localStorage.getItem(KEY+'.beforeRestore'))p.append(rollback)}catch{}
 p.append(importBox,note('Os dados são locais a este navegador. Não há sincronização em nuvem; mantenha uma cópia do JSON em um local seguro.'),back);
}


const BOOKS=DATA.books.map(b=>({...b,chapters:b.chapters||DATA.chapters,titleTokens:b.titleTokens||DATA.titleTokens,authorTokens:b.authorTokens||DATA.authorTokens}));
const han=/[\u3400-\u9fff〇]/u,KEY='madman-reader.pt.v1';
for (const item of DATA.builtinImports) {
  const book=hydrateImport(item.raw);
  book.imported=false;
  book.summary=item.summary;
  book.sourceLabel=item.sourceLabel;
  BOOKS.push(book);
}
// Load long works only when opened. Metadata carries exact token counts and chapter lengths.
BOOKS.push(...libraryIndex);
const bookRequests=new Map();
async function ensureBook(b){
 if(b.chapters)return b;
 if(bookRequests.has(b.id))return bookRequests.get(b.id);
 const task=(async()=>{
  const bundle=b.sourceFile==='bras-cubas.json'?await loadBras():await loadJSON('./data/'+b.sourceFile);
  for(const [key,[t,py,pt]] of Object.entries(bundle.lexicon)){
   if(!LEX[key]||LEX[key].restoredOnly)LEX[key]=checkLevel(key,{s:key,t,py,pt,pos:hskRow(key)?.[5]||'',charFallback:key.length===1&&!hskRow(key)});
  }
  for(const [glyph,row] of Object.entries(bundle.characters)){D[glyph]??=row;const char=hskRow(row[3],HSK.chars);if(char)DATA.charLevels[row[3]]??=[char[3],char[4]];}
  Object.assign(b,bundle.book);return b;
 })();
 bookRequests.set(b.id,task);
 try{return await task}finally{bookRequests.delete(b.id)}
}
function isThreeBody(){return BOOK.id==='liu-cixin-san-ti-1-2'}
function isBras(){return BOOK.id==='bras-cubas'}
function numbered(){return isThreeBody()||isBras()}
function chapterCaption(i){return BOOK.kind==='song'?'Letra':isBras()?(i===0?'Abertura':'Capítulo '+i): (isThreeBody()?'Capítulo ':'Seção ')+(i+1)}
function chapterCount(){return isBras()?'160 capítulos + abertura':CH.length+(isThreeBody()?' capítulos':' seções')}
let canStore=true, restoring=false, stored={};try{stored=JSON.parse(localStorage.getItem(KEY)||'{}')||{}}catch(e){canStore=false}
let prefs={theme:'dark',size:31,leading:1.95,script:'simplified',focus:false,language:'zh',showKnown:true,pinyin:'unknown',...stored.prefs};
prefs.theme=prefs.theme==='dark'?'dark':'light';prefs.size=Math.min(46,Math.max(20,Number(prefs.size)||31));prefs.leading=Math.min(2.5,Math.max(1.55,Number(prefs.leading)||1.95));prefs.script=prefs.script==='traditional'?'traditional':'simplified';prefs.language=prefs.language==='pt'?'pt':'zh';
let positions=stored.positions&&typeof stored.positions==='object'&&!Array.isArray(stored.positions)?stored.positions:{madman:{chapter:Number(stored.chapter)||0,ratio:Number(stored.ratio)||0}};
for(const raw of (Array.isArray(stored.imports)?stored.imports:[])){if(validateRaw(raw)&&!BOOKS.some(b=>b.id===raw.id)){try{BOOKS.push(hydrateImport(raw))}catch(e){console.warn('Importação local não carregada',e)}}}
let unavailableBook=stored.bookId&&!BOOKS.some(b=>b.id===stored.bookId)?stored.bookId:null;
let bookId=BOOKS.some(b=>b.id===stored.bookId)?stored.bookId:'madman';
let lastBackupAt=Number(stored.lastBackupAt)||0;
let BOOK=BOOKS.find(b=>b.id===bookId);
try{await ensureBook(BOOK)}catch(error){console.warn(error);unavailableBook=bookId;bookId='madman';BOOK=BOOKS.find(b=>b.id===bookId)}
let CH=BOOK.chapters;
const bounded=(v,lo,hi)=>Math.max(lo,Math.min(hi,Number(v)||0));
let chapter=bounded(positions[bookId]?.chapter,0,CH.length-1)|0;
let vocab=stored.vocab&&typeof stored.vocab==='object'&&!Array.isArray(stored.vocab)?stored.vocab:{};
let known=stored.known&&typeof stored.known==='object'&&!Array.isArray(stored.known)?stored.known:{};
installRadicals();
for(const k of new Set([...Object.keys(known),...Object.keys(stored.cards||{}),...Object.keys(stored.mastery||{})]))if(!LEX[k])ensureCatalogEntry(k);
for(const k of new Set([...Object.keys(known),...Object.keys(stored.cards||{}),...Object.keys(stored.mastery||{})])){
 if(!LEX[k]){const v=known[k]||stored.cards?.[k]||{};LEX[k]=checkLevel(k,{s:k,t:typeof v.trad==='string'?v.trad:k,py:Array.isArray(v.py)?v.py:typeof v.py==='string'?v.py.split(/\s+/):[],pt:[typeof v.meaning==='string'?v.meaning:'Tradução não disponível'],restoredOnly:true});}
}
for(const [k,v] of Object.entries(stored.vocab||{}))if(!D[k]&&v&&typeof v==='object')D[k]=[v.py||'',v.meaning||'','',v.simplified||k];
let reading=bounded(positions[bookId]?.ratio,0,1), selected=null, active=null, dialogType='',previousFocus=null,toastTimer,saveTimer,rendering=false,renderSerial=0,renderTarget=null;
let weights,total,start;function metrics(){weights=CH.map(c=>c.paras.reduce((n,p)=>n+p[0].length,0));total=weights.reduce((a,b)=>a+b,0);start=weights.map((_,i)=>weights.slice(0,i).reduce((a,b)=>a+b,0))}metrics();
const safe=(s)=>String(s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
// Store a semantic location as well as a pixel/ratio fallback. The existing
// storage key is retained to migrate all Apex Reader data without resetting it.
function scrollRatio(){let s=$('scroll'),max=s.scrollHeight-s.clientHeight;return max>0?Math.max(0,Math.min(1,s.scrollTop/max)):reading}
function restoreRatio(r){let s=$('scroll');s.scrollTop=Math.max(0,Math.min(1,r))*Math.max(0,s.scrollHeight-s.clientHeight)}
function readTop(){let sc=$('scroll'),header=document.querySelector('.header');return sc.getBoundingClientRect().top+(prefs.focus?12:Math.max(12,header.getBoundingClientRect().bottom-sc.getBoundingClientRect().top+12))}
function readingLayout(){
 const sc=$('scroll');return [sc.clientWidth,sc.clientHeight,sc.scrollHeight,prefs.language,prefs.script,prefs.size,prefs.leading,prefs.pySize,prefs.gutter,prefs.vertical,prefs.paraGap,prefs.tracking,prefs.pinyin,prefs.mode,!!prefs.focus].join('|')
}
function capturePosition(){
 const sc=$('scroll'),ratio=scrollRatio(),pos={chapter,ratio,scrollTop:sc.scrollTop,layout:readingLayout()};
 if(BOOK.kind==='song')pos.songIndex=songIndex;
 const y=readTop(),max=Math.max(0,sc.scrollHeight-sc.clientHeight);
 if(sc.scrollTop<=2||max>0&&max-sc.scrollTop<=2)return pos;
 const ps=$('book').querySelectorAll('p[data-para]');
 if(!ps.length||ps[0].getBoundingClientRect().top>y+24)return pos;
 let p=null;
 for(const item of ps){if(item.getBoundingClientRect().bottom>=y){p=item;break}}
 if(!p)return pos;
 const box=p.getBoundingClientRect();
 pos.para=Number(p.dataset.para);pos.fraction=bounded((y-box.top)/Math.max(1,box.height),0,1);
 if(prefs.language==='zh'){
   const h=Array.from(p.querySelectorAll('.han')).find(e=>e.getBoundingClientRect().bottom>=y);
   if(h){const r=h.getBoundingClientRect();pos.char=Number(h.dataset.index);pos.lineOffset=bounded(y-r.top,0,Math.max(0,r.height-1))}
 }
 return pos;
}
function restorePosition(pos){
 const sc=$('scroll');
 if(!pos){restoreRatio(reading);return}
 if(pos.layout===readingLayout()&&Number.isFinite(pos.scrollTop)){sc.scrollTop=pos.scrollTop;return}
 if(pos.ratio<=0){sc.scrollTop=0;return}
 if(pos.ratio>=.9999){restoreRatio(1);return}
 const p=Number.isInteger(pos.para)?$('book').querySelector('p[data-para="'+pos.para+'"]'):null;
 if(p){
   const h=prefs.language==='zh'&&Number.isInteger(pos.char)?p.querySelector('.han[data-index="'+pos.char+'"]'):null;
   const r=(h||p).getBoundingClientRect();
   const delta=h?bounded(pos.lineOffset,0,Math.max(0,r.height-1)):bounded(pos.fraction,0,1)*r.height;
   sc.scrollTop+=r.top+delta-readTop();return;
 }
 restoreRatio(pos.ratio);
}
function stateSnapshot(){
 return {prefs,bookId:unavailableBook||bookId,positions,chapter,ratio:reading,vocab,known,mastery,cards,activity,imports,lastBackupAt};
}
function store(){
 if(restoring)return false;
 const pos=rendering&&renderTarget?renderTarget:capturePosition();
 positions[bookId]={...pos,chapter};reading=bounded(pos.ratio,0,1);
 try{localStorage.setItem(KEY,JSON.stringify(stateSnapshot()));canStore=true;$('save-warning').hidden=true;return true}catch(e){canStore=false;$('save-warning').hidden=false;$('toast').hidden=true;return false}
}
function flushReading(){clearTimeout(saveTimer);store()}
function applyPrefs(){
 const root=document.documentElement;
 for(const [key,name,lo,hi,fallback] of [['pySize','py-size',9,26,13],['gutter','gutter',8,64,24],['vertical','vertical',8,80,32],['paraGap','para-gap',0,60,24],['tracking','tracking',0,10,1]]){
   prefs[key]=bounded(prefs[key]??fallback,lo,hi);
   root.style.setProperty('--'+name,prefs[key]+'px');
 }
 document.querySelector('meta[name="theme-color"]').content=prefs.theme==='dark'?'#151719':'#ffffff';
 $('book').lang=prefs.language==='pt'?'pt-BR':prefs.script==='traditional'?'zh-Hant':'zh-Hans';$('book').classList.toggle('portuguese',prefs.language==='pt');const langBtn=$('language');langBtn.textContent=prefs.language==='pt'?'中':'PT';langBtn.setAttribute('aria-pressed',String(prefs.language==='pt'));langBtn.setAttribute('aria-label',prefs.language==='pt'?'Voltar ao mandarim':'Ler o conto em português');langBtn.title=prefs.language==='pt'?'Voltar ao mandarim':'Ler em português';document.documentElement.dataset.theme=prefs.theme;document.documentElement.style.setProperty('--read-size',prefs.size+'px');document.documentElement.style.setProperty('--read-leading',prefs.leading);document.body.classList.toggle('focus',!!prefs.focus);const pyOn=prefs.pinyin==='all'||prefs.pinyin==='unknown'||prefs.mode==='study'||prefs.mode==='assisted';document.body.classList.toggle('pinyin-on',pyOn&&prefs.language!=='pt');const pyBtn=$('pinyin-toggle');if(pyBtn){const allOn=prefs.pinyin==='all';pyBtn.setAttribute('aria-pressed',String(prefs.pinyin!=='off'));pyBtn.title='Pinyin: '+(allOn?'sempre':prefs.pinyin==='unknown'?'apenas desconhecidas':'oculto')+' · tocar para alternar'}}
function makeText(t,s,pi){const f=document.createDocumentFragment(), list=Array.from(prefs.script==='traditional'?t:s),orig=Array.from(t), tokens=pi>=0?CH[chapter].tokens[pi]:pi===-1?(CH[chapter].labelTokens||[]):pi===-2?BOOK.titleTokens:pi===-3?BOOK.authorTokens:[];let cursor=0;for(let i=0;i<list.length;i++){let c=list[i];if(han.test(orig[i])){let h=document.createElement('span');h.className='han';h.dataset.char=orig[i];h.dataset.index=i;h.dataset.p=pi;while(cursor<tokens.length&&tokens[cursor][1]<=i)cursor++;const tk=tokens[cursor];const k=tk&&tk[0]<=i&&i<tk[1]?tk[2]:s[i];h.dataset.knownKey=k;const syllable=tk?.[3]?.[i-tk[0]]||D[orig[i]]?.[0]||'';h.dataset.syllable=syllable;if(prefs.showKnown!==false&&known[k])h.classList.add('known-word');h.textContent=c;h.setAttribute('role','button');h.tabIndex=f.querySelector('.han')?-1:0;h.setAttribute('aria-label','Consultar '+(tk?.[2]||c));f.append(h)}else f.append(document.createTextNode(c))}return f}
function render(nextRatio=0,resume=null){const serial=++renderSerial;renderTarget=resume?{...resume,chapter}:{chapter,ratio:bounded(nextRatio,0,1)};clearTextSelection();$('current-title').textContent=BOOK.title;$('current-subtitle').textContent=BOOK.zhTitle[prefs.script==='traditional'?0:1]+' · '+(BOOK.creator||'Lu Xun');rendering=true;clearTimeout(saveTimer);let b=$('book');b.classList.toggle('lyrics',BOOK.kind==='song');document.body.classList.toggle('song-mode',BOOK.kind==='song');b.classList.toggle('custom-stanzas',!!CH[chapter].stanzaStarts);b.replaceChildren();songStop();readingPi=0;readingSeg=0;songIndex=bounded(resume?.songIndex??songIndex,0,CH[chapter].paras.length-1)|0;if(chapter===0){let opening=document.createElement('div');opening.className='opening';let h=document.createElement('h1');h.className='zh-title';if(prefs.language==='pt')h.textContent=BOOK.title;else h.append(makeText(BOOK.zhTitle[0],BOOK.zhTitle[1],-2));let sub=document.createElement('div');sub.className='pt-title';sub.textContent=prefs.language==='pt'?(numbered()?'Texto da edição em português':BOOK.kind==='song'?'Versão em português fornecida':'Tradução própria em português'):BOOK.title;let au=document.createElement('div');au.className='author';if(isThreeBody())au.textContent='刘慈欣 · Liu Cixin';else if(isBras()||BOOK.kind==='song'||BOOK.imported)au.textContent=BOOK.creator;else if(BOOK.author[1]===BOOK.creator)au.textContent=BOOK.creator+' · '+BOOK.year;else au.append(makeText(BOOK.author[0],BOOK.author[1],-3),' · '+(BOOK.creator||'Lu Xun')+' · '+BOOK.year);opening.append(h,sub,au);b.append(opening)}
let sect=document.createElement('section');sect.className='chapter';let h=document.createElement('h2');h.className='chapter-head';let small=document.createElement('small');small.textContent=chapterCaption(chapter);if(BOOK.kind==='song')h.append(small);else if(prefs.language==='pt')h.append(small,CH[chapter].labelPt||String(chapter+1));else{h.append(small,makeText(CH[chapter].labelTrad||CH[chapter].label,CH[chapter].label,-1));if(CH[chapter].labelPt){let sub=document.createElement('div');sub.className='pt-title';sub.style.cssText='font-size:13px;margin-top:4px;font-weight:400';sub.textContent=CH[chapter].labelPt;h.append(sub)}}sect.append(h);if(BOOK.kind==='song')sect.append(songControls());else if(prefs.language==='zh')sect.append(readingControls());CH[chapter].paras.forEach((pair,i)=>{let p=document.createElement('p');if(i===CH[chapter].notesAt){
 const heading=document.createElement('h3');heading.className='pt-title';heading.textContent=prefs.language==='pt'?'Notas do capítulo':'注释 · Notas do capítulo';sect.append(heading)
}
if(!numbered()&&BOOK.kind!=='song'&&i===CH[chapter].paras.length-1&&chapter===CH.length-1)p.className='date';if(CH[chapter].stanzaStarts?.includes(i)&&i>0)p.classList.add('stanza-start');p.dataset.para=String(i);if(prefs.language==='pt'){p.textContent=(CH[chapter].alignment?.[i]?.[0]||joinTranslation(CH[chapter].translation[i]))||'Tradução não fornecida · '+pair[1]}else p.append(makeText(pair[0],pair[1],i));sect.append(p);if(prefs.language==='zh'&&BOOK.kind!=='song')sect.append(paragraphTools(i));});b.append(sect);refreshRubies();if(BOOK.kind==='song')songPaint();
let end=document.createElement('div');end.className='chapter-end';let btn=document.createElement('button');btn.className='secondary';btn.textContent=chapter<CH.length-1?(numbered()?'Próximo capítulo →':'Próxima seção →'):'Concluir leitura';btn.onclick=()=>{if(chapter<CH.length-1){go(chapter+1,0)}else{reading=1;restoreRatio(1);updateProgress(true);store();showToast('Leitura concluída!');btn.textContent='✓ Leitura concluída';btn.disabled=true}};end.append(btn);if(chapter===CH.length-1){let lib=document.createElement('button');lib.className='secondary';lib.textContent='Biblioteca';lib.onclick=libraryPanel;end.append(lib)}b.append(end);
$('prev').disabled=chapter===0;$('next').disabled=chapter===CH.length-1;reading=bounded(renderTarget.ratio,0,1);requestAnimationFrame(()=>{if(serial!==renderSerial)return;restorePosition(renderTarget);requestAnimationFrame(()=>{if(serial!==renderSerial)return;rendering=false;renderTarget=null;updateProgress();store()})})}
function updateProgress(keep=false){if(!keep)reading=scrollRatio();const n=Math.min(total,start[chapter]+weights[chapter]*reading),pct=Math.round(n/total*100);$('section-label').textContent=chapterCaption(chapter)+(BOOK.kind==='song'||isBras()&&chapter===0?'':' de '+(isBras()?160:CH.length));$('pct').textContent=pct+'%';$('seek').value=Math.round(n/total*1000);$('seek').setAttribute('aria-valuetext',pct+'% do livro')}
function go(i,r=0){chapter=Math.max(0,Math.min(CH.length-1,i));render(r);store()}
$('scroll').addEventListener('scroll',()=>{if(rendering)return;updateProgress();clearTimeout(saveTimer);saveTimer=setTimeout(store,180)},{passive:true});
$('seek').addEventListener('input',e=>{let pos=Number(e.target.value)/1000*total,i=CH.length-1;for(let j=0;j<CH.length;j++){if(pos<start[j]+weights[j]){i=j;break}}let r=(pos-start[i])/weights[i];if(i===chapter){restoreRatio(r);reading=r;updateProgress(true);store()}else go(i,r)});
$('prev').onclick=()=>go(chapter-1);$('next').onclick=()=>go(chapter+1);$('focus').onclick=()=>setFocus(true);$('focus-exit').onclick=()=>setFocus(false);if($('pinyin-toggle'))$('pinyin-toggle').onclick=()=>{const next=prefs.pinyin==='off'?'unknown':prefs.pinyin==='unknown'?'all':'off';adjust(()=>{prefs.pinyin=next;refreshRubies()});showToast(next==='all'?'Pinyin sempre visível':next==='unknown'?'Pinyin apenas nas palavras desconhecidas':'Pinyin ocultado')};
function setFocus(v){adjust(()=>{prefs.focus=v})}
function showToast(s){if(!canStore&&/salv|adicion|remov|desfeit|adiad|domin|conhec|conclu|familiar|reconhec|aprendendo/i.test(s))s='Alteração não salva. Exporte seus dados ou tente novamente.';$('toast').textContent=s;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,2500)}
const pageTypes=new Set(['library','review','dashboard','import','backup','vocab','catalog']);
let panelHistory=[],rootNavigation=false;
function syncPanelSemantics(type){
 const page=pageTypes.has(type),sheet=$('sheet');
 sheet.setAttribute('role',page?'main':'dialog');if(page)sheet.removeAttribute('aria-modal');else sheet.setAttribute('aria-modal','true');
 for(const el of [document.querySelector('.header'),$('scroll'),document.querySelector('.footer'),$('focus-exit')])el.inert=true;
 $('apex-nav').inert=!page;$('close').setAttribute('aria-label',panelHistory.length?'Voltar':'Fechar');
 $('close').classList.toggle('has-history',!!panelHistory.length);
}
function openPanel(type,title,subtitle=''){
 const wasOpen=!$('overlay').hidden;
 if(wasOpen&&!rootNavigation&&dialogType!==type&&dialogType!=='shadow'){
  panelHistory.push({type:dialogType,title:$('panel-title').textContent,subtitle:$('panel-subtitle').textContent,nodes:[...$('panel').childNodes],actions:[...$('panel-actions').childNodes],scroll:$('panel').scrollTop,focus:document.activeElement,selected});
  if(panelHistory.length>12)panelHistory.shift();
 }else if(rootNavigation)panelHistory=[];
 if(dialogType==='shadow'&&type!=='shadow'){disposeShadow();stopReadingAudio();}
 clearTextSelection();if(canStore)$('toast').hidden=true;if(!wasOpen)previousFocus=document.activeElement;
 dialogType=type;$('overlay').dataset.view=type;$('overlay').classList.toggle('review-glass-mode',type==='review');panelMode(type);syncPanelSemantics(type);
 $('panel-title').textContent=title;$('panel-subtitle').textContent=subtitle;$('panel-subtitle').hidden=!subtitle;$('overlay').hidden=false;
 $('panel').replaceChildren();$('panel-actions').replaceChildren();$('panel-actions').hidden=true;$('panel').scrollTop=0;$('sheet').scrollTop=0;
 requestAnimationFrame(()=>{if(dialogType!==type)return;if(activePage){$('panel-title').tabIndex=-1;$('panel-title').focus({preventScroll:true})}else $('close').focus({preventScroll:true})})
}
function closePanel(force=false){
 if(dialogType==='shadow'){disposeShadow();stopReadingAudio();}
 if(!force&&panelHistory.length){const prev=panelHistory.pop();dialogType=prev.type;$('overlay').dataset.view=prev.type;$('overlay').classList.toggle('review-glass-mode',prev.type==='review');panelMode(prev.type);syncPanelSemantics(prev.type);
  $('panel-title').textContent=prev.title;$('panel-subtitle').textContent=prev.subtitle;$('panel-subtitle').hidden=!prev.subtitle;$('panel').replaceChildren(...prev.nodes);$('panel-actions').replaceChildren(...prev.actions);$('panel-actions').hidden=!prev.actions.length;$('panel').scrollTop=prev.scroll;selected=prev.selected;
  if(prev.type==='review'){reviewPanel(false)}else if(prev.focus?.isConnected)prev.focus.focus({preventScroll:true});return;
 }
 panelHistory=[];const old=previousFocus;$('overlay').hidden=true;dialogType='';$('overlay').classList.remove('apex-page','review-glass-mode');document.body.classList.remove('page-open','dialog-open');activePage='';navActive('reading');
 for(const el of [document.querySelector('.header'),$('scroll'),document.querySelector('.footer'),$('focus-exit'),$('apex-nav')])el.inert=false;
 if(active)active.classList.remove('is-active');active=null;selected=null;previousFocus=null;if(old?.isConnected)old.focus({preventScroll:true})
}
$('close').onclick=()=>closePanel();$('overlay').addEventListener('click',e=>{if(e.target===$('overlay')&&!activePage)closePanel()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('overlay').hidden)closePanel();else if(rangeStart)cancelPick();else if(hasNativeSelection())clearTextSelection();else if(prefs.focus)setFocus(false);return}
 if(!$('overlay').hidden&&!activePage&&e.key==='Tab'){const f=[...$('sheet').querySelectorAll('button:not(:disabled),input:not(:disabled),a[href],summary,select:not(:disabled),textarea:not(:disabled),audio[controls],[tabindex="0"]')].filter(el=>el.getClientRects().length&&!el.closest('[hidden]'));const first=f[0],last=f.at(-1);if(e.shiftKey&&(document.activeElement===first||!$('sheet').contains(document.activeElement))){last?.focus();e.preventDefault()}else if(!e.shiftKey&&document.activeElement===last){first?.focus();e.preventDefault()}}
});
let rangeStart=null;
const pickBar=document.createElement('div');pickBar.id='pick-bar';pickBar.hidden=true;
pickBar.append('Toque na outra ponta do trecho',studyBtn('Cancelar',cancelPick));document.body.append(pickBar);
function cancelPick(){
 rangeStart=null;pickBar.hidden=true;
 for(const h of document.querySelectorAll('.range-picked'))h.classList.remove('range-picked')
}
function paintRange(a,b){
 for(const h of $('book').querySelectorAll('.chapter p .han')){
  const p=+h.dataset.p,i=+h.dataset.index;
  h.classList.toggle('range-picked',(p>a.pi||p===a.pi&&i>=a.a)&&(p<b.pi||p===b.pi&&i<b.b))
 }
}
function translateRange(start,end){
 if(start.pi>end.pi||start.pi===end.pi&&start.a>end.a)[start,end]=[end,start];
 const groups=[];
 for(let pi=start.pi;pi<=end.pi;pi++){
   const txt=CH[chapter].paras[pi][prefs.script==='traditional'?0:1];
   const a=pi===start.pi?start.a:0,b=pi===end.pi?end.b:txt.length;
   groups.push({pi,a,b,txt,snippet:txt.slice(a,b)})
 }
 cancelPick();showTranslation({chapter,groups,selected:groups.map(g=>g.snippet).join('\n')})
}
function pickPhrase(pi,i){
 const current=CH[chapter],text=current.paras[pi][1],stop=/[。！？!?…]/u;
 if(current.alignment){
  const segment=current.translation[pi].find(x=>x[0]<=i&&i<x[1]);
  if(segment){translateRange({pi,a:segment[0],b:segment[1]},{pi,a:segment[0],b:segment[1]});return}
 }
 let a=i,b=i+1;
 while(a>0&&!stop.test(text[a-1]))a--;
 while(b<text.length&&!stop.test(text[b-1]))b++;
 while(b<text.length&&/[”’」』。！？]/u.test(text[b]))b++;
 translateRange({pi,a,b},{pi,a,b})
}
function tapHan(h){
 if(rangeStart&&+h.dataset.p>=0){
  const pi=+h.dataset.p,[a,b]=tokenAt(CH[chapter].paras[pi],+h.dataset.index);
  translateRange(rangeStart,{pi,a,b});return
 }
 if(active)active.classList.remove('is-active');active=h;h.classList.add('is-active');let pi=Number(h.dataset.p),i=Number(h.dataset.index),pair=pi>=0?CH[chapter].paras[pi]:pi===-2?BOOK.zhTitle:pi===-3?BOOK.author:[CH[chapter].labelTrad||CH[chapter].label,CH[chapter].label];selectChar(h.dataset.char,pair,i)}
$('book').addEventListener('click',e=>{if(prefs.language==='pt'||hasNativeSelection()||Date.now()<suppressHanUntil)return;let h=e.target.closest('.han');if(h)tapHan(h)});$('book').addEventListener('keydown',e=>{if(!e.target.classList.contains('han'))return;if(e.key==='Enter'||e.key===' '){e.preventDefault();tapHan(e.target);return}if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){const all=[...e.target.parentElement.querySelectorAll('.han')],i=all.indexOf(e.target),dir=e.key==='ArrowRight'?1:-1;let j=i;if(e.key==='Home')j=0;else if(e.key==='End')j=all.length-1;else{do{j+=dir}while(all[j]&&all[j].dataset.knownKey===e.target.dataset.knownKey);j=Math.max(0,Math.min(all.length-1,j))}const next=all[j];if(next){e.preventDefault();e.target.tabIndex=-1;next.tabIndex=0;next.focus()}}});
const PHRASES=`
今天|jīn tiān|hoje
晚上|wǎn shang|à noite
月光|yuè guāng|luz da lua
今天晚上|jīn tiān wǎn shang|esta noite
多年|duō nián|muitos anos
精神|jīng shén|espírito; disposição mental
分外|fèn wài|especialmente; extraordinariamente
爽快|shuǎng kuài|descontraído; aliviado
知道|zhī dào|saber
以前|yǐ qián|antes; antigamente
發昏|fā hūn|ficar atordoado; perder a lucidez
然而|rán ér|entretanto
十分|shí fēn|muito; extremamente
小心|xiǎo xīn|ter cuidado
不然|bù rán|caso contrário
何以|hé yǐ|por que; como
兩眼|liǎng yǎn|duas olhadas
有理|yǒu lǐ|ter razão
不妙|bú miào|não parece bom
早上|zǎo shang|de manhã
出門|chū mén|sair de casa
眼色|yǎn sè|expressão ou olhar
似乎|sì hū|parece que
交頭接耳|jiāo tóu jiē ěr|cochichar entre si
議論|yì lùn|comentar; discutir
張著|zhāng zhe|manter aberto
曉得|xiǎo de|saber; compreender
佈置|bù zhì|arranjar; organizar
妥當|tuǒ dang|adequado; pronto
仍舊|réng jiù|ainda; como antes
前面|qián miàn|à frente
小孩子|xiǎo hái zi|crianças
一樣|yí yàng|igual; da mesma maneira
鐵青|tiě qīng|lívido; azulado pela raiva ou medo
什麼|shén me|o quê; qual
忍不住|rěn bu zhù|não conseguir se conter
大聲|dà shēng|em voz alta
告訴|gào su|contar; dizer a alguém
先生|xiān sheng|senhor; professor
流水簿子|liú shuǐ bù zi|livro-caixa; registro de entradas e saídas
高興|gāo xìng|feliz; contente
認識|rèn shi|conhecer; reconhecer
風聲|fēng shēng|notícias; rumores
抱不平|bào bù píng|indignar-se com injustiça
約定|yuē dìng|combinar; estabelecer acordo
時候|shí hou|momento; ocasião
出世|chū shì|nascer; vir ao mundo
眼睛|yǎn jing|olhos
納罕|nà hǎn|espantar-se; estranhar
傷心|shāng xīn|triste; magoado
明白|míng bai|entender; claro
娘老子|niáng lǎo zi|pais (expressão antiga)
睡不著|shuì bu zháo|não conseguir dormir
研究|yán jiū|investigar; estudar
知縣|zhī xiàn|magistrado distrital
紳士|shēn shì|cavalheiro; membro da elite local
衙役|yá yì|agente de repartição imperial
妻子|qī zi|esposa
債主|zhài zhǔ|credor
昨天|zuó tiān|ontem
女人|nǚ rén|mulher
兒子|ér zi|filho
出氣|chū qì|desabafar a raiva
看著|kàn zhe|estar olhando
遮掩|zhē yǎn|esconder; disfarçar
青面獠牙|qīng miàn liáo yá|rosto azulado e presas ameaçadoras
哄笑|hōng xiào|rir em coro
裝作|zhuāng zuò|fingir
書房|shū fáng|escritório; sala de estudos
宛然|wǎn rán|como se; tal qual
底細|dǐ xì|detalhes reais; situação de fundo
佃戶|diàn hù|camponês arrendatário
告荒|gào huāng|comunicar calamidade ou escassez agrícola
惡人|è rén|pessoa má
心肝|xīn gān|coração e fígado
膽子|dǎn zi|coragem
眼光|yǎn guāng|olhar; discernimento
一模一樣|yì mú yí yàng|exatamente igual
未必|wèi bì|não necessariamente
暗號|àn hào|sinal secreto
牙齒|yá chǐ|dentes
傢夥|jiā huo|sujeito; utensílio (coloquial)
自己|zì jǐ|a si mesmo; próprio
心思|xīn si|pensamentos; intenções
況且|kuàng qiě|além disso
翻臉|fān liǎn|mudar de atitude; tornar-se hostil
記得|jì de|lembrar-se
無論|wú lùn|independentemente de
原諒|yuán liàng|perdoar
與眾不同|yǔ zhòng bù tóng|diferente dos demais
究竟|jiū jìng|afinal; exatamente
時常|shí cháng|frequentemente
清楚|qīng chu|claro; compreender nitidamente
歷史|lì shǐ|história
年代|nián dài|época; período
仁義道德|rén yì dào dé|benevolência, justiça e moralidade
仔細|zǐ xì|cuidadosamente
半夜|bàn yè|meia-noite; meio da noite
字縫|zì fèng|espaço entre os caracteres; entrelinhas
笑吟吟|xiào yín yín|sorridente
靜坐|jìng zuò|sentar-se em silêncio
一會兒|yí huì r|um instante
想到|xiǎng dào|pensar em
答應|dā ying|concordar; responder
如何|rú hé|como
擺佈|bǎi bù|manipular; dispor
放鬆|fàng sōng|relaxar
果然|guǒ rán|como esperado
老頭子|lǎo tóu zi|velho; homem idoso
眼鏡|yǎn jìng|óculos
彷彿|fǎng fú|como se; aparentemente
其實|qí shí|na verdade
劊子手|guì zi shǒu|carrasco
無非|wú fēi|nada mais que
看脈|kàn mài|examinar o pulso
名目|míng mù|pretexto; denominação
肥瘠|féi jí|gordura e magreza; corpulência
功勞|gōng láo|mérito; contribuição
拳頭|quán tou|punho
下手|xià shǒu|começar a agir; atacar
亂想|luàn xiǎng|imaginar coisas sem fundamento
自然|zì rán|naturalmente
好處|hǎo chu|vantagem; benefício
鬼鬼祟祟|guǐ guǐ suì suì|agir às escondidas
直截|zhí jié|direto; sem rodeios
放聲|fàng shēng|em voz alta; soltar a voz
快活|kuài huo|feliz; alegre
義勇|yì yǒng|coragem justa
正氣|zhèng qì|retidão moral
勇氣|yǒng qì|coragem
鎮壓|zhèn yā|reprimir; dominar
沾光|zhān guāng|beneficiar-se de outro
趕緊|gǎn jǐn|apressar-se; depressa
點頭|diǎn tóu|acenar com a cabeça
原來|yuán lái|afinal; resulta que
意外|yì wài|inesperado
合夥|hé huǒ|associar-se; agir em conjunto
哥哥|gē ge|irmão mais velho
兄弟|xiōng dì|irmãos; irmão
假使|jiǎ shǐ|supondo que; se
醫生|yī shēng|médico
祖師|zǔ shī|mestre fundador
李時珍|lǐ shí zhēn|Li Shizhen, médico e autor chinês
人肉|rén ròu|carne humana
至於|zhì yú|quanto a
冤枉|yuān wang|injustiçar; acusar indevidamente
易子而食|yì zǐ ér shí|trocar filhos para comê-los (expressão clássica)
偶然|ǒu rán|por acaso
怯弱|qiè ruò|covarde; fraco
狐狸|hú li|raposa
狡猾|jiǎo huá|astuto; traiçoeiro
方法|fāng fǎ|método
禍祟|huò suì|desgraça ou mal sobrenatural
聯絡|lián luò|entrar em contato; coordenar
羅網|luó wǎng|rede; armadilha
自戕|zì qiāng|ferir ou matar a si mesmo
可憐|kě lián|digno de pena; lamentável
良心|liáng xīn|consciência moral
詛咒|zǔ zhòu|amaldiçoar
道理|dào lǐ|razão; lógica
現在|xiàn zài|agora
懂得|dǒng de|compreender
忽然|hū rán|de repente
年紀|nián jì|idade
左右|zuǒ yòu|aproximadamente; esquerda e direita
相貌|xiàng mào|aparência
笑容|xiào róng|sorriso
不以為然|bù yǐ wéi rán|discordar; não achar correto
含含糊糊|hán han hū hū|de modo vago; indistinto
斬新|zhǎn xīn|completamente novo (uso antigo)
從來|cóng lái|desde sempre
如此|rú cǐ|assim; desse modo
居然|jū rán|inesperadamente
疑心|yí xīn|suspeita
面面相覷|miàn miàn xiāng qù|entreolhar-se perplexo
放心|fàng xīn|ficar tranquilo
吃飯|chī fàn|comer; fazer uma refeição
睡覺|shuì jiào|dormir
舒服|shū fu|confortável
門檻|mén kǎn|soleira; barreira
關頭|guān tóu|momento crítico
朋友|péng you|amigo
格外|gé wài|especialmente
沉靜|chén jìng|calmo; silencioso
和氣|hé qi|amável; cordial
野蠻|yě mán|bárbaro; incivilizado
當初|dāng chū|no início; originalmente
盤古|pán gǔ|Pangu, personagem mitológico chinês
開闢|kāi pì|abrir; desbravar
天地|tiān dì|céu e terra; universo
何必|hé bì|por que seria necessário?
隨後|suí hòu|em seguida
兇狠|xiōng hěn|feroz; cruel
隱情|yǐn qíng|circunstância secreta
喝道|hè dào|bradou; gritou
瘋子|fēng zi|louco
巧妙|qiǎo miào|engenhoso; hábil
預備|yù bèi|preparar
將來|jiāng lái|futuro
氣憤|qì fèn|indignado
真心|zhēn xīn|sinceridade; de coração
除滅|chú miè|eliminar; destruir
獵人|liè rén|caçador
橫樑|héng liáng|viga horizontal
沉重|chén zhòng|pesado; opressivo
動彈不得|dòng tan bu dé|não conseguir se mover
掙紮|zhēng zhá|debater-se; lutar
立刻|lì kè|imediatamente
太陽|tài yáng|sol
緣故|yuán gù|motivo; razão
可愛|kě ài|adorável
母親|mǔ qīn|mãe
説明|shuō míng|explicar; esclarecer
應當|yīng dāng|dever; ser apropriado
乘涼|chéng liáng|refrescar-se à sombra
四千年|sì qiān nián|quatro mil anos
家務|jiā wù|assuntos domésticos
恰恰|qià qià|justamente; exatamente
飯菜|fàn cài|comida; refeição
無意|wú yì|sem intenção
輪到|lún dào|chegar a vez de
履歷|lǚ lì|histórico; trajetória
或者|huò zhě|ou; talvez
救救|jiù jiu|salvar; socorrer (pedido enfático)
孩子|hái zi|criança
狂人|kuáng rén|louco; pessoa insana
日記|rì jì|diário
魯迅|lǔ xùn|Lu Xun, pseudônimo do autor
`.trim().split('\n').map(x=>x.split('|')).filter(x=>x.length===3);
const phraseIndex={};for(const p of PHRASES){for(const c of new Set(p[0]))(phraseIndex[c]??=[]).push(p)}
function phraseAt(t,i){const c=t[i];let best=null;for(let entry of (phraseIndex[c]||[])){const word=entry[0];for(let j=Math.max(0,i-word.length+1);j<=i;j++){if(t.slice(j,j+word.length)===word&&(!best||word.length>best.entry[0].length))best={entry,at:j}}}return best}
function selectChar(ch,pair,i){let data=D[ch];if(!data)return;dayStats().lookups++;store();let text=prefs.script==='traditional'?pair[0]:pair[1],shown=text[i]||data[3]||ch;
let phrase=phraseAt(pair[0],i),py=data[0];if(phrase){const syll=phrase.entry[1].split(' ');if(syll.length===phrase.entry[0].length)py=syll[i-phrase.at]||py}
if(ch==='著'&&!phrase){py=pair[0].slice(Math.max(0,i-1),i+1)==='睡著'?'zháo':'zhe'}
if(ch==='教'&&pair[0][i-1]==='子')py='jiāo';
let tk=tokenAt(pair,i),word=tokenInfo(pair,tk);if(tk&&tk[3][i-tk[0]])py=tk[3][i-tk[0]];selected={ch,shown,py,meaning:data[1],alt:data[2],pair,i,phrase,word};openPanel('char','Dicionário contextual');renderChar()}
function createContext(pair,i){let span=document.createElement('div');span.className='context';span.lang=prefs.script==='traditional'?'zh-Hant':'zh-Hans';let t=prefs.script==='traditional'?pair[0]:pair[1];let start=Math.max(0,i-13),end=Math.min(t.length,i+14);span.append((start>0?'…':'')+t.slice(start,i));let mark=document.createElement('mark');mark.textContent=t[i]||'';span.append(mark,t.slice(i+1,end)+(end<t.length?'…':''));return span}

const toneNumber=s=>{const a=String(s).normalize('NFD');return a.includes('\u0304')?1:a.includes('\u0301')?2:a.includes('\u030c')?3:a.includes('\u0300')?4:5};
function toneHTML(s){if(!s)return '<span class="apex-muted">?</span>';return '<span class="tone tone-'+toneNumber(s)+'">'+safe(s)+'</span>'}
function pyHTML(ps){return (Array.isArray(ps)?ps:typeof ps==='string'?ps.split(/\s+/):[]).filter(Boolean).map(toneHTML).join(' ')}
function altReadingHTML(s){return String(s).split(';').map(x=>{let m=x.trim().match(/^([^:]+):(.*)$/);return m?pyHTML(m[1].split(/\s+/))+': '+safe(m[2].trim()):safe(x.trim())}).join('; ')}
function hskLevel(v){return v===7?'7–9':String(v)}
function levelsFor(entry,kind='word'){
 if(kind==='char')return (entry?.char||[0,0]).map(n=>n?[n]:[]);
 return entry?.levels||[entry?.l2?[entry.l2]:[],entry?.l3?[entry.l3]:[]]
}
function levelHTML(entry,kind='word'){
 const ls=levelsFor(entry,kind);
 return '<div class="hsk-levels">'+ls.map((v,i)=>'<span class="hsk-chip'+(!v.length?' missing':'')+'" '+(kind==='char'?'title="Primeira ocorrência do hanzi no vocabulário, não nível de palavra."':entry?.bySpelling?.[i]?'title="Nível pela grafia; não confirmado para esta pronúncia."':'')+'>HSK '+(i+2)+'.0 · '+(v.length?v.map(hskLevel).join(' / ')+(entry?.bySpelling?.[i]?' (grafia)':''):'não consta')+'</span>').join('')+'</div>'
}
function hskText(entry){const ls=levelsFor(entry);return ls.map((v,i)=>'HSK '+(i+2)+'.0: '+(v.length?v.map(hskLevel).join(' / '):'—')).join(' · ')}
function wordTokenList(pair){let ix=CH[chapter].paras.indexOf(pair);if(ix<0)ix=CH[chapter].paras.findIndex(p=>p[0]===pair[0]);if(ix>=0)return CH[chapter].tokens[ix];if(pair[0]===BOOK.zhTitle[0])return BOOK.titleTokens;if(pair[0]===BOOK.author[0])return BOOK.authorTokens;if(pair[0]===(CH[chapter].labelTrad||CH[chapter].label))return CH[chapter].labelTokens||[];return []}
function tokenAt(pair,i){let tk=wordTokenList(pair).find(t=>t[0]<=i&&i<t[1]);if(tk)return tk;let ch=pair[0][i],key=pair[1][i];return [i,i+1,key,[D[ch]?.[0]||'']]}
function tokenInfo(pair,tk){let [a,b,k,py]=tk, base=LEX[k]||ensureCatalogEntry(k)||checkLevel(k,{s:k,t:pair[0].slice(a,b),py,pt:[D[pair[0][a]]?.[1]||'Não catalogado']}),entry=contextLevel(k,base,py);
 return {a,b,key:k,py,entry,trad:pair[0].slice(a,b),simp:pair[1].slice(a,b),shown:(prefs.script==='traditional'?pair[0]:pair[1]).slice(a,b)}}
function refreshHighlights(){for(const el of $('book').querySelectorAll('.han[data-known-key]'))el.classList.toggle('known-word',prefs.showKnown!==false&&!!known[el.dataset.knownKey])}
function setKnown(word,isKnown){setMaster(word,isKnown?4:0)}
function knownButton(w){const b=document.createElement('button');b.className='study-known-btn';
 const update=()=>{let v=!!known[w.key];b.textContent=v?'✓ Já conheço · remover marcação':'Marcar como conhecida';b.setAttribute('aria-pressed',String(v))};
 b.onclick=()=>{setKnown(w,!known[w.key]);update()};update();return b
}
function distinctSenses(values){const seen=new Set();return values.filter(x=>{if(!x)return false;const v=x.trim().toLocaleLowerCase('pt-BR');if(seen.has(v))return false;seen.add(v);return true})}
function sensesHTML(values){return '<ul class="study-senses">'+distinctSenses(values).slice(0,5).map(v=>'<li>'+safe(v)+'</li>').join('')+'</ul>'}
function wordSenses(w){
 const e=w.entry,fragment=FRAG[w.key],f=fragment?[fragment[0],fragment[1]]:[],key=pinyinKey(w.py);
 const explicit=(e.pt||[]).filter(v=>{const m=v.match(/^\(([^)]+)\)/);return m&&pinyinKey(m[1])===key});
 return distinctSenses([...explicit,e.contextPt,...f,...(e.pt||[])])
}
function tokenPyHTML(pair,tokens,a,b){
 let str=prefs.script==='traditional'?pair[0]:pair[1],i=a,out='';
 const sym={'，':',','。':'.','；':';','！':'!','？':'?','：':':','、':',','“':'“','”':'”','……':'…'};
 for(const t of tokens){if(t[1]<=a||t[0]>=b)continue;
  const st=Math.max(a,t[0]),end=Math.min(b,t[1]);
  if(st>i){out+='<span class="py-punct">'+safe(str.slice(i,st).split('').map(c=>sym[c]||c).join(''))+'</span>'}
  out+='<span class="py-word">'+t[3].slice(st-t[0],end-t[0]).map(toneHTML).join('')+'</span>';i=end;
 }
 if(i<b)out+='<span class="py-punct">'+safe(str.slice(i,b).split('').map(c=>sym[c]||c).join(''))+'</span>';
 return out
}
function toneLegend(){let el=document.createElement('div');el.className='tone-legend';el.innerHTML=['mā','má','mǎ','mà','ma'].map((v,i)=>'<div>'+toneHTML(v)+'<span>'+(i===4?'neutro':(i+1)+'º tom')+'</span></div>').join('');return el}



function studySection(title,html){let e=document.createElement('section');e.className='study-section';e.innerHTML=(title?'<h3>'+safe(title)+'</h3>':'')+html;return e}
function studyDisclosure(title,open=false){let details=document.createElement('details');details.className='study-disclosure';details.open=open;let summary=document.createElement('summary');summary.textContent=title;let content=document.createElement('div');content.className='disclosure-content';details.append(summary,content);return {details,content}}
function studyActions(buttons){let dest=$('panel-actions');dest.replaceChildren();let row=document.createElement('div');row.className='sheet-actions';row.append(...buttons);dest.append(row);dest.hidden=false}
function studyBtn(label,handler,primary=false){let b=document.createElement('button');b.className=primary?'primary':'secondary';b.textContent=label;b.onclick=handler;return b}
function compactKnown(w,primary=false){let b=document.createElement('button');b.className=primary?'primary known-control':'known-toggle';const update=()=>{let v=!!known[w.key];b.textContent=v?'✓ Conhecida':(primary?'Já conheço':'Conheço');b.setAttribute('aria-pressed',String(v));b.setAttribute('aria-label',(v?'Desmarcar ':'Marcar como conhecida: ')+w.key)};b.onclick=()=>{setKnown(w,!known[w.key]);update()};update();return b}

function renderChar(){
 const s=selected,d=D[s.ch],panel=$('panel');if(!s)return;
 const w=s.word,defs=w?wordSenses(w):[s.meaning],main=defs[0]||s.meaning;
 const hero=document.createElement('div');hero.className='study-hero';
 hero.innerHTML='<div class="hanzi-heading" lang="zh">'+safe(w?w.shown:s.shown)+'</div><div class="study-word-py">'+pyHTML(w?w.py:[s.py])+'</div>'+(w?levelHTML(w.entry):'')+'<div class="lead-meaning">'+safe(main)+'</div>';
 if(defs.length>1)hero.innerHTML+='<div class="study-subtitle" style="margin-top:12px">Outros sentidos</div>'+sensesHTML(defs.slice(1));
 if(w?.entry.charFallback){let note=document.createElement('p');note.className='study-note';note.textContent='Caractere isolado; sem nível de palavra confirmado.';hero.append(note)}
 panel.append(hero);
 if(w){let pi=CH[chapter].paras.findIndex(p=>p===s.pair);let c=wordContext(w,s.pair,pi);if(pi>=0){let ctx=studySection('No contexto','<div class="translation-context-zh">'+safe(c.zh)+'</div><div class="translation-context-py">'+pyHTML(c.py)+'</div><div class="translation-context">'+safe(c.pt||'Tradução de frase não fornecida')+'</div>');const actions=document.createElement('div');actions.className='phrase-tools';
 actions.append(studyBtn('Traduzir frase',()=>pickPhrase(pi,s.i)),studyBtn('Selecionar trecho',()=>{
   closePanel(true);rangeStart={pi,a:w.a,b:w.b};paintRange(rangeStart,rangeStart);
   $('pick-bar').hidden=false
 }));
 panel.append(actions,ctx)}const col=collocationSection(w.key,w.py);if(col)panel.append(col);panel.append(masterControl(w))}
 let charEnt=checkLevel(s.pair[1][s.i],{});
 const charDetail=studyDisclosure('Detalhes do caractere',false);if(w&&w.b-w.a>1){const summary=charDetail.details.children[0];summary.innerHTML='<span class="compact-character"><span lang="zh">'+safe(s.shown)+'</span> '+toneHTML(s.py)+' <span class="compact-character-meaning">'+safe(s.meaning)+'</span></span>'}
 charDetail.content.innerHTML='<div class="study-character"><div class="mini-glyph" lang="zh">'+safe(s.shown)+'</div><div><div>'+toneHTML(s.py)+'</div><div class="mini-meaning">'+safe(s.meaning)+'</div><div class="study-subtitle">'+(s.shown!==s.ch?'Tradicional: '+safe(s.ch):d[3]!==s.ch?'Simplificado: '+safe(d[3]):'')+'</div>'+(charEnt?.char?'<div class="study-subtitle">Hanzi · primeira ocorrência</div>'+levelHTML(charEnt,'char'):'')+(s.alt?'<div class="alt">Outras leituras: '+altReadingHTML(s.alt)+'</div>':'')+'</div></div>';
 if(!w||w.b-w.a===1)charDetail.details.open=false;
 const components=componentSection(s.pair[1][s.i],s.shown);if(components)charDetail.content.append(components);panel.append(charDetail.details);
 if(s.phrase&&(!w||s.phrase.entry[0].length>w.b-w.a)){
 const p=s.phrase.entry,word=(prefs.script==='traditional'?s.pair[0]:s.pair[1]).slice(s.phrase.at,s.phrase.at+p[0].length);
 panel.append(studySection('Expressão no contexto','<div class="translation-context-zh" lang="zh">'+safe(word)+'</div><div class="translation-context-py">'+pyHTML(p[1].split(' '))+'</div><div class="translation-context">'+safe(p[2])+'</div>'))
 }
 let ctx=studySection('No texto','');ctx.append(createContext(s.pair,s.i));panel.append(ctx);
 let sound=studyBtn('Ouvir',()=>speak(w?w.shown:s.shown));
 let save=studyBtn(vocab[s.ch]?'✓ Salvo':'Salvar hanzi',()=>{if(vocab[s.ch]){delete vocab[s.ch];save.textContent='Salvar hanzi'}else{vocab[s.ch]={py:s.py,meaning:s.meaning,simplified:s.pair[1][s.i]||D[s.ch][3]};save.textContent='✓ Salvo';}if(!store()){save.textContent='Alteração não salva';return}showToast(vocab[s.ch]?'Adicionado ao vocabulário':'Removido do vocabulário')});
 studyActions(w?[sound,save,studyBtn(cards[w.key]?'✓ Na revisão':'Adicionar à revisão',()=>{let pi=CH[chapter].paras.findIndex(p=>p===s.pair);if(addReview(w,s.pair,pi))$('panel-actions').querySelector('.primary').textContent='✓ Na revisão'},true)]:[sound,save]);
}
function audioStatus(message){const el=$('audio-status');el.textContent=message;el.hidden=!message;const local=$('panel').querySelector('.audio-status-local');if(local)local.textContent=message;else if(!$('overlay').hidden&&message){const p=note(message);p.classList.add('audio-status-local');p.setAttribute('role','status');$('panel').prepend(p)}}
function speak(t){stopReadingAudio();if(!('speechSynthesis' in window)){audioStatus('Voz indisponível neste navegador. Use um navegador com síntese de voz.');return}let voices=speechSynthesis.getVoices(),voice=voices.find(v=>/^zh[-_]CN/i.test(v.lang))||voices.find(v=>/^zh|cmn/i.test(v.lang));if(!voice){audioStatus('Instale uma voz de mandarim nas configurações de idioma e síntese de voz do dispositivo.');return}speechSynthesis.cancel();let u=new SpeechSynthesisUtterance(t);u.lang=voice.lang;u.voice=voice;u.rate=.82;u.onerror=()=>audioStatus('Não foi possível reproduzir a voz. Tente outra voz do dispositivo.');speechSynthesis.speak(u)}

function progressOf(b){let pos=b.id===bookId?{chapter,ratio:reading}:positions[b.id]||{chapter:0,ratio:0},sizes=b.sizes||b.chapters.map(c=>c.paras.reduce((n,p)=>n+p[0].length,0)),i=bounded(pos.chapter,0,sizes.length-1)|0;
return Math.round(100*(sizes.slice(0,i).reduce((x,y)=>x+y,0)+sizes[i]*bounded(pos.ratio,0,1))/Math.max(1,sizes.reduce((x,y)=>x+y,0)))}
let bookSelectionSerial=0;
async function selectBook(id){
 const b=BOOKS.find(x=>x.id===id);if(!b)return false;
 const ticket=++bookSelectionSerial;store();
 if(!b.chapters){
  const status=$('book-load-status');status.hidden=false;status.textContent='Carregando '+b.title+'…';
  try{await ensureBook(b)}catch(error){if(ticket===bookSelectionSerial){status.hidden=false;status.textContent='Não foi possível carregar a obra. Toque novamente para tentar.'}return false}
  if(ticket!==bookSelectionSerial)return false;
  status.hidden=true;corpusCache.clear();
 }
 unavailableBook=null;closePanel(true);
 if(id!==bookId){songIndex=0;bookId=id;BOOK=b;CH=b.chapters;metrics();chapter=bounded(positions[id]?.chapter,0,CH.length-1)|0;reading=bounded(positions[id]?.ratio,0,1)}
 applyPrefs();render(reading,positions[id]);store();return true;
}
function tableOfContents(){
 openPanel('toc','Sumário',BOOK.title+' · '+(BOOK.kind==='song'?'Letra':chapterCount()));
 const panel=$('panel');
 let search=null;
 if(isBras()){search=input('Buscar capítulo por número ou título');search.type='search';search.setAttribute('aria-label','Buscar capítulo');panel.append(search)}
 let list=document.createElement('div');list.className='toc-list';
 CH.forEach((c,i)=>{let b=document.createElement('button');b.className='toc-row';b.setAttribute('aria-current',String(chapter===i));b.innerHTML='<span class="num" lang="zh">'+safe(BOOK.kind==='song'?'歌词':isBras()?((i?i+'. ':'')+c.label):c.label)+'</span><small>'+(BOOK.kind==='song'?'Letra':numbered()?safe(c.labelPt):'Seção '+(i+1))+'</small>'+(chapter===i?'<span class="tick">●</span>':'');b.onclick=()=>{closePanel(true);go(i)};list.append(b)});
 panel.append(list);
 if(search)search.oninput=()=>{const q=search.value.trim().normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();Array.from(list.children).forEach((b,i)=>{const title=(CH[i].labelPt+' '+CH[i].label).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();b.hidden=!!q&&(!/^\d+$/.test(q)?!title.includes(q):i!==Number(q))})};
 studyActions([studyBtn('Voltar à biblioteca',libraryPanel),studyBtn('Vocabulário',masteryPanel),studyBtn('Sobre a obra e ajuda',showAbout),studyBtn('Modo imersivo',()=>{closePanel(true);setFocus(true)})])
}
function libraryPanel(){return libraryPage();}
function legacyLibraryPanel(){
 if(!rendering)reading=scrollRatio();store();
 openPanel('library','Biblioteca','Contos e músicas em mandarim');
 const panel=$('panel');let shelf=document.createElement('div');shelf.className='library-shelf';
 let category=null;
 BOOKS.forEach(b=>{
  const group=b.kind==='song'?'Músicas':'Contos';if(group!==category){category=group;let heading=document.createElement('h3');heading.className='library-group-title';heading.textContent=group;shelf.append(heading)}
  let pct=progressOf(b),card=document.createElement('button');card.className='library-item';card.setAttribute('aria-label',b.title+', '+pct+'% lido');card.setAttribute('aria-current',String(b.id===bookId));
  card.innerHTML='<div class="library-cover '+(b.kind==='song'?'song':(b.id==='incident'||b.id==='jung-ch1'||b.id==='silence-ch1')?b.id:'madman')+'"><span class="cover-title" lang="zh">'+safe(b.zhTitle[prefs.script==='traditional'?0:1])+'</span><span class="cover-author">'+(b.kind==='song'?'♫':'鲁迅')+'</span></div><div class="library-info"><div class="library-title">'+safe(b.title)+'</div><div class="library-meta">'+safe(b.creator||'Lu Xun · '+b.year)+'</div><div class="library-description">'+safe(b.summary)+'</div><div class="library-track" role="progressbar" aria-label="Progresso" aria-valuenow="'+pct+'" aria-valuemin="0" aria-valuemax="100"><span style="width:'+pct+'%"></span></div><div class="library-meta library-status">'+(pct===100?'Concluído':pct>0?'Continuar · '+pct+'%':'Começar leitura')+'</div></div>';
  card.onclick=()=>selectBook(b.id);shelf.append(card);
 if(b.id==='bras-cubas'){const links=document.createElement('div');links.className='apex-actions';links.append(studyBtn('Sumário · 160 capítulos',async()=>{if(await selectBook(b.id))tableOfContents()}));shelf.append(links)}
 if(b.id==='liu-cixin-san-ti-1-2'){
   const links=document.createElement('div');links.className='apex-actions';
   (b.chapterIndex||b.chapters).forEach((c,i)=>links.append(studyBtn((i+1)+'. '+c.labelPt,async()=>{
     if(await selectBook(b.id))go(i,0)
   })));
   shelf.append(links);
 }
 });
 panel.append(shelf);
 studyActions([studyBtn('Sumário',tableOfContents),studyBtn('Continuar leitura',()=>selectBook(bookId),true)])
}
$('toc').onclick=libraryPanel;
function settingChoices(container,title,values,current,callback){let area=document.createElement('div');area.className='field';let label=document.createElement('div');label.className='field-title';label.textContent=title;let row=document.createElement('div');row.className='choices';values.forEach(([k,v])=>{let b=document.createElement('button');b.textContent=v;b.setAttribute('aria-pressed',String(k===current));b.onclick=()=>{callback(k);for(let el of row.children)el.setAttribute('aria-pressed',String(el===b))};row.append(b)});area.append(label,row);container.append(area)}
function settingRange(container,title,min,max,step,value,fmt,callback){let area=document.createElement('div');area.className='field';let label=document.createElement('label');let inp=document.createElement('input');inp.type='range';inp.id='range-'+title.replaceAll(' ','-');inp.min=min;inp.max=max;inp.step=step;inp.value=value;label.htmlFor=inp.id;let span=document.createElement('span');span.textContent=fmt(value);label.append(title,span);inp.oninput=()=>{span.textContent=fmt(Number(inp.value));callback(Number(inp.value))};area.append(label,inp);container.append(area)}
function adjust(fn,redraw=false){
 const pos=rendering&&renderTarget?{...renderTarget}:capturePosition();fn();applyPrefs();
 if(redraw){render(pos.ratio,pos);store();return}
 const serial=++renderSerial;rendering=true;renderTarget=pos;
 requestAnimationFrame(()=>{if(serial!==renderSerial)return;restorePosition(pos);rendering=false;renderTarget=null;updateProgress();store()});
}
$('settings').onclick=()=>{openPanel('settings','Aparência');let p=$('panel');settingChoices(p,'Pinyin acima dos hanzi',[['off','Oculto'],['unknown','Desconhecidas'],['all','Sempre']],prefs.pinyin||'off',v=>{adjust(()=>{prefs.pinyin=v},true);$('settings').click()});settingChoices(p,'Modo de leitura',[['immersive','Imersão'],['assisted','Assistido'],['study','Estudo']],prefs.mode,v=>{adjust(()=>{prefs.mode=v;prefs.pinyin=v==='immersive'?'off':'unknown'},true);$('settings').click()});p.append(note('O botão Pīn alterna entre oculto, apenas desconhecidas e sempre. No modo assistido, o pinyin desaparece ao marcar a palavra como dominada.'));let toc=studyBtn('Sumário',tableOfContents);p.append(toc);settingChoices(p,'Tema',[['dark','Escuro'],['light','Branco']],prefs.theme,v=>adjust(()=>prefs.theme=v));settingChoices(p,'Escrita',[['simplified','简体 Simplificado'],['traditional','繁體 Tradicional']],prefs.script,v=>adjust(()=>prefs.script=v,true));const preview=document.createElement('div');preview.className='type-preview';
 preview.innerHTML='<ruby lang="zh">学<rt>xué</rt>习<rt>xí</rt>中<rt>zhōng</rt>文<rt>wén</rt></ruby>';
 p.append(preview);
 for(const [k,title,min,max] of [['size','Hanzi',20,46],['pySize','Pinyin',9,26],['gutter','Margens laterais',8,64],['vertical','Margens superior e inferior',8,80],['tracking','Entre caracteres',0,10],['paraGap','Entre parágrafos',0,60]]){
   settingRange(p,title,min,max,1,prefs[k],v=>v+' px',v=>adjust(()=>prefs[k]=v))
 }
 settingRange(p,'Entrelinhas',1.55,2.5,.05,prefs.leading,v=>v.toFixed(2),v=>adjust(()=>prefs.leading=v));settingChoices(p,'Destacar palavras conhecidas',[[true,'Sim'],[false,'Não']],prefs.showKnown!==false,v=>{prefs.showKnown=v;refreshHighlights();refreshRubies();store()});let tones=document.createElement('div');tones.className='field';tones.innerHTML='<div class="field-title">Cores dos tons do pinyin</div>';tones.append(toneLegend());p.append(tones);let line=document.createElement('div');line.className='field';let b=document.createElement('button');b.className='secondary';b.textContent='Ativar leitura imersiva';b.onclick=()=>{closePanel();setFocus(true)};line.append(b);line.append(studyBtn('Backup e restauração',backupPanel));p.append(line)};
$('about').onclick=()=>{openPanel('about',BOOK.title,BOOK.zhTitle[0]+' · '+(BOOK.creator||'Lu Xun · '+BOOK.year));let a=document.createElement('div');a.className='about';a.innerHTML=(isBras()?'<p>Machado de Assis · 1881. Texto português: Edições Câmara, 2018 (PDF fornecido). Tradução integral de estudo em mandarim, gerada para o leitor, não uma edição literária oficial. Nomes próprios em alfabeto latino. Tradução contextual alinhada por pequenas orações. Seleções internas podem usar correspondências lexicais aproximadas, com o original em uma área separada.</p>':BOOK.imported?'<p>Conteúdo importado localmente. Traduções de frase apenas quando fornecidas; HSK e pronúncia usam a base local e podem exigir revisão.</p>':BOOK.id==='djavan-eu-te-devoro'?'<p>Djavan · <em>Eu Te Devoro</em>. Letra em português fornecida pelo leitor; tradução didática em mandarim, alinhada por versos e orações. A leitura em voz alta usa apenas a voz falada do dispositivo, sem melodia.</p>':!['madman','incident','ipanema'].includes(BOOK.id)?'<p>'+safe(BOOK.creator||'')+' · '+safe(BOOK.summary||BOOK.title)+'</p>':BOOK.kind==='song'?'<p>Trecho em mandarim e português fornecido por você para estudo. Não é apresentado como tradução oficial. A leitura em voz alta usa a voz falada do aparelho, sem melodia.</p>':'<p>Texto integral de Lu Xun em domínio público. A edição consultada é <a href="'+safe(BOOK.source)+'" target="_blank" rel="noopener noreferrer">'+safe(BOOK.sourceLabel)+'</a>. Tradução própria em português; segmentação em seções para facilitar o estudo.</p>')+'<p>Toque em um hanzi para consultar pinyin, significado e HSK. Selecione uma frase para tradução contextual. Marque palavras como conhecidas; elas ficam destacadas em toda a biblioteca.</p><p>Após o carregamento, a leitura e as consultas usam dados locais. As classificações de palavra foram conferidas com 5.000 entradas HSK 2.0 (2009) e 11.000 HSK 3.0 (programa 2025), da base <a href="https://github.com/marpalo/hsk-vocabulary-dataset" target="_blank" rel="noopener noreferrer">chinese-typing-practice.com/data (Marpalo, CC BY 4.0)</a>. Para hanzi, mostramos a primeira ocorrência no vocabulário, não um nível de palavra isolada. Leituras contextuais e traduções podem conter aproximações. O áudio depende das vozes instaladas no aparelho.</p><p>Progresso separado por obra, preferências e vocabulário compartilhado são gravados neste navegador.</p>';if(!canStore)a.innerHTML+='<p>⚠️ Armazenamento local indisponível neste navegador.</p>';$('panel').append(a)};

let vocabView='known';
function vocabPanel(view=vocabView){
 if(typeof view!=='string')view=vocabView;vocabView=view;
 let saved=Object.entries(vocab).filter(([k])=>D[k]),learnt=Object.entries(known).filter(([k])=>LEX[k]);
 openPanel('vocab','Vocabulário',learnt.length+' palavras conhecidas · '+saved.length+' hanzi salvos');
 const p=$('panel'),tabs=document.createElement('div');tabs.className='vocab-tabs';
 for(const [v,label] of [['known','Conhecidas ('+learnt.length+')'],['saved','Salvas ('+saved.length+')']]){let b=document.createElement('button');b.textContent=label;b.setAttribute('aria-pressed',String(v===view));b.onclick=()=>vocabPanel(v);tabs.append(b)}
 p.append(tabs,studyBtn('Abrir revisão Anki · '+dueCards().length+' pendentes',reviewPanel,true));
 let entries=view==='known'?learnt:saved;
 if(!entries.length){let emp=document.createElement('div');emp.className='empty';emp.textContent=view==='known'?'Marque uma palavra como conhecida durante a leitura. Ela ficará destacada no conto.':'Toque em um hanzi durante a leitura e salve-o para revisar aqui.';p.append(emp);return}
 let toolbar=document.createElement('div');toolbar.className='sheet-actions';toolbar.style.margin='0 0 10px';let exp=document.createElement('button');exp.className='secondary';exp.textContent=view==='known'?'Exportar conhecidas · CSV para Anki':'Exportar salvas · CSV para Anki';exp.onclick=view==='known'?exportKnownCSV:exportCSV;toolbar.append(exp);p.append(toolbar);
 const list=document.createElement('div');list.className='vocab-list';
 for(let [k,v] of entries){
  let item=document.createElement('div');item.className='vocab-item';let w=document.createElement('button');w.className='vocab-word';
  let e=LEX[k],display=view==='known'?(prefs.script==='traditional'?(v.trad||e.t):k):(prefs.script==='traditional'?k:(v.simplified||D[k][3]));
  const py=view==='known'?(v.py||e.py.join(' ')):(v.py||D[k][0]),meaning=view==='known'?(v.meaning||e.pt[0]||''):D[k][1];
  w.innerHTML='<span class="vc" lang="zh">'+safe(display)+'</span><span><strong>'+pyHTML(py.split(/\s+/))+'</strong><small>'+safe(meaning)+'</small>'+(view==='known'?'<span class="hsk-inline">'+safe(hskText(e))+'</span>':'')+'</span>';w.onclick=()=>speak(display);
  let del=document.createElement('button');del.className='icon small';del.setAttribute('aria-label','Remover '+display);del.innerHTML='<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 10v7M14 10v7"/></svg>';del.onclick=()=>{if(view==='known'&&!confirm('Remover esta palavra do vocabulário conhecido?'))return;const before={known:known[k],mastery:mastery[k],vocab:vocab[k]};if(view==='known'){delete known[k];delete mastery[k];refreshHighlights();refreshRubies()}else delete vocab[k];store();vocabPanel(view);$('panel').prepend(studyBtn('Desfazer remoção',()=>{if(before.known!==undefined)known[k]=before.known;if(before.mastery!==undefined)mastery[k]=before.mastery;if(before.vocab!==undefined)vocab[k]=before.vocab;refreshHighlights();refreshRubies();store();vocabPanel(view)}))};
  item.append(w,del);list.append(item)
 }
 p.append(list)
}
$('vocab').onclick=()=>vocabPanel();
function exportKnownCSV(){let esc=s=>'"'+String(s).replaceAll('"','""')+'"',lines=['Hanzi;Pinyin;Português;Tradicional;HSK 2.0;HSK 3.0'];for(const[k,v]of Object.entries(known)){let e=LEX[k];if(e)lines.push([k,v.py||e.py.join(' '),v.meaning||e.pt[0],v.trad||e.t,(e.levels?.[0]||[e.l2].filter(Boolean)).join('/'),(e.levels?.[1]||[e.l3].filter(Boolean)).map(hskLevel).join('/')].map(esc).join(';'))}let blob=new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Biblioteca_Mandarim_Conhecidas.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function exportCSV(){let esc=s=>'"'+String(s).replaceAll('"','""')+'"';let lines=['Hanzi;Pinyin;Português;Tradicional'];for(let[c,d]of Object.entries(vocab)){if(!D[c])continue;lines.push([d.simplified||D[c][3],d.py||D[c][0],D[c][1],c].map(esc).join(';'))}let blob=new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob);let a=document.createElement('a');a.href=url;a.download='Biblioteca_Mandarim_Vocabulario.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
addEventListener('pagehide',flushReading);addEventListener('beforeunload',flushReading);

/* Offline translations: offsets refer to UTF-16 positions in the untouched source. */
function joinTranslation(segments){return segments.map(x=>x[2]).join(' ').replace(/\s+([,;:.?!])/g,'$1').replace(/\s+([”])/g,'$1').replace(/([“])\s+/g,'$1').trim()}
let pendingSelection=null,selectionTimer=null,pointerDown=null,suppressHanUntil=0,selectionActionPressed=false;
function hasNativeSelection(){const s=window.getSelection?.();return !!s&&!s.isCollapsed&&!!s.toString().trim()}
function clearTextSelection(){
 cancelPick();
 clearTimeout(selectionTimer);pendingSelection=null;
 const action=$('selection-action');if(action)action.hidden=true;
 const s=window.getSelection?.();
 if(s&&!s.isCollapsed&&$('book').contains(s.anchorNode))s.removeAllRanges();
}
function readSelection(){
 if(prefs.language!=='zh'||!$('overlay').hidden)return null;
 const s=window.getSelection?.();if(!s||s.rangeCount===0||s.isCollapsed)return null;
 const r=s.getRangeAt(0),book=$('book');
 if(!book.contains(r.startContainer)||!book.contains(r.endContainer))return null;
 const groups=[];
 for(const el of book.querySelectorAll('.chapter p[data-para]')){
  if(!r.intersectsNode(el))continue;
  const txt=el.textContent;
  const within=(node,offset,fallback)=>{
   if(node!==el&&!el.contains(node))return fallback;
   let a=document.createRange();a.selectNodeContents(el);a.setEnd(node,offset);return a.toString().length
  };
  let a=within(r.startContainer,r.startOffset,0),b=within(r.endContainer,r.endOffset,txt.length);
  if(b<=a)continue;
  for(const t of CH[chapter].tokens[+el.dataset.para]){
    if(t[0]<a&&a<t[1])a=t[0];
    if(t[0]<b&&b<t[1])b=t[1];
  }
  if(b<=a)continue;
  const snippet=txt.slice(a,b);if(!han.test(snippet))continue;
  groups.push({pi:Number(el.dataset.para),a,b,txt,snippet})
 }
 return groups.length?{chapter,groups,selected:groups.map(x=>x.snippet).join('\n')}:null
}
function selectionChanged(){
 if(selectionActionPressed)return;
 const s=readSelection();
 pendingSelection=s;
 $('selection-action').hidden=!s;
}
document.addEventListener('selectionchange',()=>{
 clearTimeout(selectionTimer);selectionTimer=setTimeout(selectionChanged,125)
});
$('book').addEventListener('pointerdown',e=>{pointerDown={x:e.clientX,y:e.clientY};suppressHanUntil=0});
$('book').addEventListener('pointermove',e=>{
 if(pointerDown&&Math.hypot(e.clientX-pointerDown.x,e.clientY-pointerDown.y)>8)suppressHanUntil=Date.now()+350;
});
document.addEventListener('pointerup',()=>{
 pointerDown=null;if(hasNativeSelection()){suppressHanUntil=Date.now()+350;selectionChanged()}
});
document.addEventListener('pointercancel',()=>{pointerDown=null});
function syllableExact(group,ci){
 const orig=CH[ci].paras[group.pi][0].slice(group.a,group.b).replace(/^[“”"\s，。；？！：]+|[“”"\s，。；？！：]+$/g,'');
 if(orig.length<2)return null;
 const p=PHRASES.find(x=>x[0]===orig);
 return p?p[2]:null;
}
// The original book is aligned by clauses; a sub-clause may only have a lexical correspondence.
function semanticBounds(text,a,b){
 while(a<b&&/[\p{P}\p{Z}\s]/u.test(text[a]))a++;
 while(b>a&&/[\p{P}\p{Z}\s]/u.test(text[b-1]))b--;
 return [a,b];
}
function literalSelection(c,g,a,b){
 const list=c.tokens[g.pi].filter(t=>t[0]<b&&t[1]>a);
 const words=list.map(t=>{
  const entry=LEX[t[2]],defs=entry?.pt||[];
  const meaning=defs.find(x=>x&&!/^Tradução indisponível|^Não catalogado/i.test(x));
  return t[2]+' — '+(meaning?meaning.split(';')[0].replace(/^\([^)]*\)\s*/,'').trim()||meaning:'sem tradução lexical confirmada');
 });
 return words.join(' · ')||g.txt.slice(a,b);
}
function brasSelection(sel,g){
 const c=CH[sel.chapter],row=c.alignment[g.pi],segments=c.translation[g.pi];
 const anchors=row[2],pt=row[0],matches=segments.filter(x=>x[0]<g.b&&x[1]>g.a);
 if(!matches.length)return null;
 let parts=[],partial=false,gloss=false,approx=false;
 for(const seg of matches){
   const a=Math.max(g.a,seg[0]),b=Math.min(g.b,seg[1]);
   const [sa,sb]=semanticBounds(g.txt,seg[0],seg[1]);
   if(a<=sa&&b>=sb){parts.push(seg[2]);continue}
   partial=true;
   const [left,right]=semanticBounds(g.txt,a,b);
   // Match short selected phrases to their Portuguese words where the bilingual
   // alignment has sufficient evidence. Never interpolate character lengths.
   const found=anchors.filter(t=>t[0]>=left&&t[1]<=right);
   const selectedTokens=c.tokens[g.pi].filter(t=>t[0]<right&&t[1]>left);
   const first=found[0],last=found.at(-1);
   const functionWords=new Set(['这','那','个','位','部','本','只','条','张','件','名','些','的','了','着','过','地','得','一']);
   const contentTokens=selectedTokens.filter(t=>!functionWords.has(t[2]));
   const covered=contentTokens.filter(t=>found.some(f=>t[0]===f[0]&&t[1]===f[1])).length;
   const coverage=contentTokens.length?covered/contentTokens.length:0;
   let ptA=first?.[2],ptB=last?.[3];
   if(first&&last&&coverage>=.6&&first[0]-left<=3&&right-last[1]<=3&&ptB>ptA){
     // Keep an adjacent demonstrative/article when it is present in the selected Chinese.
     const prefix=g.txt.slice(left,first[0]);
     if(/^[这那這]/u.test(prefix)){
       const det=pt.slice(Math.max(0,ptA-18),ptA).match(/\b(?:este|esta|estes|estas|esse|essa|esses|essas|aquele|aquela|aqueles|aquelas)\s+$/i);
       if(det)ptA-=det[0].length;
     }
     parts.push(pt.slice(ptA,ptB));approx=true;
   }else{
     parts.push(literalSelection(c,g,a,b));gloss=true;
   }
 }
 const start=matches[0][0],end=matches.at(-1)[1];
 return {text:parts.join(' ').trim(),expanded:false,source:g.snippet,sentence:joinTranslation(matches),sentenceSource:g.txt.slice(start,end),sentenceStart:start,sentenceEnd:end,hasContext:partial,exact:null,partial,gloss,approx};
}
function contextualSelection(sel){
 return sel.groups.map(g=>{
  if(CH[sel.chapter].alignment)return brasSelection(sel,g);
  const segments=CH[sel.chapter].translation[g.pi];
  const matches=segments.filter(x=>x[0]<g.b&&x[1]>g.a);
  if(!matches.length)return {text:'Tradução de frase não fornecida',expanded:false,source:g.snippet,sentence:'Tradução de frase não fornecida',sentenceSource:g.snippet,sentenceStart:g.a,sentenceEnd:g.b,hasContext:false,exact:null};
  const first=segments.indexOf(matches[0]),last=segments.indexOf(matches.at(-1));
  let lo=first,hi=last;
  // Include the complete containing sentence(s) for context, without crossing paragraphs.
  const isEnd=x=>/[。！？][”"'’\s]*$|…[”"'’\s]*$/u.test(g.txt.slice(x[0],x[1]));
  while(lo>0&&!isEnd(segments[lo-1]))lo--;
  while(hi<segments.length-1&&!isEnd(segments[hi]))hi++;
  const context=segments.slice(lo,hi+1);
  const expanded=matches[0][0]<g.a||matches.at(-1)[1]>g.b;
  return {text:joinTranslation(matches),expanded,source:g.txt.slice(matches[0][0],matches.at(-1)[1]),sentence:joinTranslation(context),sentenceSource:g.txt.slice(context[0][0],context.at(-1)[1]),sentenceStart:context[0][0],sentenceEnd:context.at(-1)[1],hasContext:lo!==first||hi!==last,exact:syllableExact(g,sel.chapter)}
 }).filter(Boolean)
}

function selectedStudy(sel){
 const groups=sel.groups.map(g=>{
  const pair=CH[sel.chapter].paras[g.pi],tokens=CH[sel.chapter].tokens[g.pi];
  const t=pair[0].slice(g.a,g.b).replace(/^[“”"\s，。；？！：]+|[“”"\s，。；？！：]+$/g,'');
  const key=pair[1].slice(g.a,g.b).replace(/^[“”"\s，。；？！：]+|[“”"\s，。；？！：]+$/g,'');
  const frag=FRAG[key],exactWord=LEX[key],phrase=PHRASES.find(x=>x[0]===t);
  let exact=frag?frag[0]:phrase?phrase[2]:exactWord?(exactWord.contextPt||exactWord.pt[0]):null;
  const alternatives=distinctSenses([frag?.[1],phrase?.[2],...(exactWord?.pt||[])]).filter(v=>v!==exact);
  let list=tokens.filter(t=>t[0]<g.b&&t[1]>g.a).map(t=>({...tokenInfo(pair,t),cut:t[0]<g.a||t[1]>g.b}));
  return {pair,tokens,g,exact,alternatives,values:list,py:tokenPyHTML(pair,tokens,g.a,g.b)}
 });
 return groups
}

function showTranslation(sel){
 const results=contextualSelection(sel);if(!results.length)return;
 const study=selectedStudy(sel),original=sel.selected;
 selectionActionPressed=false;openPanel('translation','Tradução');
 const panel=$('panel'),hero=document.createElement('div');hero.className='study-hero';
 const sourceLang=prefs.script==='traditional'?'zh-Hant':'zh-Hans',one=study.length===1?study[0]:null,aligned=!!CH[sel.chapter].alignment,single=one&&one.exact&&(!aligned||results[0].partial);
 const source=document.createElement('div');source.className='selection-heading';source.lang=sourceLang;source.textContent=original;hero.append(source);
 const py=document.createElement('div');py.className='selection-pinyin';py.setAttribute('aria-label','Pinyin da seleção');py.innerHTML=study.map(g=>g.py).join('<br>');hero.append(py);
 let lab=document.createElement('div');lab.className='study-subtitle';lab.textContent=single?'Sentido do trecho':aligned?(results.some(x=>x.gloss)?'Sentido literal do trecho':results.some(x=>x.approx)?'Correspondência aproximada':'Tradução do trecho'):results.some(x=>x.expanded)?'Tradução da oração em contexto':'Português';hero.append(lab);
 let res=document.createElement('div');res.className='translation-result';res.textContent=single||results.map((x,i)=>(!aligned||x.partial)&&study[i].exact||x.text).join('\n\n');hero.append(res);
 if(results.some(x=>x.expanded)&&!single){let n=document.createElement('p');n.className='study-note';n.textContent='A seleção foi ampliada à oração correspondente para preservar o sentido.';hero.append(n)}
 if(aligned&&!single&&results.some(x=>x.gloss||x.approx)){const n=document.createElement('p');n.className='study-note';n.textContent=results.some(x=>x.gloss)?'Não há equivalência exata cadastrada para toda esta seleção. A glosa mostra apenas o vocabulário selecionado; abra a oração abaixo para entender o contexto.':'Correspondência lexical aproximada com o original em português. A oração completa fica disponível abaixo.';hero.append(n)}
 panel.append(hero);
 if(one&&one.alternatives.length)panel.append(studySection('Outras traduções possíveis',sensesHTML(one.alternatives)));
 if(results.some(x=>x.hasContext||x.expanded)||single){
  let c=studyDisclosure(aligned?'Oração correspondente no original':'Frase completa',!aligned&&!single&&results.some(x=>x.expanded));
  results.forEach((x,i)=>{let zh=document.createElement('div');zh.className='translation-context-zh';zh.lang=sourceLang;zh.textContent=x.sentenceSource;
   let py=document.createElement('div');py.className='translation-context-py';const st=study[i];py.innerHTML=tokenPyHTML(st.pair,st.tokens,x.sentenceStart,x.sentenceEnd);
   let pt=document.createElement('div');pt.className='translation-context';pt.textContent=x.sentence;c.content.append(zh,py,pt)});
  panel.append(c.details)
 }
 const words=study.flatMap(x=>x.values),dedup=new Map();for(const w of words){const key=w.key+'|'+w.py.join(' ');if(!dedup.has(key)||w.cut)dedup.set(key,w)}
 const lex=studyDisclosure('Vocabulário · '+dedup.size,!!single||results.some(x=>x.expanded));
 for(const w of dedup.values()){
  let item=document.createElement('div');item.className='lexical-row';let head=document.createElement('div');head.className='lexical-row-head';
  let left=document.createElement('div');left.innerHTML='<span class="row-hanzi" lang="zh">'+safe(w.shown)+'</span><span class="row-pinyin">'+pyHTML(w.py)+'</span>';head.append(left,compactKnown(w));item.append(head);
  let body=document.createElement('div');body.innerHTML=levelHTML(w.entry)+sensesHTML(wordSenses(w))+(w.cut?'<div class="row-note">A seleção contém parte desta palavra.</div>':'');item.append(body);lex.content.append(item)
 }
 panel.append(lex.details);
 studyActions([studyBtn('Ouvir trecho',()=>speak(original)),studyBtn('Ler em português',()=>{closePanel();toggleLanguage('pt')},true)])
}
$('translate-selection').addEventListener('pointerdown',e=>{selectionActionPressed=true;e.preventDefault()});
$('translate-selection').addEventListener('click',()=>{let sel=pendingSelection||readSelection();selectionActionPressed=false;if(sel)showTranslation(sel)});
$('translate-selection').addEventListener('pointercancel',()=>{selectionActionPressed=false;selectionChanged()});
$('selection-dismiss').addEventListener('pointerdown',e=>e.preventDefault());
$('selection-dismiss').onclick=clearTextSelection;
function toggleLanguage(force){
 const next=force||(prefs.language==='pt'?'zh':'pt');
 if(prefs.language===next)return;
 adjust(()=>{prefs.language=next},true);
}
$('language').onclick=()=>toggleLanguage();

/* HSK Books extension. All data stays on this device. */
const APEX_DAY=86400000, MASTER=['Nova','Reconhecida','Aprendendo','Familiar','Dominada'];
let mastery=Object.assign(Object.create(null),stored.mastery||{}),cards=Object.assign(Object.create(null),Object.fromEntries(Object.entries(stored.cards||{}).filter(([k,c])=>c&&typeof c==='object').map(([k,c])=>[k,{...c,py:Array.isArray(c.py)?c.py:typeof c.py==='string'?c.py.split(/\s+/):[]}]))),activity=stored.activity&&typeof stored.activity==='object'?stored.activity:{},imports=Array.isArray(stored.imports)?stored.imports:[];
for(const k of Object.keys(known)) if(!(k in mastery))mastery[k]=4;
prefs.mode=['immersive','assisted','study'].includes(prefs.mode)?prefs.mode:'assisted';
let libraryFilter='all',libraryQuery='',activePage='',songIndex=0,songRepeat=false,songRate=.82,songBusy=false,songSerial=0;
const localDate=(ts=Date.now())=>{let d=new Date(ts);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
function dayStats(){return activity[localDate()]??=( {seconds:0,lookups:0,reviews:0,mastered:0} )}
function stage(k){return known[k]?4:Math.max(0,Math.min(3,Number(mastery[k])||0))}
function setMaster(w,n){
 if(!w?.key||!LEX[w.key])return;
 n=Math.max(0,Math.min(4,n|0));let prev=stage(w.key);
 if(n)mastery[w.key]=n;else delete mastery[w.key];
 if(n===4){known[w.key]={py:w.py.join(' '),trad:w.trad||w.entry.t,meaning:wordSenses(w)[0]||''};if(prev<4)dayStats().mastered++}
 else delete known[w.key];
 refreshHighlights();refreshRubies();store();
}
function refreshRubies(){for(const h of $('book').querySelectorAll('.han[data-known-key]')){
 const k=h.dataset.knownKey,st=stage(k);
 for(let n=1;n<=3;n++)h.classList.toggle('master-'+n,prefs.showKnown!==false&&st===n);
 const p=h.dataset.syllable;const showPy=prefs.pinyin==='all'||(prefs.pinyin==='unknown'&&st<4);if(p&&showPy){h.dataset.ruby=p;h.dataset.tone=String(toneNumber(p))}else{delete h.dataset.ruby;delete h.dataset.tone}
}}
function masterControl(w){let section=studySection('Domínio da palavra',''),row=document.createElement('div');row.className='master-scale';
 MASTER.forEach((label,n)=>{let b=studyBtn(label,()=>{setMaster(w,n);for(let i=0;i<row.children.length;i++)row.children[i].setAttribute('aria-pressed',String(i===stage(w.key)));showToast(label)});b.setAttribute('aria-pressed',String(stage(w.key)===n));row.append(b)});section.append(row);return section}
function wordContext(w,pair,pi){let c=CH[chapter],ts=c?.translation?.[pi]||[], seg=ts.find(s=>s[0]<w.b&&s[1]>w.a);
 let a=seg?seg[0]:Math.max(0,w.a-22),b=seg?seg[1]:Math.min(pair[1].length,w.b+22);
 // For long source segments, keep the entire corresponding translation.
 return {zh:pair[1].slice(a,b),trad:pair[0].slice(a,b),pt:seg?seg[2]:'',py:wordTokenList(pair).filter(t=>t[0]<b&&t[1]>a).flatMap(t=>t[3]),book:BOOK.title,bookId,chapter,pi};
}
function addReview(w,pair,pi){
 if(!w?.key||!LEX[w.key]){showToast('Palavra sem entrada de dicionário.');return}
 const ctx=wordContext(w,pair,pi);
 if(cards[w.key]){showToast('Já está na revisão.');return}
 cards[w.key]={key:w.key,py:w.py,meaning:wordSenses(w)[0]||'',context:ctx,due:Date.now(),s:0,d:0,last:0,reps:0,lapses:0,state:'new'};
 if(stage(w.key)<2)setMaster(w,2);if(store())showToast('Adicionada à revisão');return canStore;
}
function panelMode(type){let page=['library','review','dashboard','import','backup','vocab','catalog'].includes(type);
 $('overlay').classList.toggle('apex-page',page);document.body.classList.toggle('page-open',page);document.body.classList.toggle('dialog-open',!page);
 activePage=page?type:'';if(page)songStop();navActive(type)}
function navActive(type){let v=type==='library'||type==='import'||type==='backup'?'library':type==='review'||type==='vocab'||type==='catalog'?'review':type==='dashboard'?'dashboard':'reading';
 for(const b of document.querySelectorAll('#apex-nav button'))b.setAttribute('aria-current',String(b.dataset.page===v))}
function cover(b){let c=b.kind==='song'?'song':b.id==='bras-cubas'?'bras-cubas':b.imported?'imported':(b.id==='incident'||b.id==='jung-ch1'||b.id==='silence-ch1')?b.id:'madman';return '<div class="library-cover '+c+'"><span class="cover-title" lang="zh">'+safe(b.zhTitle[prefs.script==='traditional'?0:1].slice(0,16))+'</span><span class="cover-author">'+safe(b.creator?.split(' · ')[0]||'鲁迅')+'</span></div>'}
const bookCounts=new Map();
function counts(b){if(bookCounts.has(b.id))return bookCounts.get(b.id);if(b.coverageIndex){const x=b.coverageIndex,r={map:new Map(x.entries),dist:x.dist,n:x.n};bookCounts.set(b.id,r);return r}let map=new Map(),dist=[0,0,0,0],n=0;
 for(const c of b.chapters)for(const line of c.tokens)for(const t of line){let k=t[2],level=contextLevel(k,LEX[k]||ensureCatalogEntry(k),t[3])?.l2||0;map.set(k,(map.get(k)||0)+1);dist[level===0?3:level<=2?0:level<=4?1:2]++;n++}
 let r={map,dist,n};bookCounts.set(b.id,r);return r}
function coverage(b){let c=counts(b),n=0;for(const [k,count] of c.map)if(stage(k)===4)n+=count;return c.n?Math.floor(n/c.n*1000)/10:0}
function bookDifficulty(b){let c=counts(b),n=c.dist[1]+c.dist[2]+c.dist[3];return n/c.n>.45?'Mais exigente':n/c.n>.22?'Intermediária':'Mais acessível'}
function bars(b){let {dist,n}=counts(b);return '<div class="hsk-dist" title="Ocorrências por HSK 2.0: básico, intermediário, avançado e fora da lista">'+dist.map((v,i)=>'<span style="flex:'+v+';background:'+['var(--tone2)','var(--tone3)','var(--tone4)','var(--muted)'][i]+'"></span>').join('')+'</div>'}
function libraryPage(){
 if(!rendering&&$('overlay').hidden)reading=scrollRatio();store();openPanel('library','HSK Books','阅读 · Imersão em mandarim');
 const p=$('panel');
 const head=document.createElement('div');head.className='apex-top';head.innerHTML='<h3>Minha biblioteca</h3>';p.append(head);
 if(unavailableBook)p.append(note('A última obra não pôde ser carregada. Sua posição permanece salva para a próxima tentativa.'));
 if(!canStore)p.append(note('O navegador não permite salvar os dados localmente. Use Backup para exportar seu progresso.'));
 const featured=document.createElement('button');featured.className='apex-feature';featured.innerHTML=cover(BOOK)+'<div style="min-width:0;flex:1"><span class="apex-eyebrow">'+(progressOf(BOOK)>0?'Continuar leitura':'Começar leitura')+'</span><strong>'+safe(BOOK.title)+'</strong><span class="apex-muted resume-location">'+safe(chapterCaption(chapter))+' · '+progressOf(BOOK)+'% lido</span><div class="library-track"><span style="width:'+progressOf(BOOK)+'%"></span></div></div>';featured.onclick=()=>selectBook(bookId);p.append(featured);
 const daily=document.createElement('div');daily.className='library-daily';daily.append(studyBtn(dueCards().length+' revisões disponíveis',reviewPanel),studyBtn('Meta diária · '+prefs.dailyGoal+' min',dashboard));p.append(daily);
 const tools=studyDisclosure('Importar conteúdo e backup',false);tools.content.className+=' library-tools';tools.content.append(studyBtn('Backup',backupPanel),studyBtn('+ Adicionar',importPanel));p.append(tools.details);
 const studyTools=document.createElement('div');studyTools.className='library-daily';studyTools.append(studyBtn('Catálogo HSK · palavras e hanzi',catalogPanel),studyBtn('Radicais e componentes',radicalPanel));p.append(studyTools);

 let search=document.createElement('input');search.className='apex-input';search.placeholder='Buscar na biblioteca';search.setAttribute('aria-label','Buscar na biblioteca');search.value=libraryQuery;p.append(search);
 let filters=document.createElement('div');filters.className='apex-filter';p.append(filters);let shelf=document.createElement('div');shelf.className='library-shelf';p.append(shelf);
 function draw(){filters.replaceChildren();for(const [id,label] of [['all','Todos'],['story','Textos'],['song','Músicas'],['imported','Importados']]){let b=studyBtn(label,()=>{libraryFilter=id;draw()});b.setAttribute('aria-pressed',String(libraryFilter===id));filters.append(b)}
 shelf.replaceChildren();let found=BOOKS.filter(b=>(libraryFilter==='all'||libraryFilter==='imported'&&b.imported||libraryFilter==='story'&&!b.imported&&b.kind!=='song'||libraryFilter==='song'&&b.kind==='song')&&[b.title,b.zhTitle.join(' '),b.creator||'Lu Xun'].join(' ').toLowerCase().includes(libraryQuery.toLowerCase()));
 if(!found.length){shelf.append(note('Nenhuma obra encontrada.'),studyBtn('Limpar busca e filtros',()=>{libraryQuery='';libraryFilter='all';search.value='';draw()}));return}
 for(const [label,group] of [['Textos',found.filter(b=>!b.imported&&b.kind!=='song')],['Músicas',found.filter(b=>b.kind==='song')],['Importados',found.filter(b=>b.imported&&b.kind!=='song')]]){
 if(!group.length)continue;let h=document.createElement('h3');h.className='library-group-title';h.textContent=label;shelf.append(h);
 for(const b of group.sort((a,b)=>coverage(b)-coverage(a))){let pct=progressOf(b),c=counts(b),card=document.createElement('button');card.className='library-item';card.setAttribute('aria-label',b.title+', '+pct+'% lido');card.setAttribute('aria-current',String(b.id===bookId));
 card.innerHTML=cover(b)+'<div class="library-info"><div class="library-title">'+safe(b.title)+'</div><div class="library-meta">'+safe(b.creator||'Lu Xun · '+b.year)+' · '+bookDifficulty(b)+'</div><div class="coverage-line"><strong class="coverage-badge '+(coverage(b)>=98?'coverage-ready':coverage(b)>=95?'coverage-guided':'coverage-intensive')+'">Você conhece '+coverage(b).toLocaleString('pt-BR')+'% · '+(coverage(b)>=98?'Fluente':coverage(b)>=95?'Assistida':'Intensiva')+'</strong><span>'+c.map.size+' palavras únicas</span><span>~'+Math.max(1,Math.ceil(c.n/75))+' min</span></div>'+bars(b)+'<div class="library-track"><span style="width:'+pct+'%"></span></div><div class="library-meta library-status">'+(pct===100?'Concluído':pct>0?'Continuar · '+pct+'%':'Começar leitura')+'</div></div>';
 card.onclick=()=>selectBook(b.id);shelf.append(card);
 if(b.id==='bras-cubas'){const links=document.createElement('div');links.className='apex-actions';links.append(studyBtn('Sumário · 160 capítulos',async()=>{if(await selectBook(b.id))tableOfContents()}));shelf.append(links)}
 if(b.id==='liu-cixin-san-ti-1-2'){
   const links=document.createElement('div');links.className='apex-actions';
   (b.chapterIndex||b.chapters).forEach((c,i)=>links.append(studyBtn((i+1)+'. '+c.labelPt,async()=>{
     if(await selectBook(b.id))go(i,0)
   })));
   shelf.append(links);
 }}
 }}
 search.type='search';search.oninput=()=>{libraryQuery=search.value;draw()};const legend=note('Cobertura: porcentagem de ocorrências conhecidas. Barra colorida = HSK 1–2 / 3–4 / 5–6 / fora da lista; barra fina = leitura.');legend.classList.add('library-legend');p.insertBefore(legend,shelf);draw();p.append(note('Cobertura lexical por ocorrências: ≥98% leitura extensiva; 95–97,9% leitura assistida; abaixo de 95% leitura intensiva. São referências, não garantia de compreensão. Estimativa: 75 palavras/min.'));
}
function note(t){let el=document.createElement('p');el.className='apex-muted';el.textContent=t;return el}
function songStop(){stopReadingAudio();songBusy=false;songSerial++;try{speechSynthesis.cancel()}catch{}}
function songPaint(scroll=false){let rows=$('book').querySelectorAll('.chapter p[data-para]');for(const el of rows)el.classList.toggle('song-active',Number(el.dataset.para)===songIndex);if(scroll)rows[songIndex]?.scrollIntoView({block:'center',behavior:'smooth'});let b=$('song-toggle');if(b)b.textContent=songBusy?'Pausar':'Ouvir verso';let l=$('song-counter');if(l)l.textContent=(songIndex+1)+' / '+rows.length}
function songPlay(){if(songBusy){songStop();songPaint();return}if(!('speechSynthesis'in window)){audioStatus('Voz falada indisponível neste navegador.');return}const voice=speechSynthesis.getVoices().find(v=>/^zh[-_]CN/i.test(v.lang))||speechSynthesis.getVoices().find(v=>/^zh|cmn/i.test(v.lang));if(!voice){audioStatus('Instale uma voz de mandarim nas configurações do dispositivo.');return}
 let pair=CH[chapter].paras[songIndex];if(!pair)return;let serial=++songSerial,u=new SpeechSynthesisUtterance(pair[1]);u.voice=voice;u.lang=voice.lang;u.rate=songRate;songBusy=true;audioStatus('Reproduzindo verso…');songPaint(true);u.onend=()=>{if(serial!==songSerial)return;songBusy=false;audioStatus('');if(songRepeat){setTimeout(()=>{if(serial===songSerial&&BOOK.kind==='song')songPlay()},550)}songPaint()};u.onerror=()=>{if(serial===songSerial){songBusy=false;songPaint();audioStatus('Não foi possível falar o verso. Tente novamente.')}};speechSynthesis.speak(u)}
function songControls(){let w=document.createElement('div');w.className='song-controls';let back=studyBtn('‹ Verso',()=>{songStop();songIndex=Math.max(0,songIndex-1);songPaint(true)}),play=studyBtn('Ouvir verso',songPlay,true);play.id='song-toggle';let next=studyBtn('Verso ›',()=>{songStop();songIndex=Math.min(CH[chapter].paras.length-1,songIndex+1);songPaint(true)}),repeat=studyBtn('Repetir',()=>{songRepeat=!songRepeat;repeat.setAttribute('aria-pressed',String(songRepeat));repeat.textContent=songRepeat?'✓ Repetir':'Repetir'});repeat.setAttribute('aria-pressed',String(songRepeat));
 let rate=document.createElement('select');rate.setAttribute('aria-label','Velocidade da voz');for(const r of [.6,.82,1,1.2]){let o=document.createElement('option');o.value=r;o.textContent=r+'×';o.selected=r===songRate;rate.append(o)}rate.onchange=()=>songRate=Number(rate.value);
 let counter=note('1 / '+CH[chapter].paras.length);counter.id='song-counter';
 w.append(back,play,next,repeat,rate,counter);const practice=studyDisclosure('Praticar e repetir',false);practice.content.className+=' song-practice';practice.content.append(studyBtn('Praticar verso',songExercise),studyBtn('Shadowing',()=>{songStop();shadowPanel(songIndex,0)}));w.append(practice.details);return w}
function songExercise(){songStop();let pair=CH[chapter].paras[songIndex],tokens=CH[chapter].tokens[songIndex];if(!tokens.length)return;let t=tokens[Math.floor(Math.random()*tokens.length)];openPanel('exercise','Completar verso',BOOK.title);let p=$('panel'),prompt=document.createElement('div');prompt.className='apex-review-card';prompt.innerHTML='<div class="review-hanzi">'+safe(pair[1].slice(0,t[0])+'＿＿'+pair[1].slice(t[1]))+'</div>';let inp=document.createElement('input');inp.className='apex-input';inp.placeholder='Digite o hanzi que falta';let result=note('');field(prompt,'Hanzi que falta',inp);prompt.append(result);p.append(prompt);studyActions([studyBtn('Mostrar resposta',()=>{result.textContent=t[2]+' · '+t[3].join(' ')}),studyBtn('Conferir',()=>{result.textContent=inp.value.trim()===t[2]?'Correto!':'Resposta: '+t[2]+' · '+t[3].join(' ')},true)])}
/* FSRS-6 with minute learning steps, daily limits and sibling bury. */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const ankiNorm=HSKFSRS.norm;
function fsrsSchedule(c,g,now=Date.now()){return HSKFSRS.schedule(c,g,now,prefs.retention,prefs.leechLimit)}
const ankiSchedule=fsrsSchedule;
function studyConfig(){
 prefs.dailyNew=clamp(Number(prefs.dailyNew??20)||0,0,200);
 prefs.retention=clamp(Number(prefs.retention)||.9,.8,.97);
 prefs.leechLimit=clamp(Number(prefs.leechLimit)||8,2,30);
 prefs.dailyGoal=[5,10,20,30,45,60].includes(+prefs.dailyGoal)?+prefs.dailyGoal:10;
 prefs.reviewDirection=['recognition','hanzi','pinyin','mixed'].includes(prefs.reviewDirection)?prefs.reviewDirection:'mixed';
 prefs.burySiblings=prefs.burySiblings!==false;
 if(!prefs.studyVersion){prefs.pinyin='unknown';prefs.studyVersion=1;}
}
studyConfig();
function dueCards(){
 const now=Date.now(),today=localDate(now),rank=s=>s==='learning'||s==='relearning'?0:s==='review'?1:2;
 const available=Object.values(cards).filter(c=>c&&c.due<=now&&!c.suspended&&!(c.buriedUntil>now)).sort((a,b)=>rank(a.state)-rank(b.state)||a.due-b.due);
 let quota=Math.max(0,prefs.dailyNew-(dayStats().newStarted||0));
 return available.filter(c=>ankiNorm(c).state!=='new'||c.firstDay===today||quota-->0);
}
function siblingId(c){const x=c.context;if(!x?.bookId||!Number.isInteger(x.pi))return '';return [x.bookId,x.chapter,x.pi,x.zh].join('|')}
function tomorrow(){let t=new Date();t.setDate(t.getDate()+1);t.setHours(0,0,0,0);return +t}
function reviewOptions(){
 openPanel('review-settings','Preferências de revisão','Repetição espaçada · FSRS-6');
 const p=$('panel');
 settingChoices(p,'Direção dos cartões',[['mixed','Mista'],['recognition','Hanzi → PT'],['hanzi','PT → Hanzi'],['pinyin','PT → Pinyin']],prefs.reviewDirection,v=>{prefs.reviewDirection=v;store()});
 settingRange(p,'Novos cartões por dia',0,100,5,prefs.dailyNew,v=>v+' / dia',v=>{prefs.dailyNew=v;store()});
 settingRange(p,'Retenção desejada',80,97,1,Math.round(prefs.retention*100),v=>v+'%',v=>{prefs.retention=v/100;store()});
 settingRange(p,'Suspender após erros em cartões já aprendidos',2,20,1,prefs.leechLimit,v=>v+' lapsos',v=>{prefs.leechLimit=v;store()});
 settingChoices(p,'Adiar palavras da mesma frase',[[true,'Sim'],[false,'Não']],prefs.burySiblings,v=>{prefs.burySiblings=v;store()});
 p.append(note('A meta de retenção afeta novas avaliações. Cartões antigos conservam os vencimentos até serem revisados. A suspensão não apaga cartões.'),studyBtn('Voltar à revisão',()=>reviewPanel(true),true));
}
function directionFor(c){if(c.key.startsWith('radical:'))return 'recognition';return prefs.reviewDirection==='mixed'?['recognition','hanzi','recognition','pinyin'][(c.reps||0)%4]:prefs.reviewDirection}
function normalizeAnswer(v,py=false){let s=String(v||'').trim().toLowerCase().normalize('NFC').replace(/[\s'’·，。,.!?！？-]/g,'');return py?s.replace(/u:/g,'ü').replace(/v/g,'ü'):s}
function checkProduction(c,val,dir){
 if(dir==='hanzi')return [c.key,LEX[c.key]?.t].some(v=>v&&normalizeAnswer(v)===normalizeAnswer(val));
 let expected=(c.py||[]).join(' '),numbered=(c.py||[]).map(v=>{let n=toneNumber(v);return v.normalize('NFD').replace(/[\u0300\u0301\u0304\u030c]/g,'').normalize('NFC')+n}).join(' ');
 return [expected,numbered,numbered.replace(/5/g,'0')].some(v=>normalizeAnswer(v,true)===normalizeAnswer(val,true));
}
function fmtInterval(ms){
  let m=Math.max(1,Math.round(ms/60000));
  if(m<60)return m+' min';
  if(m<1440)return Math.round(m/60)+' h';
  let d=Math.round(m/1440);
  if(d<30)return d+' d';
  if(d<365)return (d/30).toFixed(1).replace(/\.0$/,'')+' m';
  return (d/365).toFixed(1).replace(/\.0$/,'')+' a';
}
let reviewAttempt=null,reviewRevealed=false,reviewKey='',reviewUndoStack=[],reviewSessionDone=0,reviewFilter='all';
function exportReviewAnkiCSV(){
  const esc=s=>'"'+String(s||'').replaceAll('"','""')+'"';
  const rows=['Hanzi;Pinyin;Portugues;Frase_ZH;Frase_PT;Estado;Estabilidade_FSRS;Intervalo_Dias;Obra;Dificuldade_FSRS;Suspenso'];
  for(const raw of Object.values(cards)){
    const c=ankiNorm(raw);
    rows.push([LEX[c.key]?.s||c.key,(c.py||[]).join(' '),c.meaning||'',c.context?.zh||'',c.context?.pt||'',c.state,c.s,c.ivl,c.context?.book||'',c.d,c.suspended?'sim':'não'].map(esc).join(';'));
  }
  const blob=new Blob(['\ufeff'+rows.join('\n')],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='HSK_Books_Anki.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  showToast('Baralho exportado para Anki (.csv)');
}
function seedFromCurrentChapter(limit=8,selectedKeys=null){
  let added=0;
  const ch=CH[chapter];
  if(!ch)return 0;
  for(let pi=0;pi<ch.paras.length&&added<limit;pi++){
    const pair=ch.paras[pi],toks=ch.tokens[pi]||[];
    for(const tk of toks){
      if(added>=limit)break;
      const k=tk[2],e=contextLevel(k,LEX[k]||ensureCatalogEntry(k),tk[3]);
      if(!e||cards[k]||stage(k)===4||(!e.l2&&!e.l3)||selectedKeys&&!selectedKeys.has(k))continue;
      if(seedLevel!=='all'&&!matchesLevel(e,seedLevel.split(':')[0],seedLevel.split(':')[1]))continue;
      const w={key:k,py:tk[3],entry:e,trad:e.t||e.trad||k};
      const context=wordContext({...w,a:tk[0],b:tk[1]},pair,pi);
      cards[k]={key:k,py:tk[3],meaning:wordSenses(w)[0]||'',context,due:Date.now(),ease:2.5,ivl:0,step:0,s:0,d:0,last:0,reps:0,lapses:0,state:'new'};
      added++;
    }
  }
  if(added){store();showToast('+'+added+' palavras da seção adicionadas ao baralho Anki')}
  else showToast('Nenhuma palavra HSK nova nesta seção');
  return added;
}
function rateCurrentCard(c,grade){
  if(!reviewRevealed)return; const stats=dayStats(),previousStats=JSON.parse(JSON.stringify(stats)),siblings=[];
  reviewUndoStack.push({key:c.key,prev:{...c},prevStage:stage(c.key),prevReviews:stats.reviews||0,prevMastered:stats.mastered||0,previousStats,siblings});
  if(reviewUndoStack.length>30)reviewUndoStack.shift();
  const next=fsrsSchedule(c,grade);
  if(c.state==='new'&&!c.firstDay){next.firstDay=localDate();stats.newStarted=(stats.newStarted||0)+1}
  if(c.state==='review'){const band=c.ivl>=21?'mature':'young';stats.retention??={};stats.retention[band]??={correct:0,total:0};stats.retention[band].total++;if(grade>1)stats.retention[band].correct++}
  stats.directions??={};const dir=directionFor(c);stats.directions[dir]=(stats.directions[dir]||0)+1;
  const id=siblingId(c);if(prefs.burySiblings&&id)for(const other of Object.values(cards)){if(other.key!==c.key&&siblingId(other)===id&&other.due<=tomorrow()&&!other.suspended){siblings.push([other.key,{...other}]);cards[other.key]={...other,buriedUntil:tomorrow()}}}
  cards[c.key]=next;
  const newlySuspended=next.suspended&&!c.suspended;
  dayStats().reviews=(dayStats().reviews||0)+1;
  reviewSessionDone++;
  const e=LEX[c.key];
  if(e&&!c.key.startsWith('radical:')){
    const w={key:c.key,py:c.py,entry:e,trad:e.t||e.trad||c.key};
    setMaster(w,grade===1?Math.min(stage(c.key),1):grade===4?Math.max(stage(c.key),4):grade===3?Math.max(stage(c.key),3):Math.max(stage(c.key),2));
  }
  const saved=store();
  reviewPanel(true);if(saved&&newlySuspended)showToast('Cartão difícil suspenso; reative no baralho.');
}
function undoLastReview(){
  const last=reviewUndoStack.pop();
  if(!last){showToast('Nada para desfazer');return}
  cards[last.key]=last.prev;
  if(!last.buried){
    if(last.prevStage!==stage(last.key)&&LEX[last.key])setMaster({key:last.key,entry:LEX[last.key],py:last.prev.py||[]},last.prevStage);
    if(last.previousStats)activity[localDate()]=last.previousStats;else{dayStats().reviews=last.prevReviews;dayStats().mastered=last.prevMastered;}for(const [key,val] of last.siblings||[])cards[key]=val;
    reviewSessionDone=Math.max(0,reviewSessionDone-1)
  }
  store();
  reviewKey=last.key;reviewRevealed=false;reviewAttempt=null;
  showToast('Última avaliação desfeita');
  reviewPanel(false);
}
function buryCard(c){
  reviewUndoStack.push({buried:true,key:c.key,prev:{...c},prevStage:stage(c.key),prevReviews:dayStats().reviews||0,prevMastered:dayStats().mastered||0});
  const tmr=new Date();tmr.setDate(tmr.getDate()+1);tmr.setHours(4,0,0,0);
  cards[c.key]={...ankiNorm(c),buriedUntil:tomorrow()};
  store();showToast('Cartão adiado para amanhã');reviewPanel(true);
}
let seedLevel='all';
function chooseWords(){
  openPanel('choose','Palavras da seção',BOOK.title);
  const panel=$('panel'),list=document.createElement('div'),levels=document.createElement('select');
  levels.className='apex-input';levels.setAttribute('aria-label','Nível HSK para estudar');
  levels.add(new Option('Todos os níveis HSK','all'));
  for(const v of [2,3])for(let i=1;i<=(v===2?6:7);i++)levels.add(new Option('HSK '+v+'.0 · '+hskLevel(i),'l'+v+':'+i));
  levels.value=seedLevel;
  let picked=new Set();const add=studyBtn('Adicionar',()=>{if(seedFromCurrentChapter(picked.size,picked))reviewPanel(true)},true);
  function draw(){
    seedLevel=levels.value;list.replaceChildren();
    const [field,level]=seedLevel.split(':');
    const seen=new Map();
    for(const t of CH[chapter].tokens.flat()){
      const k=t[2],e=contextLevel(k,LEX[k]||ensureCatalogEntry(k),t[3]);
      if(e&&!cards[k]&&stage(k)!==4&&(seedLevel==='all'?e.l2||e.l3:matchesLevel(e,field,level))&&!seen.has(k))seen.set(k,t);
    }
    const keys=[...seen.keys()];
    picked=new Set(keys.slice(0,8));const update=()=>{add.disabled=!picked.size;add.textContent='Adicionar '+picked.size};update();
    list.append(note(keys.length?'Próximas palavras da seção':'Nenhuma palavra nova neste nível e seção.'));
    for(const k of keys.slice(0,8)){
      const row=document.createElement('div');row.className='word-preview';
      row.innerHTML='<strong lang="zh">'+safe(prefs.script==='traditional'?LEX[k].t||k:k)+'</strong> '+pyHTML(seen.get(k)[3]||[])+'<small>'+safe(wordSenses({key:k,entry:LEX[k],py:seen.get(k)[3]})[0]||'')+'</small>';
      const check=document.createElement('input');check.type='checkbox';check.checked=true;check.setAttribute('aria-label','Selecionar '+k);check.onchange=()=>{if(check.checked)picked.add(k);else picked.delete(k);update()};row.prepend(check);list.append(row)
    }
  }
  levels.onchange=draw;panel.append(levels,list);draw();studyActions([studyBtn('Voltar',()=>reviewPanel(false)),add]);
}
let queueOpen=false,nextReviewTimer,levelFilter='all',queuePage=0;
function reviewPanel(reset=true){
  clearTimeout(nextReviewTimer);
  if(reset){queueOpen=false;reviewRevealed=false;reviewAttempt=null;reviewKey=''}
  openPanel('review','Revisão','');
  $('overlay').classList.add('review-glass-mode');
  const p=$('panel'),now=Date.now(),due=dueCards(),all=Object.values(cards).map(ankiNorm);
  const cntNew=due.filter(c=>(c.state||'new')==='new').length;
  const cntLearn=due.filter(c=>c.state==='learning'||c.state==='relearning').length;
  const cntRev=due.filter(c=>c.state==='review').length;
  const cur=due.length?(due.find(x=>x.key===reviewKey)||due[0]):null;
  const curNorm=cur?ankiNorm(cur):null;
  if(curNorm&&reviewKey!==curNorm.key){reviewKey=curNorm.key;reviewAttempt=null;reviewRevealed=false;}

  const wrap=document.createElement('div');wrap.className='lg-wrap';

  /* 1. Liquid Glass Anki HUD */
  const hud=document.createElement('div');hud.className='lg-hud';
  const curState=curNorm?curNorm.state:'';
  const hudRow=document.createElement('div');hudRow.className='lg-hud-row';
  hudRow.innerHTML='<div class="lg-counts">'
    +'<span class="lg-pill is-new'+(curState==='new'?' is-active':'')+'" title="Cartões novos"><i></i>'+cntNew+(cntNew===1?' novo':' novos')+'</span>'
    +'<span class="lg-pill is-learn'+(curState==='learning'||curState==='relearning'?' is-active':'')+'" title="Em aprendizagem"><i></i>'+cntLearn+' aprendendo</span>'
    +'<span class="lg-pill is-rev'+(curState==='review'?' is-active':'')+'" title="Revisões programadas"><i></i>'+cntRev+' revisar</span>'
    +'</div>';
  const hudTools=document.createElement('div');hudTools.className='lg-hud-tools';
  const vocabBtn=document.createElement('button');vocabBtn.className='lg-chip-btn';vocabBtn.textContent='Vocabulário';vocabBtn.onclick=()=>masteryPanel();
  hudTools.append(vocabBtn,studyBtn('Ajustes de revisão',reviewOptions));
  hudRow.append(hudTools);
  const totalSess=Math.max(1,reviewSessionDone+due.length);
  const pctDone=Math.min(100,Math.round(reviewSessionDone/totalSess*100));
  const track=document.createElement('div');track.className='lg-progress-track';
  track.innerHTML='<div class="lg-progress-fill" style="width:'+pctDone+'%"></div>';
  hud.append(hudRow,track,note((dayStats().newStarted||0)+' / '+prefs.dailyNew+' novos iniciados hoje · meta de retenção '+Math.round(prefs.retention*100)+'%'));
  wrap.append(hud);

  /* 2. Liquid Glass Flashcard */
  if(!curNorm){
    const empty=document.createElement('div');empty.className='lg-card';
    const suspendedCount=all.filter(c=>c.suspended).length,buriedCount=all.filter(c=>c.buriedUntil>now&&!c.suspended).length,limited=all.filter(c=>!c.suspended&&c.state==='new'&&c.due<=now&&!(c.buriedUntil>now)).length;const future=all.filter(c=>!c.suspended&&Math.max(c.due,c.buriedUntil||0)>now).map(c=>Math.max(c.due,c.buriedUntil||0));const blocked=all.some(c=>!c.suspended&&c.state==='new'&&c.due<=now);const nextDue=Math.min(...future,...(blocked?[tomorrow()]:[]));const nextDate=Number.isFinite(nextDue)?nextDue:0;
    empty.innerHTML='<div class="lg-badge">'+(all.length?(limited?'Limite diário atingido':suspendedCount||buriedCount?'Sem cartões disponíveis agora':'✓ Baralho em dia'):'Baralho vazio')+'</div>'
      +'<div class="lg-meaning">'+(all.length?'Nenhum cartão disponível agora':'Escolha suas primeiras palavras')+'</div>'
      +'<div class="lg-alt-senses">'+(all.length?(nextDate?'Próxima revisão: '+safe(new Date(nextDate).toLocaleString('pt-BR')):'Limite diário atingido ou cartões suspensos.')+' · '+suspendedCount+' suspensos · '+buriedCount+' adiados · '+limited+' novos aguardando quota · '+reviewSessionDone+' revisões nesta sessão':'Toque em uma palavra durante a leitura ou escolha até oito palavras da seção por nível HSK.')+'</div>';
    wrap.append(empty);
    const ctaRow=document.createElement('div');ctaRow.className='lg-toolbar';
    const seedBtn=document.createElement('button');seedBtn.className='lg-reveal-btn';seedBtn.textContent='Escolher palavras por HSK';seedBtn.onclick=chooseWords;
    const backBtn=document.createElement('button');backBtn.className='lg-chip-btn';backBtn.textContent='Voltar à leitura';backBtn.onclick=()=>selectBook(bookId);
    ctaRow.append(seedBtn,backBtn);
    if(all.length){const expBtn=document.createElement('button');expBtn.className='lg-chip-btn';expBtn.textContent='Exportar CSV para Anki';expBtn.onclick=exportReviewAnkiCSV;ctaRow.append(expBtn)}
    if(reviewUndoStack.length)ctaRow.prepend(studyBtn('Desfazer',undoLastReview));
    if(nextDate>now)nextReviewTimer=setTimeout(()=>{if(dialogType==='review')reviewPanel(true)},Math.min(2147483647,nextDate-now+100));
    wrap.append(ctaRow);
  }else{
    const entry=LEX[curNorm.key],dir=directionFor(curNorm),production=dir!=='recognition',example=rotatingContext(curNorm);
    const stateLabel=curNorm.state==='new'?'Novo':curNorm.state==='relearning'?'Reaprendendo':curNorm.state==='learning'?'Aprendendo':'Revisão';
    const stateColor=curNorm.state==='new'?'var(--anki-new)':curNorm.state==='review'?'var(--anki-rev)':'var(--anki-learn)';
    const hskTag=entry?.radical?'Componente':hskText(entry);
    const card=document.createElement('div');card.className='lg-card';

    const meta=document.createElement('div');meta.className='lg-card-meta';
    meta.innerHTML='<span class="lg-badge" style="color:'+stateColor+'">'+stateLabel+'</span>'
      +'<span>'+safe(curNorm.context?.book||BOOK.title)+'</span>'
      +'<span class="lg-badge">'+safe(hskTag)+'</span>';
    card.append(meta);

    const hz=document.createElement('div');hz.className='lg-hanzi';hz.lang=prefs.script==='traditional'?'zh-Hant':'zh-Hans';hz.textContent=production&&!reviewRevealed?(curNorm.meaning||entry?.pt?.[0]||'Recupere a palavra'):prefs.script==='traditional'?entry?.t||entry?.s||curNorm.key:entry?.s||curNorm.key; if(production&&!reviewRevealed)hz.classList.add('production-prompt');
    card.append(hz);
    if(!reviewRevealed){card.append(note(production?(dir==='hanzi'?'Produção · digite o hanzi':'Produção · digite o pinyin com tons ou números'):'Reconhecimento · lembre o significado e a pronúncia antes de revelar'));
      if(production){const response=input(dir==='hanzi'?'Digite em chinês':'Ex.: ni3 hao3');response.setAttribute('aria-label','Sua resposta');response.autocomplete='off';response.value=reviewAttempt?.value||'';response.oninput=()=>reviewAttempt={value:response.value};response.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();reviewAttempt={value:response.value};reviewRevealed=true;reviewPanel(false)}};card.append(response)}
    }else if(production){const result=note(reviewAttempt?.value?(checkProduction(curNorm,reviewAttempt.value,dir)?'✓ Resposta correta: ':'Compare sua resposta: ')+reviewAttempt.value:'Você optou por revelar sem digitar.');result.className='production-result';card.append(result)}


    const audioRow=document.createElement('div');audioRow.className='lg-audio-row';
    const hearWord=document.createElement('button');hearWord.className='lg-chip-btn';hearWord.textContent='Ouvir palavra';hearWord.onclick=()=>speak(entry?.s||curNorm.key);
    audioRow.append(hearWord);
    if(reviewRevealed&&example?.zh){
      const hearSent=document.createElement('button');hearSent.className='lg-chip-btn';hearSent.textContent='Ouvir frase';hearSent.onclick=()=>speak(example.zh);
      audioRow.append(hearSent);
    }
    if(reviewRevealed)card.append(audioRow);else audioRow.hidden=true;

    if(reviewRevealed&&example?.zh){
      const ctx=document.createElement('div');ctx.className='lg-context-box';
      const displayKey=entry?.radical?entry.s:hz.textContent;const escKey=displayKey.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      const zhHtml=safe(prefs.script==='traditional'?example.trad||example.zh:example.zh).replace(new RegExp(escKey,'g'),'<mark>'+safe(displayKey)+'</mark>');
      ctx.innerHTML='<div class="lg-context-zh" lang="zh-Hans">'+zhHtml+'</div>'
        +(example?.pt?'<div class="lg-context-pt">'+safe(example.pt)+'</div>':'');
      card.append(ctx);
    }

    if(reviewRevealed){
      const div=document.createElement('div');div.className='lg-divider';card.append(div);
      const back=document.createElement('div');back.className='lg-back';
      const senses=entry?wordSenses({key:curNorm.key,entry,py:curNorm.py}):[];
      const mainMeaning=curNorm.meaning||senses[0]||'Sem tradução disponível';
      const extraSenses=senses.filter(s=>s!==mainMeaning).slice(0,3);
      back.innerHTML='<div class="lg-pinyin">'+pyHTML(curNorm.py||entry?.py||[])+'</div>'
        +'<div class="lg-meaning">'+safe(mainMeaning)+'</div>'
        +(extraSenses.length?'<div class="lg-alt-senses">'+safe(extraSenses.join(' · '))+'</div>':'')
        +'<details class="study-disclosure"><summary>Detalhes do agendamento FSRS</summary><div class="lg-anki-stats"><span>Estabilidade '+(curNorm.s||0).toFixed(1)+' d · Dificuldade '+(curNorm.d||0).toFixed(1)+'/10</span><span>·</span><span>'+curNorm.reps+' revisões</span><span>·</span><span>'+curNorm.lapses+' lapsos</span></div></details>';
      card.insertBefore(back,audioRow);card.insertBefore(div,back);const coll=collocationSection(curNorm.key,curNorm.py);if(coll)card.append(coll);card.append(note('De novo = não lembrou; Difícil = lembrou com esforço; Bom = correto; Fácil = imediato.'))
      wrap.append(card);

      const ratings=document.createElement('div');ratings.className='lg-ratings';
      const defs=[
        [1,'De novo','r-again','1'],
        [2,'Difícil','r-hard','2'],
        [3,'Bom','r-good','3'],
        [4,'Fácil','r-easy','4'],
      ];
      for(const [g,label,cls,kbd] of defs){
        const preview=ankiSchedule(curNorm,g,now);
        const btn=document.createElement('button');
        btn.className='lg-rate '+cls;
        btn.innerHTML='<span class="kbd">'+kbd+'</span><strong>'+label+'</strong><small>'+fmtInterval(preview.due-now)+'</small>';
        btn.onclick=()=>rateCurrentCard(curNorm,g);
        ratings.append(btn);
      }
      wrap.append(ratings);
    }else{
      wrap.append(card);
      const revBtn=document.createElement('button');revBtn.className='lg-reveal-btn';revBtn.textContent='Mostrar resposta';
      revBtn.onclick=()=>{reviewRevealed=true;reviewPanel(false)};
      wrap.append(revBtn);
    }

    /* 3. Anki Utility Bar */
    const bar=document.createElement('div');bar.className='lg-toolbar';
    const undoBtn=document.createElement('button');undoBtn.className='lg-chip-btn';undoBtn.textContent='↶ Desfazer';undoBtn.disabled=!reviewUndoStack.length;undoBtn.onclick=undoLastReview;
    const buryBtn=document.createElement('button');buryBtn.className='lg-chip-btn';buryBtn.textContent='Adiar até amanhã';buryBtn.onclick=()=>buryCard(curNorm);
    const seedBtn=document.createElement('button');seedBtn.className='lg-chip-btn';seedBtn.textContent='Estudar por HSK';seedBtn.onclick=chooseWords;
    const expBtn=document.createElement('button');expBtn.className='lg-chip-btn';expBtn.textContent='Exportar CSV para Anki';expBtn.onclick=exportReviewAnkiCSV;
    bar.append(undoBtn,buryBtn,seedBtn,expBtn);
    wrap.append(bar);
  }

  /* 4. Liquid Glass Queue Browser */
  const qPanel=document.createElement('details');qPanel.open=queueOpen;qPanel.ontoggle=()=>{if(qPanel.isConnected)queueOpen=qPanel.open};qPanel.className='lg-queue-panel';
  const qHead=document.createElement('summary');qHead.className='lg-queue-head';
  qHead.innerHTML='<h3>Baralho · '+all.length+(all.length===1?' cartão':' cartões')+'</h3>';
  qPanel.append(qHead);

  const qFilters=document.createElement('div');qFilters.className='lg-queue-filters';
  for(const [fk,fl] of [['all','Todos'],['due','Pendentes'],['new','Novos'],['learning','Aprendendo'],['review','Revisão'],['suspended','Suspensos']]){
    const fb=document.createElement('button');fb.textContent=fl;fb.setAttribute('aria-pressed',String(reviewFilter===fk));
    fb.onclick=()=>{reviewFilter=fk;queuePage=0;reviewPanel(false)};
    qFilters.append(fb);
  }
  qPanel.append(qFilters);
  const levels=document.createElement('select');levels.className='apex-input';levels.setAttribute('aria-label','Filtrar baralho por HSK');
  levels.add(new Option('Todos os níveis','all'));
  for(const v of [2,3])for(let n=1;n<=(v===2?6:7);n++)levels.add(new Option('HSK '+v+'.0 · '+hskLevel(n),'l'+v+':'+n));
  levels.add(new Option('Sem nível de palavra','none'));levels.value=levelFilter;
  levels.onchange=()=>{levelFilter=levels.value;queuePage=0;queueOpen=true;reviewPanel(false)};
  qPanel.append(levels);

  const filtered=all.filter(c=>{
    const e=contextLevel(c.key,LEX[c.key]||ensureCatalogEntry(c.key),c.py), [field,level]=levelFilter.split(':');
    if(levelFilter==='none'?(e?.l2||e?.l3):levelFilter!=='all'&&!matchesLevel(e,field,level))return false;
    if(reviewFilter==='suspended')return !!c.suspended;
    if(reviewFilter==='due')return due.some(x=>x.key===c.key);
    if(reviewFilter==='new')return c.state==='new';
    if(reviewFilter==='learning')return c.state==='learning'||c.state==='relearning';
    if(reviewFilter==='review')return c.state==='review';
    return true;
  }).sort((a,b)=>a.due-b.due);const pageCount=Math.max(1,Math.ceil(filtered.length/50));queuePage=Math.min(queuePage,pageCount-1);qPanel.append(note(filtered.length+' cartões · página '+(queuePage+1)+' de '+pageCount));

  if(!filtered.length){
    const eMsg=document.createElement('div');eMsg.className='apex-muted';eMsg.style.padding='10px 0';
    eMsg.textContent='Nenhum cartão neste filtro.';qPanel.append(eMsg);
  }else{
    for(const c of filtered.slice(queuePage*50,(queuePage+1)*50)){
      const item=document.createElement('div');item.className='lg-q-item';
      const stTxt=c.suspended?'Suspenso':c.buriedUntil>now?'Adiado':c.state==='new'?'Novo':c.state==='review'?'Revisão':'Aprendendo';
      const dueTxt=c.suspended?'Não agendado enquanto suspenso':c.buriedUntil>now?'Retorna amanhã':c.due<=now?(due.some(x=>x.key===c.key)?'Disponível agora':'Aguardando limite diário'):new Date(c.due).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
      item.innerHTML='<span class="lg-q-hanzi" lang="zh-Hans">'+safe(LEX[c.key]?.s||c.key)+'</span>'
        +'<div class="lg-q-info"><small><strong>'+safe(c.meaning||'')+'</strong></small><small>'+stTxt+' · Estabilidade '+(c.s||0).toFixed(1)+' d · '+safe(dueTxt)+'</small></div>';
      const rm=document.createElement('button');rm.className='lg-chip-btn';rm.textContent='Remover';
      rm.onclick=()=>{if(confirm('Remover "'+c.key+'" do baralho Anki?')){delete cards[c.key];store();reviewPanel(false)}};
      const suspend=studyBtn(c.suspended?'Reativar':'Suspender',()=>{cards[c.key]={...c,suspended:!c.suspended};store();reviewPanel(true)});item.append(suspend,rm);
      qPanel.append(item);
    }
  }
  const qp=document.createElement('div');qp.className='apex-actions';const qprev=studyBtn('‹ Anterior',()=>{queuePage--;queueOpen=true;reviewPanel(false)}),qnext=studyBtn('Próxima ›',()=>{queuePage++;queueOpen=true;reviewPanel(false)});qprev.disabled=queuePage===0;qnext.disabled=queuePage>=pageCount-1;qp.append(qprev,qnext);qPanel.append(qp);wrap.append(qPanel);
  p.append(wrap);
}
document.addEventListener('keydown',e=>{
  if(dialogType!=='review'||$('overlay').hidden||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;
  const due=dueCards();if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undoLastReview();return}if(!due.length)return;
  const cur=due.find(x=>x.key===reviewKey)||due[0];if(e.repeat||e.target.closest('button')&&['Enter',' '].includes(e.key))return;
  if((e.key===' '||e.key==='Enter')&&!reviewRevealed){e.preventDefault();reviewRevealed=true;reviewPanel(false)}
  else if(reviewRevealed&&['1','2','3','4'].includes(e.key)){e.preventDefault();rateCurrentCard(ankiNorm(cur),Number(e.key))}
  else if((e.key==='z'||e.key==='Z')&&(e.ctrlKey||e.metaKey||!e.shiftKey)){e.preventDefault();undoLastReview()}
});

function dashboard(){openPanel('dashboard','Progresso','Dados registrados neste dispositivo');let p=$('panel'),dates=Object.keys(activity),total=dates.reduce((a,k)=>a+(activity[k].seconds||0),0),lookups=dates.reduce((a,k)=>a+(activity[k].lookups||0),0),reviews=dates.reduce((a,k)=>a+(activity[k].reviews||0),0);
 let mastered=Object.keys(known).filter(k=>stage(k)===4),chars=new Set(mastered.flatMap(k=>Array.from(k).filter(c=>han.test(c)))),stat=document.createElement('div');stat.className='apex-stats';
 for(const [label,value,sub] of [['Dominadas',mastered.length,'Palavras únicas'],['Hanzi em palavras dominadas',chars.size,'Não é teste isolado'],['Tempo ativo',Math.floor(total/60)+' min','Nesta versão'],['Consultas / revisões',lookups+' / '+reviews,'Nesta versão']])stat.innerHTML+='<div class="apex-stat"><span class="apex-muted">'+safe(label)+'</span><strong>'+safe(value)+'</strong><span class="apex-muted">'+safe(sub)+'</span></div>';if(!total&&!reviews)p.append(studyBtn('Começar leitura de hoje',()=>selectBook(bookId),true));p.append(habitPanel());p.append(stat);
 let h=document.createElement('h3');h.className='apex-section';h.textContent='Últimos 7 dias';p.append(h);
 let days=Array.from({length:7},(_,i)=>{let d=new Date();d.setDate(d.getDate()-6+i);return [localDate(+d),d]});let max=Math.max(1,...days.map(([k])=>activity[k]?.seconds||0)),chart=document.createElement('div');chart.className='apex-chart';for(let [key,date] of days){let v=activity[key]?.seconds||0,el=document.createElement('div');el.innerHTML='<span>'+Math.floor(v/60)+'m</span><i style="height:'+Math.max(2,v/max*75)+'px"></i><span>'+date.toLocaleDateString('pt-BR',{weekday:'short'}).replace('.','')+'</span>';chart.append(el)}p.append(chart,note('Tempo ativo em leitura ou revisão; desconta períodos prolongados de inatividade.'));
 let h2=document.createElement('h3');h2.className='apex-section';h2.textContent='Cobertura HSK por grafia';p.append(h2);
 const ctl=document.createElement('div');ctl.className='apex-filter';const barsPanel=document.createElement('div');p.append(ctl,barsPanel);
 function drawHSK(v){ctl.replaceChildren();for(const ver of [2,3]){const btn=studyBtn('HSK '+ver+'.0',()=>drawHSK(ver));btn.setAttribute('aria-pressed',String(v===ver));ctl.append(btn)}
  barsPanel.replaceChildren();const totals=Array(8).fill(0),done=totals.slice();for(const [k,r] of HSK.words){const n=r[v+1];if(n){totals[n]++;if(stage(k)===4)done[n]++}}
  for(let i=1;i<=(v===2?6:7);i++){let e=document.createElement('div');e.className='apex-bar';let n=totals[i]?100*done[i]/totals[i]:0;e.innerHTML='<span>HSK '+hskLevel(i)+'</span><div class="library-track"><span style="width:'+n+'%"></span></div><span>'+done[i]+' / '+totals[i]+'</span>';barsPanel.append(e)}
  barsPanel.append(note('Cada grafia conta uma única vez no seu primeiro nível; consulte outras acepções no catálogo.'));
 }
 drawHSK(3);p.append(studyBtn('Abrir catálogo HSK',catalogPanel,true));
 let h3=document.createElement('h3');h3.className='apex-section';h3.style.marginTop='24px';h3.textContent='Por obra';p.append(h3);for(const b of BOOKS){let el=document.createElement('div');el.className='apex-list-item';el.innerHTML='<div>'+safe(b.title)+'<small>'+progressOf(b)+'% lido · '+coverage(b)+'% ocorrências dominadas</small><div class="library-track"><span style="width:'+progressOf(b)+'%"></span></div></div>';p.append(el)}
 p.append(note('As estatísticas históricas anteriores a esta versão não foram estimadas. Os estados conhecidos existentes foram preservados.'),studyBtn('Backup e restauração',backupPanel));
}

let catalogVersion=3,catalogKind='word',catalogLevel='all',catalogStatus='all',catalogQuery='',catalogPage=0;
function catalogPanel(){
 openPanel('catalog','Catálogo HSK','Vocabulário e hanzi · HSK 2.0 e 3.0');
 const p=$('panel'),controls=document.createElement('div');controls.className='catalog-controls';
 const search=input('Buscar hanzi, pinyin ou português');search.type='search';search.setAttribute('aria-label','Buscar no catálogo HSK');search.value=catalogQuery;
 const versions=document.createElement('div');versions.className='choices';
 const kinds=document.createElement('div');kinds.className='choices';
 const level=document.createElement('select');level.className='apex-input';level.setAttribute('aria-label','Nível do catálogo HSK');
 const state=document.createElement('select');state.className='apex-input';state.setAttribute('aria-label','Estado de domínio');for(const [v,label] of [['all','Todas as palavras'],['new','A estudar'],['known','Dominadas'],['review','No baralho']])state.add(new Option(label,v));state.value=catalogStatus;
 const filterRow=document.createElement('div');filterRow.className='catalog-filter-row';filterRow.append(level,state);
 const result=note('');result.setAttribute('role','status');const list=document.createElement('div');list.className='catalog-list';const pager=document.createElement('div');pager.className='apex-actions catalog-pagination';const topPager=document.createElement('div');topPager.className='apex-actions catalog-pagination';
 controls.append(versions,kinds,filterRow,search);p.append(controls,result,topPager,list,pager);
 const norm=v=>String(v||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 function toggleRows(){
  versions.replaceChildren();kinds.replaceChildren();
  for(const v of [2,3]){const btn=studyBtn('HSK '+v+'.0',()=>{catalogVersion=v;catalogLevel='all';catalogPage=0;toggleRows();draw()});btn.setAttribute('aria-pressed',String(v===catalogVersion));versions.append(btn)}
  for(const [k,label] of [['word','Palavras'],['char','Hanzi']]){const btn=studyBtn(label,()=>{catalogKind=k;catalogPage=0;catalogLevel='all';toggleRows();draw()});btn.setAttribute('aria-pressed',String(k===catalogKind));kinds.append(btn)}
  level.replaceChildren(new Option('Todos os níveis','all'));for(let n=1;n<=(catalogVersion===2?6:7);n++)level.add(new Option('Nível '+hskLevel(n),String(n)));level.value=catalogLevel;
  state.hidden=catalogKind==='char';state.value=catalogStatus;
 }
 function draw(){
  list.replaceChildren();pager.replaceChildren();topPager.replaceChildren();
  const vi=catalogVersion-2,q=norm(catalogQuery.trim()),table=catalogKind==='char'?HSK.chars:HSK.words;
  const matches=[];
  for(const [k,r] of table){const ls=catalogKind==='char'?[r[catalogVersion+1]].filter(Boolean):hskMeta.multi[k]?.levels[vi]||[r[catalogVersion+1]].filter(Boolean);
    if(!ls.length||catalogLevel!=='all'&&!ls.includes(+catalogLevel))continue;
    if(catalogKind==='word'&&(catalogStatus==='known'&&stage(k)!==4||catalogStatus==='new'&&stage(k)===4||catalogStatus==='review'&&!cards[k]))continue;
    const alt=hskMeta.multi[k]?.readings.map(a=>a[2]).join(' ')||'';
    if(q&&!norm([k,r[1],r[2].join(''),r[2].join(' '),alt,...r[6]].join(' ')).includes(q))continue;
    matches.push([k,r,ls]);
  }
  matches.sort((a,b)=>a[2][0]-b[2][0]||a[0].localeCompare(b[0],'zh'));
  const pageSize=50,total=Math.max(1,Math.ceil(matches.length/pageSize));catalogPage=Math.min(total-1,catalogPage);
  result.textContent=matches.length.toLocaleString('pt-BR')+' '+(catalogKind==='char'?'hanzi':'grafias')+' · página '+(catalogPage+1)+' de '+total;
  if(!matches.length)list.append(note('Nenhum resultado para esses filtros.'),studyBtn('Limpar busca e filtros',()=>{catalogQuery='';catalogLevel='all';catalogStatus='all';catalogPage=0;search.value='';toggleRows();draw()}));
  for(const [k,r,ls] of matches.slice(catalogPage*pageSize,(catalogPage+1)*pageSize)){
    const row=document.createElement('article');row.className='catalog-row';const head=document.createElement('div');head.className='catalog-row-head';
    const glyph=document.createElement('div');glyph.className='catalog-glyph';glyph.lang='zh';glyph.textContent=prefs.script==='traditional'?r[1]:k;
    const info=document.createElement('div');info.className='catalog-info';
    const py=document.createElement('div');py.className='catalog-pinyin';py.innerHTML=pyHTML(r[2]);const desc=document.createElement('div');desc.className='catalog-meaning';desc.textContent=r[6].join(' · ');
    const e=catalogKind==='word'?ensureCatalogEntry(k):{char:[r[3],r[4]]};
    const levels=document.createElement('div');levels.innerHTML=levelHTML(e,catalogKind==='char'?'char':'word');info.append(py,desc,levels);head.append(glyph,info);row.append(head);
    if(catalogKind==='word'){
      const meta=hskMeta.multi[k];if(meta&&meta.readings.length){const details=studyDisclosure('Leituras e níveis do programa',false);const unique=new Map();for(const a of meta.readings.filter(a=>a[0]===catalogVersion)){let id=a[2]+'|'+a[1],ps=unique.get(id)||[a[2],a[1],[]];if(a[3]&&!ps[2].includes(a[3]))ps[2].push(a[3]);unique.set(id,ps)}
       for(const [pron,l,poses] of unique.values()){const t=document.createElement('div');t.textContent=pron+' · HSK '+hskLevel(l)+(poses.length?' · '+poses.map(pos=>({noun:'substantivo',verb:'verbo',adverb:'advérbio',adjective:'adjetivo',measure:'classificador',numeral:'numeral',pronoun:'pronome',preposition:'preposição',conjunction:'conjunção',particle:'partícula',auxiliary:'auxiliar',interjection:'interjeição',onomatopoeia:'onomatopeia',suffix:'sufixo',prefix:'prefixo',idiom:'expressão'})[pos]||pos).join(', '):'');details.content.append(t)}row.append(details.details)}
      const actions=document.createElement('div');actions.className='catalog-row-actions';const w={key:k,entry:e,trad:r[1],py:r[2]};const knownBtn=compactKnown(w);
      const add=studyBtn(cards[k]?'✓ No baralho':'+ Revisar',()=>{if(cards[k]){if(store()){add.textContent='✓ No baralho';add.disabled=true}return}cards[k]={key:k,py:r[2],meaning:wordSenses(w)[0]||r[6][0],context:{zh:k,trad:r[1],pt:r[6][0],book:'Catálogo HSK'},due:Date.now(),state:'new',s:0,d:0,last:0,reps:0,lapses:0};if(stage(k)<2)setMaster(w,2);if(!store()){add.textContent='Não salvo · exporte ou tente novamente';return}add.textContent='✓ No baralho';add.disabled=true;showToast('Adicionada à revisão')});
      add.disabled=!!cards[k];actions.append(knownBtn,add);row.append(actions)
    }
    list.append(row);
  }
  const prev=studyBtn('‹ Anterior',()=>{catalogPage--;draw();$('panel').scrollTop=0}),next=studyBtn('Próxima ›',()=>{catalogPage++;draw();$('panel').scrollTop=0});prev.disabled=catalogPage===0;next.disabled=catalogPage>=total-1;pager.append(prev,next);const tp=studyBtn('‹ Anterior',()=>prev.click()),tn=studyBtn('Próxima ›',()=>next.click());tp.disabled=prev.disabled;tn.disabled=next.disabled;topPager.append(tp,tn);
 }
 search.oninput=()=>{catalogQuery=search.value;catalogPage=0;draw()};level.onchange=()=>{catalogLevel=level.value;catalogPage=0;draw()};state.onchange=()=>{catalogStatus=state.value;catalogPage=0;draw()};
 toggleRows();draw();
 const source=note('Palavras: nível conforme o programa; acepções com grafia igual são agrupadas. Hanzi: primeiro nível em que aparecem no vocabulário, não uma classificação de palavra. Fonte: Marpalo / chinese-typing-practice.com/data (CC BY 4.0).');p.append(source,studyBtn('Voltar à biblioteca',libraryPage));
}
function masteryPanel(){openPanel('vocab','Vocabulário','Domínio compartilhado entre todas as obras');let p=$('panel'),top=document.createElement('div');top.className='apex-actions';top.append(studyBtn('Catálogo HSK',catalogPanel,true),studyBtn('Hanzi salvos',()=>vocabPanel('saved')),studyBtn('Palavras conhecidas',()=>vocabPanel('known')),studyBtn('Revisão',reviewPanel));p.append(top);
 let search=input('Buscar palavra ou pinyin');field(p,'Buscar no vocabulário',search);let filters=document.createElement('div');filters.className='apex-filter';p.append(filters);let list=document.createElement('div');list.className='apex-list';p.append(list);let filter=-1;
 let keys=[...new Set([...Object.keys(mastery),...Object.keys(known),...Object.keys(cards)])].filter(k=>LEX[k]);
 function draw(){filters.replaceChildren();for(let n=-1;n<5;n++){let b=studyBtn(n<0?'Todas':MASTER[n],()=>{filter=n;draw()});b.setAttribute('aria-pressed',String(filter===n));filters.append(b)}list.replaceChildren();let q=search.value.trim().toLowerCase(),matches=keys.filter(k=>(filter<0||stage(k)===filter)&&(k+' '+(LEX[k].py||[]).join(' ')+' '+(LEX[k].pt||[]).join(' ')).toLowerCase().includes(q));if(!matches.length){list.append(note('Nenhuma palavra neste estado. Marque palavras no dicionário durante a leitura.'),studyBtn('Limpar busca e filtros',()=>{search.value='';filter=-1;draw()}));return}for(let k of matches.slice(0,250)){let e=LEX[k],item=document.createElement('div');item.className='apex-list-item';let left=document.createElement('div');left.innerHTML='<strong>'+safe(k)+'</strong> '+pyHTML(e.py||[])+'<small>'+safe(e.pt[0]||'')+' · '+safe(hskText(e))+'</small>';let sel=document.createElement('select');sel.className='apex-input';sel.style.width='115px';sel.setAttribute('aria-label','Domínio de '+k);MASTER.forEach((label,n)=>{let o=document.createElement('option');o.value=n;o.textContent=label;o.selected=stage(k)===n;sel.append(o)});sel.onchange=()=>{setMaster({key:k,py:e.py||[],entry:e,trad:e.t},Number(sel.value));draw()};item.append(left,sel);list.append(item)}if(matches.length>250)list.append(note('Mostrando 250 de '+matches.length+' palavras. Use a busca para localizar outras.'))}
 search.oninput=draw;draw()
}

/* Context variation is mined on demand to avoid bloating initial data or storage. */
const corpusCache=new Map();
function corpusExamples(key,reading){
 const id=key+'|'+pinyinKey(reading||[]);if(corpusCache.has(id))return corpusCache.get(id);
 const samples=[],pairs=new Map(),seen=new Set();
 if(key.startsWith('radical:'))return {samples,pairs:[]};
 for(const book of BOOKS.filter(b=>b.chapters))for(let ci=0;ci<book.chapters.length;ci++){
  const ch=book.chapters[ci];
  for(let pi=0;pi<ch.tokens.length;pi++){const ts=ch.tokens[pi],pair=ch.paras[pi];
   for(let i=0;i<ts.length;i++){const t=ts[i];if(t[2]!==key||reading?.length&&pinyinKey(t[3])!==pinyinKey(reading))continue;
    const seg=ch.translation?.[pi]?.find(x=>x[0]<=t[0]&&x[1]>=t[1]);
    if(!seg)continue;
    const zh=pair[1].slice(seg[0],seg[1]),trad=pair[0].slice(seg[0],seg[1]);if(!seen.has(zh)&&samples.length<12){seen.add(zh);samples.push({zh,trad,pt:seg[2],book:book.title,bookId:book.id,chapter:ci,pi,a:seg[0],b:seg[1]})}
    for(const neighbor of [ts[i-1],ts[i+1]]){if(!neighbor||neighbor[0]<seg[0]||neighbor[1]>seg[1])continue;const a=Math.min(t[0],neighbor[0]),b=Math.max(t[1],neighbor[1]);if(Math.max(t[0],neighbor[0])!==Math.min(t[1],neighbor[1]))continue;const phrase=pair[1].slice(a,b);if(phrase===key)continue;
     const x=pairs.get(phrase)||{phrase,n:0,zh,pt:seg[2]};x.n++;pairs.set(phrase,x)}
   }
  }
 }
 const result={samples,pairs:[...pairs.values()].sort((a,b)=>b.n-a.n).slice(0,2)};if(corpusCache.size>500)corpusCache.clear();corpusCache.set(id,result);return result
}
function rotatingContext(c){if(c.key.startsWith('radical:'))return c.context;const {samples}=corpusExamples(c.key,c.py);const list=[c.context,...samples].filter((x,i,a)=>x?.zh&&a.findIndex(y=>y?.zh===x.zh)===i).slice(0,3);return list.length?list[Math.floor(c.reps/2)%list.length]:c.context}
function collocationSection(k,py){const e=LEX[k]||ensureCatalogEntry(k);if(!e||Math.max(e.l2||0,e.l3||0)<3)return null;const {pairs}=corpusExamples(k,py||e.py);if(!pairs.length)return null;const d=studyDisclosure('Combinações no corpus',false);for(const x of pairs){const el=document.createElement('div');el.className='corpus-pair';el.innerHTML='<strong lang="zh">'+safe(x.phrase)+'</strong> <small>'+x.n+' ocorrência(s) adjacentes</small><div>'+safe(x.zh)+'</div><small>'+safe(x.pt||'')+'</small>';d.content.append(el)}d.content.append(note('Pares observados nas obras carregadas, não necessariamente expressões fixas.'));return d.details}
function installRadicals(){for(const x of HSKComponents.deck){const key='radical:'+x.h;LEX[key]={s:x.h,t:x.h,py:[x.py],l2:0,l3:0,pt:[x.pt],radical:true,charFallback:true}}}
function componentSection(simplified,shown){const item=HSKComponents.decomposition[shown]||(shown===simplified?HSKComponents.decomposition[simplified]:null);if(!item)return studySection('Radical e componentes visuais','<p class="apex-muted">Decomposição ainda não verificada para este caractere.</p>');const sect=studySection('Radical e componentes visuais','');const r=HSKComponents.byGlyph.get(item.rad);sect.append(note('Radical: '+item.rad+(r?' · '+r.pt:'')));const row=document.createElement('div');row.className='component-grid';for(const c of item.parts){const def=HSKComponents.byGlyph.get(c),char=HSK.chars.get(c);const el=document.createElement('div');el.className='component-tile';el.innerHTML='<strong lang="zh">'+safe(c)+'</strong><small>'+safe(def?.pt||char?.[6]?.[0]||'componente gráfico')+'</small>';row.append(el)}sect.append(row,note('Partes visuais para memorização; não constituem explicação etimológica.'));return sect}
function radicalPanel(){openPanel('radicals','Radicais e componentes','Estudo visual · baralho opcional');const p=$('panel'),search=input('Buscar radical, pinyin ou significado'),list=document.createElement('div');search.type='search';field(p,'Buscar radical, pinyin ou significado',search);p.append(note(HSKComponents.deck.length+' itens de estudo selecionados. Não são uma lista HSK oficial nem um ranking por frequência.'),list);
 function draw(){list.replaceChildren();const q=search.value.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');for(const x of HSKComponents.deck){if(q&&!([x.h,x.py,x.pt,...x.variants].join(' ').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')).includes(q))continue;const key='radical:'+x.h,row=document.createElement('div');row.className='radical-row';const left=document.createElement('div');left.innerHTML='<strong lang="zh">'+safe(x.h)+'</strong><small>'+safe(x.py)+' · '+safe(x.pt)+(x.variants.length?' · formas: '+safe(x.variants.join(' ')):'')+'</small>';const add=studyBtn(cards[key]?'✓ No baralho':'+ Revisar',()=>{if(cards[key])return;cards[key]={key,py:[x.py],meaning:x.pt,context:{book:'Radicais',zh:x.h,pt:x.pt},due:Date.now(),state:'new',s:0,d:0,reps:0,lapses:0};store();draw()});add.disabled=!!cards[key];row.append(left,add);list.append(row)}if(!list.children.length)list.append(note('Nenhum radical encontrado.'),studyBtn('Limpar busca',()=>{search.value='';draw()}))}
 search.oninput=draw;draw();studyActions([studyBtn('Biblioteca',libraryPage),studyBtn('Revisar',()=>reviewPanel(true),true)])
}
function habitPanel(){const box=studySection('Meta diária',''),stats=dayStats(),seconds=stats.seconds||0,rate=Math.min(100,100*seconds/(prefs.dailyGoal*60));
 let streak=0,day=new Date();if(seconds<prefs.dailyGoal*60)day.setDate(day.getDate()-1);while((activity[localDate(+day)]?.seconds||0)>=prefs.dailyGoal*60){streak++;day.setDate(day.getDate()-1)}
 box.innerHTML+='<div class="habit-summary"><div><strong>'+Math.floor(seconds/60)+' / '+prefs.dailyGoal+' min</strong><small>Hoje</small></div><div><strong>'+streak+' '+(streak===1?'dia':'dias')+'</strong><small>Sequência de metas</small></div></div><div class="library-track"><span style="width:'+rate+'%"></span></div>';
 const choices=document.createElement('div');choices.className='choices';for(const min of [5,10,20,30,45,60]){const btn=studyBtn(min+'m',()=>{prefs.dailyGoal=min;store();dashboard()});btn.setAttribute('aria-pressed',String(prefs.dailyGoal===min));choices.append(btn)}box.append(choices);
 const retention=studySection('Retenção observada','');for(const [key,label] of [['young','Jovens · intervalo < 21 d'],['mature','Maduros · intervalo ≥ 21 d']]){let total=0,correct=0;for(const d of Object.values(activity)){total+=d.retention?.[key]?.total||0;correct+=d.retention?.[key]?.correct||0}const el=document.createElement('div');el.className='retention-row';el.innerHTML='<span>'+safe(label)+'</span><strong>'+ (total?(100*correct/total).toFixed(1).replace('.',',')+'% · '+correct+'/'+total:'Sem avaliações')+'</strong>';retention.append(el)}retention.append(note('Acerto = Difícil, Bom ou Fácil em revisão programada. Histórico contado a partir desta atualização; meta FSRS '+Math.round(prefs.retention*100)+'%.'));box.append(retention);return box}
/* Sentence audio, browser boundaries and local, temporary shadowing. */
let readingSerial=0,readingBusy=false,readingPi=0,readingSeg=0,readingUtterance=null,shadowStream=null,shadowRecorder=null,shadowURL=null,shadowGeneration=0;
function clearAudioMarks(){for(const el of $('book').querySelectorAll('.rwl-active,.rwl-token,.rwl-sentence'))el.classList.remove('rwl-active','rwl-token','rwl-sentence')}
function stopReadingAudio(){readingSerial++;readingBusy=false;readingUtterance=null;audioStatus('');clearAudioMarks();const b=$('rwl-play');if(b)b.textContent='Ouvir sentença';try{window.speechSynthesis?.cancel()}catch{}}
function voiceForChinese(){const voices=window.speechSynthesis?.getVoices()||[];return voices.find(v=>/^zh[-_]CN/i.test(v.lang))||voices.find(v=>/^zh|cmn/i.test(v.lang))}
function sentenceList(pi){const p=CH[chapter].paras[pi];return CH[chapter].translation[pi]?.length?CH[chapter].translation[pi]:[[0,p[1].length,'']]}
function readingControls(){const w=document.createElement('div');w.className='rwl-controls';const play=studyBtn('Ouvir sentença',()=>{if(readingBusy)stopReadingAudio();else listenSentence(readingPi,readingSeg)},true);play.id='rwl-play';
 const next=studyBtn('Próxima ›',()=>{let pi=readingPi,si=readingSeg+1;if(si>=sentenceList(pi).length){pi=Math.min(CH[chapter].paras.length-1,pi+1);si=0}listenSentence(pi,si)}),rate=document.createElement('select');rate.className='apex-input';rate.setAttribute('aria-label','Velocidade de leitura');for(const n of [.6,.7,.8,.9,1,1.1,1.2])rate.add(new Option(n.toFixed(1)+'×',n));rate.value=String(prefs.readRate||.8);rate.onchange=()=>{prefs.readRate=+rate.value;store()};const auto=studyBtn(prefs.readAuto?'✓ Contínuo':'Contínuo',()=>{prefs.readAuto=!prefs.readAuto;auto.textContent=prefs.readAuto?'✓ Contínuo':'Contínuo';auto.setAttribute('aria-pressed',String(!!prefs.readAuto));store()});auto.setAttribute('aria-pressed',String(!!prefs.readAuto));w.append(play,next,rate,auto);return w}
function paragraphTools(pi){const w=document.createElement('div');w.className='paragraph-tools';const open=studyBtn('Sentenças · ouvir / traduzir',()=>sentencePanel(pi));const listen=studyBtn('▶',()=>listenSentence(pi,0));listen.setAttribute('aria-label','Ouvir primeira sentença do parágrafo '+(pi+1));w.append(listen,open);return w}
function listenSentence(pi,si,highlight=true){
 const pair=CH[chapter].paras[pi];if(!pair)return;const seg=sentenceList(pi)[si];if(!seg)return;
 if(!window.speechSynthesis||!window.SpeechSynthesisUtterance){audioStatus('Voz indisponível neste navegador. Use um navegador com síntese de voz.');return}
 const voice=voiceForChinese();if(!voice){audioStatus('Instale ou ative uma voz de mandarim nas configurações de síntese de voz do dispositivo.');return}
 stopReadingAudio();readingPi=pi;readingSeg=si;const serial=++readingSerial;const [a,b]=seg,txt=pair[1].slice(a,b);
 const u=new SpeechSynthesisUtterance(txt);readingUtterance=u;u.voice=voice;u.lang=voice.lang;u.rate=Number(prefs.readRate)||.8;readingBusy=true;audioStatus('Reproduzindo sentença…');
 const p=$('book').querySelector('p[data-para="'+pi+'"]'),spans=Array.from(p?.querySelectorAll('.han')||[]);if(highlight&&p){p.classList.add('rwl-active');for(const h of spans)if(+h.dataset.index>=a&&+h.dataset.index<b)h.classList.add('rwl-sentence');if($('overlay').hidden)p.scrollIntoView({block:'center',behavior:'smooth'})}
 const btn=$('rwl-play');if(btn)btn.textContent='Parar áudio';
 u.onboundary=e=>{if(serial!==readingSerial||!highlight||typeof e.charIndex!=='number')return;const index=a+e.charIndex,tk=CH[chapter].tokens[pi]?.find(t=>t[0]<=index&&t[1]>index);for(const h of spans)h.classList.toggle('rwl-token',!!tk&&+h.dataset.index>=tk[0]&&+h.dataset.index<tk[1])};
 const end=()=>{if(serial!==readingSerial)return;readingBusy=false;readingUtterance=null;audioStatus('');clearAudioMarks();for(const h of spans)h.classList.remove('rwl-sentence');if(btn)btn.textContent='Ouvir sentença'};u.onend=()=>{end();if(serial===readingSerial&&highlight&&prefs.readAuto&&$('overlay').hidden){let np=pi,ns=si+1;if(ns>=sentenceList(np).length){np++;ns=0}if(np<CH[chapter].paras.length)setTimeout(()=>{if(serial===readingSerial&&$('overlay').hidden)listenSentence(np,ns)},230)}};u.onerror=()=>{end();if(serial===readingSerial)audioStatus('Não foi possível ouvir a sentença. Tente novamente.')};speechSynthesis.speak(u)
}
function disposeShadow(){const prev=$('panel').querySelector('audio');if(prev){prev.pause();prev.removeAttribute('src');prev.load();prev.hidden=true}shadowGeneration++;if(shadowRecorder?.state==='recording')try{shadowRecorder.stop()}catch{}shadowStream?.getTracks().forEach(t=>t.stop());shadowStream=null;shadowRecorder=null;if(shadowURL)URL.revokeObjectURL(shadowURL);shadowURL=null}
function sentencePanel(pi){openPanel('sentences','Sentenças do parágrafo',BOOK.title);const p=$('panel'),pair=CH[chapter].paras[pi],segs=sentenceList(pi);p.append(note('Tradução disponível sob demanda. O realce de palavra depende dos eventos da voz do navegador.'));
 for(let i=0;i<segs.length;i++){const [a,b,pt]=segs[i],row=document.createElement('article');row.className='sentence-card';const zh=document.createElement('div');zh.lang='zh';zh.className='sentence-hanzi';zh.textContent=(prefs.script==='traditional'?pair[0]:pair[1]).slice(a,b);const translated=document.createElement('div');translated.className='sentence-pt';translated.hidden=true;translated.textContent=pt||'Tradução não fornecida';const actions=document.createElement('div');actions.className='apex-actions';const toggle=studyBtn('Traduzir',()=>{translated.hidden=!translated.hidden;toggle.textContent=translated.hidden?'Traduzir':'Ocultar tradução'});actions.append(studyBtn('Ouvir',()=>listenSentence(pi,i)),toggle,studyBtn('Shadowing',()=>shadowPanel(pi,i)));row.append(zh,actions,translated);p.append(row)}}
function shadowPanel(pi,si){stopReadingAudio();disposeShadow();openPanel('shadow','Ouça e repita','Shadowing · compare sua pronúncia');const p=$('panel'),[a,b]=sentenceList(pi)[si],zh=CH[chapter].paras[pi][1].slice(a,b),prompt=document.createElement('div');prompt.className='sentence-hanzi';prompt.textContent=zh;const status=note('A gravação fica apenas na memória desta tela. Não é enviada nem avaliada automaticamente.'),player=document.createElement('audio');player.controls=true;player.hidden=true;
 let chunks=[];const record=studyBtn('Gravar minha voz',async()=>{if(shadowRecorder?.state==='recording'){shadowRecorder.stop();record.textContent='Gravar novamente';return}stopReadingAudio();disposeShadow();const gen=shadowGeneration;try{if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('Microfone não disponível neste navegador.');const stream=await navigator.mediaDevices.getUserMedia({audio:true});if(gen!==shadowGeneration||dialogType!=='shadow'){stream.getTracks().forEach(t=>t.stop());return}shadowStream=stream;shadowRecorder=new MediaRecorder(stream);chunks=[];shadowRecorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};shadowRecorder.onstop=()=>{stream.getTracks().forEach(t=>t.stop());if(gen!==shadowGeneration)return;if(shadowURL)URL.revokeObjectURL(shadowURL);shadowURL=URL.createObjectURL(new Blob(chunks,{type:shadowRecorder?.mimeType||'audio/webm'}));player.src=shadowURL;player.hidden=false;status.textContent='Compare sua gravação com a voz de referência.';record.textContent='Gravar novamente'};shadowRecorder.start();record.textContent='Parar gravação';status.textContent='Gravando…';setTimeout(()=>{if(gen===shadowGeneration&&shadowRecorder?.state==='recording')shadowRecorder.stop()},60000)}catch(e){status.textContent='Não foi possível iniciar o microfone. Verifique permissões e HTTPS.';shadowStream?.getTracks().forEach(t=>t.stop())}});
 p.append(prompt,studyBtn('Ouvir referência',()=>{if(shadowRecorder?.state==='recording')return;listenSentence(pi,si,false)}),record,status,player,studyBtn('Voltar às sentenças',()=>sentencePanel(pi)))}

// Bind the unified navigation to the original reader.
for(const b of document.querySelectorAll('#apex-nav button'))b.onclick=()=>{bookSelectionSerial++;$('book-load-status').hidden=true;songStop();const v=b.dataset.page;rootNavigation=true;try{if(v==='library')libraryPage();else if(v==='reading')selectBook(bookId);else if(v==='review')reviewPanel();else dashboard()}finally{rootNavigation=false}};
$('toc').onclick=()=>{rootNavigation=true;libraryPage();rootNavigation=false};$('vocab').onclick=masteryPanel;$('chapter-toc').onclick=tableOfContents;$('reader-vocab').onclick=masteryPanel;$('reader-focus').onclick=()=>setFocus(true);const showAbout=$('about').onclick;$('reader-help').onclick=showAbout;$('about').onclick=tableOfContents;$('about').title='Sumário da obra';$('about').setAttribute('aria-label','Sumário da obra');
let lastActivity=Date.now(),lastTick=Date.now();for(const ev of ['pointerdown','scroll','keydown','touchstart'])document.addEventListener(ev,()=>lastActivity=Date.now(),{passive:true,capture:true});
setInterval(()=>{let now=Date.now(),delta=Math.min(15,Math.max(0,(now-lastTick)/1000));lastTick=now;if(!document.hidden&&($('overlay').hidden||dialogType==='review')&&now-lastActivity<90000){dayStats().seconds+=delta;store()}},10000);
document.addEventListener('visibilitychange',()=>{if(document.hidden){flushReading();if(dialogType==='shadow')disposeShadow();}lastTick=Date.now()});
navActive('reading');
if('speechSynthesis' in window)try{speechSynthesis.getVoices()}catch(e){}
$('retry-save').onclick=()=>{if(store())showToast('Dados salvos')};
$('emergency-export').onclick=()=>downloadJSON({format:'hsk-books-v3',version:3,exportedAt:new Date().toISOString(),data:stateSnapshot()},'HSK_Books_emergencia_'+localDate()+'.json');
$('dismiss-guide').onclick=()=>{adjust(()=>{prefs.readerGuideDismissed=true;$('reader-guide').hidden=true})};
$('reader-guide').hidden=!!prefs.readerGuideDismissed;
$('skip-nav').onclick=()=>{if(prefs.focus)setFocus(false);requestAnimationFrame(()=>$('apex-nav').querySelector('[aria-current=true]')?.focus())};
applyPrefs();render(reading,positions[bookId]);
if(!stored.bookId||unavailableBook)requestAnimationFrame(()=>libraryPage());
})().catch(error => {
  console.error('HSK Books: falha ao iniciar', error);
  const book=document.getElementById('book');
  book.replaceChildren();
  const message=document.createElement('p');
  message.className='reader-load-status';
  message.setAttribute('role','alert');
  message.textContent=location.protocol==='file:'
    ? 'Abra o leitor por um servidor HTTP/HTTPS para carregar os arquivos JSON.'
    : 'Não foi possível carregar os dados do leitor. Verifique a conexão e tente novamente.';
  const rollback=document.createElement('button');rollback.className='secondary';rollback.textContent='Recuperar dados anteriores à restauração';try{if(localStorage.getItem('madman-reader.pt.v1.beforeRestore')){rollback.onclick=()=>{if(confirm('Recuperar a cópia anterior?')){try{localStorage.setItem('madman-reader.pt.v1',localStorage.getItem('madman-reader.pt.v1.beforeRestore'));location.reload()}catch{message.textContent='Não foi possível recuperar os dados.'}}};book.append(rollback)}}catch{}
  const retry=document.createElement('button');
  retry.className='primary';
  retry.textContent='Tentar novamente';
  retry.onclick=()=>location.reload();
  book.append(message,retry);
});
