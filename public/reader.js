/* Reads a card from a photo, on this device: title strip and bottom line through Tesseract (public/read), then the closest real card name. */
{
let worker=null,names=null,index=null;
const load=()=>worker??=(async()=>{if(!window.Tesseract)await new Promise((ok,no)=>{const s=document.createElement('script');s.src='/read/tesseract.min.js';s.onload=ok;s.onerror=no;document.head.append(s)});
  return Tesseract.createWorker('eng',1,{workerPath:'/read/worker.min.js',corePath:'/read',langPath:'/read',gzip:true})})().catch(e=>{worker=null;throw e});
const flat=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/æ/g,'ae').replace(/[^a-z0-9]+/g,' ').trim();
const loadNames=()=>names??=(async()=>{const r=await fetch('/api/names',{redirect:'manual'});if(!r.ok)throw 0;const a=await r.json(),l=[];for(const n of a.names)for(const p of n.split(' // '))l.push({n,f:flat(p)});
  index=new Map;l.forEach((x,i)=>{for(const g of grams(x.f)){let v=index.get(g);if(!v)index.set(g,v=[]);v.push(i)}});return l})().catch(e=>{names=null;throw e});
const grams=s=>{const t=' '+s+' ',o=new Set;for(let i=0;i<t.length-1;i++)o.add(t.slice(i,i+2));return o};
/* smallest number of changes that turns the name into some part of the line */
const dist=(n,l)=>{let p=new Array(l.length+1).fill(0);for(let i=1;i<=n.length;i++){const c=[i];for(let j=1;j<=l.length;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(n[i-1]!==l[j-1]));p=c}return Math.min(...p)};
function match(lines,all,body){const best=new Map;for(const[raw,less]of[...lines.map(x=>[x,0]),...body.map(x=>[x,.12])]){const l=flat(raw);if(l.length<3)continue;const hit=new Map;for(const g of grams(l))for(const i of index.get(g)||[])hit.set(i,(hit.get(i)||0)+1);
    const c=[...hit].map(([i,h])=>[i,h/(all[i].f.length+1)]).filter(x=>x[1]>.45).sort((a,b)=>b[1]-a[1]).slice(0,250);
    for(const[i]of c){const x=all[i],d=dist(x.f,l),cover=Math.min(1,x.f.length/l.length);const s=1-d/x.f.length-(1-cover)*.35-(x.f.length<4?.3:x.f.length<5?.15:0)-less;if(s>(best.get(x.n)||0))best.set(x.n,s)}}
  return[...best].sort((a,b)=>b[1]-a[1]).slice(0,6).map(([n,s])=>({n,s}))}
/* part of the card, enlarged, grey, with the contrast stretched */
function cut(src,x,y,w,h,W){const c=document.createElement('canvas');c.width=W;c.height=Math.round(W*(h*src.height)/(w*src.width));const g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(src,x*src.width,y*src.height,w*src.width,h*src.height,0,0,c.width,c.height);
  const d=g.getImageData(0,0,c.width,c.height),p=d.data,H=new Array(256).fill(0);for(let i=0;i<p.length;i+=4){const v=p[i]*.3+p[i+1]*.59+p[i+2]*.11|0;p[i]=v;H[v]++}
  const N=p.length/4;let lo=0,hi=255,s=0;while((s+=H[lo])<N*.02)lo++;s=0;while((s+=H[hi])<N*.02)hi--;const k=255/Math.max(20,hi-lo);
  for(let i=0;i<p.length;i+=4){const v=Math.max(0,Math.min(255,(p[i]-lo)*k));p[i]=p[i+1]=p[i+2]=v}g.putImageData(d,0,0);return c}
/* light letters on a textured frame: smooth the print dots, then keep what is brighter than its surroundings, as black on white */
function local(src){const w=src.width,h=src.height,g=src.getContext('2d'),d=g.getImageData(0,0,w,h),p=d.data;
  const box=(a,r)=>{const I=new Float64Array((w+1)*(h+1)),o=new Float32Array(w*h);for(let y=0;y<h;y++){let s=0;for(let x=0;x<w;x++){s+=a[y*w+x];I[(y+1)*(w+1)+x+1]=I[y*(w+1)+x+1]+s}}
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const x0=Math.max(0,x-r),x1=Math.min(w,x+r+1),y0=Math.max(0,y-r),y1=Math.min(h,y+r+1);o[y*w+x]=(I[y1*(w+1)+x1]-I[y0*(w+1)+x1]-I[y1*(w+1)+x0]+I[y0*(w+1)+x0])/((x1-x0)*(y1-y0))}return o};
  const v=new Float32Array(w*h);for(let i=0;i<v.length;i++)v[i]=p[i*4];const f=box(v,Math.max(1,w/700|0)),m=box(f,Math.round(h*.22)),D=new Float32Array(w*h);let q=0;for(let i=0;i<v.length;i++){D[i]=f[i]-m[i];q+=D[i]*D[i]}
  q=Math.sqrt(q/v.length)||1;for(let i=0;i<v.length;i++)p[i*4]=p[i*4+1]=p[i*4+2]=Math.max(0,Math.min(255,235-(D[i]/q-.35)*130));
  const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').putImageData(d,0,0);return c}
const invert=c=>{const o=document.createElement('canvas');o.width=c.width;o.height=c.height;const g=o.getContext('2d');g.filter='invert(1)';g.drawImage(c,0,0);const a=g.getImageData(0,0,1,1).data[0],b=c.getContext('2d').getImageData(0,0,1,1).data[0];if(Math.abs(a+b-255)>8){const x=c.getContext('2d').getImageData(0,0,c.width,c.height);for(let i=0;i<x.data.length;i+=4)for(let k=0;k<3;k++)x.data[i+k]=255-x.data[i+k];g.putImageData(x,0,0)}return o};
/* card: a canvas that holds just the card. Returns the likeliest names and what the bottom line says. */
window.mcaRead=async card=>{const[w,all]=await Promise.all([load(),loadNames()]);const text=async(c,m)=>{await w.setParameters({tessedit_pageseg_mode:m});return(await w.recognize(c)).data.text.split('\n').filter(x=>x.trim())};
  let lines=[],body=[],hits=[];const need=x=>!(hits[0]?.s>x),go=async(c,m)=>{lines.push(...await text(c,m));hits=match(lines,all,body)};
  const t=cut(card,.04,.025,.8,.085,1100);await go(t,'6');
  if(need(.85))await go(local(t),'6');
  if(need(.85))await go(local(cut(card,.05,.02,.75,.085,760)),'7');
  if(need(.8))await go(invert(t),'6');
  if(need(.8)){const u=cut(card,.02,0,.96,.17,1300);await go(u,'11');if(need(.8))await go(local(u),'11')}
  if(need(.8)){body=await text(cut(card,.08,.6,.84,.32,1300),'6');hits=match(lines,all,body)}
  let foot='';try{const b=cut(card,.03,.9,.94,.095,1500);foot=(await text(b,'6')).join(' ')+' '+(await text(invert(b),'6')).join(' ')}catch{}
  return{hits:hits.filter(h=>h.s>.5),lines,foot}};
window.mcaRead.warm=()=>{load().catch(()=>{});loadNames().catch(()=>{})};
/* how well a printing fits the bottom line: number, set code, year of the copyright line */
window.mcaRead.fit=(p,foot)=>{const u=foot.toUpperCase(),nr=u.match(/\d+/g)?.map(x=>x.replace(/^0+/,''))||[],o=p.o.replace(/\D/g,'').replace(/^0+/,'');let s=0;if(o&&nr.includes(o))s+=o.length>1?3:1;if(new RegExp('(^|[^A-Z0-9])'+p.a.toUpperCase()+'([^A-Z0-9]|$)').test(u))s+=3;if(u.includes(p.d.slice(0,4)))s+=2;return s};
}
