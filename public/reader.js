/* Reads a card from a photo, on this device: title strip and bottom line through Tesseract (public/read), then the closest real card name. */
{
let worker=null,names=null,index=null,part=0,listed=false;
const load=()=>worker??=(async()=>{if(!window.Tesseract)await new Promise((ok,no)=>{const s=document.createElement('script');s.src='/read/tesseract.min.js';s.onload=ok;s.onerror=no;document.head.append(s)});
  return Tesseract.createWorker('eng',1,{workerPath:'/read/worker.min.js',corePath:'/read',langPath:'/read',gzip:true,logger:m=>{const k=['loading tesseract core','initializing tesseract','loading language traineddata','initializing api'].indexOf(m.status);if(k>=0)part=Math.max(part,(k+(m.progress||0))/4)}})})().then(w=>{part=1;return w}).catch(e=>{worker=null;throw e});
const flat=s=>s.toLowerCase().replace(/ß/g,'ss').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/æ/g,'ae').replace(/[^a-z0-9]+/g,' ').trim();
/* English names, and German ones with their English name. n: English, g: as printed on a German card, f: for comparing */
const loadNames=()=>names??=(async()=>{const get=async q=>{const r=await fetch('/api/names'+q,{redirect:'manual'});if(!r.ok)throw 0;return(await r.json()).names},[a,de]=await Promise.all([get(''),get('?lang=de').catch(()=>[])]),l=[],have=new Set;for(const n of a)for(const p of n.split(' // ')){const f=flat(p);have.add(f+'|'+n);l.push({n,f})}
  for(const[g,n]of de){const f=flat(g);if(f.length<3||have.has(f+'|'+n))continue;have.add(f+'|'+n);l.push({n,f,g})}
  index=new Map;l.forEach((x,i)=>{for(const g of grams(x.f)){let v=index.get(g);if(!v)index.set(g,v=[]);v.push(i)}});listed=true;return l})().catch(e=>{names=null;throw e});
const grams=s=>{const t=' '+s+' ',o=new Set;for(let i=0;i<t.length-1;i++)o.add(t.slice(i,i+2));return o};
/* smallest number of changes that turns the name into some part of the line */
const dist=(n,l)=>{let p=new Array(l.length+1).fill(0);for(let i=1;i<=n.length;i++){const c=[i];for(let j=1;j<=l.length;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(n[i-1]!==l[j-1]));p=c}return Math.min(...p)};
function match(lines,all,body){const best=new Map,seen=new Set;for(const[raw,less]of[...lines.map(x=>[x,0]),...body.map(x=>[x,.12])]){const l=flat(raw);if(l.length<3||seen.has(l))continue;seen.add(l);const here=new Map;const hit=new Map;for(const g of grams(l))for(const i of index.get(g)||[])hit.set(i,(hit.get(i)||0)+1);
    const c=[...hit].map(([i,h])=>[i,h/(all[i].f.length+1)]).filter(x=>x[1]>.45).sort((a,b)=>b[1]-a[1]).slice(0,250);
    for(const[i]of c){const x=all[i];if(less&&x.f.length<8)continue;const d=dist(x.f,l),cover=Math.min(1,x.f.length/l.length);const s=1-d/x.f.length-(1-cover)*.35-(x.f.length<4?.3:x.f.length<5?.15:0)-less;if(s>(here.get(x.n)?.s||0))here.set(x.n,{n:x.n,s,g:x.g,L:x.f.length})}
    /* a longer name that several readings agree on is worth more */
    for(const[n,h]of here){const b=best.get(n);if(!b)best.set(n,{...h,k:h.s>.6?1:0});else{if(h.s>.6)b.k++;if(h.s>b.s){b.s=h.s;b.g=h.g;b.L=h.L}}}}
  for(const b of best.values())if(b.L>=8&&b.k>1)b.s=Math.min(1,b.s+Math.min(.12,(b.k-1)*.05));
  return[...best.values()].sort((a,b)=>b.s-a.s).slice(0,6)}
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
/* finds the line with the name: straightens the upper part of the picture and looks for a row of letters with quiet rows above and below.
   Returns up to four strips, likeliest first. h: letter height as part of the card */
function lines4(card){const W=620,k=W/card.width,H=Math.round(card.height*.27*k),top=canvas2(W,H);top.g.drawImage(card,0,0,card.width,card.height*.27,0,0,W,H);
  const g8=(c,w,h)=>{const p=c.g.getImageData(0,0,w,h).data,o=new Float32Array(w*h);for(let i=0;i<o.length;i++)o[i]=p[i*4]*.3+p[i*4+1]*.59+p[i*4+2]*.11;return o};
  const a=g8(top,W,H),X0=W*.12|0,X1=W*.88|0;let ang=0,best=-1;
  /* the long edges of the title bar and the picture show how the card is turned */
  const gy=new Float32Array(W*H);for(let y=2;y<H-2;y++)for(let x=0;x<W;x++)gy[y*W+x]=Math.min(60,Math.abs(a[(y+2)*W+x]-a[(y-2)*W+x]));
  for(let d=-6;d<=6;d+=.5){const t=Math.tan(d*Math.PI/180);let s=0;for(let y=4;y<H-4;y++){let q=0,n=0;for(let x=X0;x<X1;x+=3){const Y=Math.round(y+(x-W/2)*t);if(Y>=0&&Y<H){q+=gy[Y*W+x];n++}}if(n>W*.15){q/=n;s+=q*q}}s*=1-Math.abs(d)*.012;if(s>best){best=s;ang=d}}
  const big=canvas2(1240,Math.round(1240*card.height*.27/card.width)),B=big.c;big.g.fillStyle='#777';big.g.fillRect(0,0,B.width,B.height);big.g.imageSmoothingQuality='high';big.g.translate(B.width/2,B.height/2);big.g.rotate(-ang*Math.PI/180);big.g.drawImage(card,0,0,card.width,card.height*.27,-B.width/2,-B.height/2,B.width,B.height);big.g.setTransform(1,0,0,1,0,0);
  const sm=canvas2(W,H);sm.g.drawImage(B,0,0,W,H);const v=g8(sm,W,H),row=new Float32Array(H),x0=W*.07|0,x1=W*.5|0;
  /* how much every row changes from left to right: letters do, the plain bar around them does not */
  for(let y=0;y<H;y++){let s=0;for(let x=x0;x<x1;x++)s+=Math.min(70,Math.abs(v[y*W+x+1]-v[y*W+x-1]));row[y]=s/(x1-x0)}
  const sum=new Float32Array(H+1);for(let y=0;y<H;y++)sum[y+1]=sum[y]+row[y];const mean=(p,q)=>{p=Math.max(0,p|0);q=Math.min(H,Math.ceil(q));return q>p?(sum[q]-sum[p])/(q-p):0};
  const C=card.height*k,out=[];for(const h of[.026,.033,.04]){const t=h*C;for(let y=2;y+t<H-3;y+=1){const inn=mean(y,y+t),e=Math.max(2,t*.28),up=mean(y-e-1,y-1),dn=mean(y+t+1,y+t+1+e);out.push({y:y/H,h:t/H,s:(inn-Math.max(up,dn)*.8-Math.min(up,dn)*.35)*Math.min(1,inn/7)*(y/C<.12?1:.7)})}}
  out.sort((p,q)=>q.s-p.s);const pick=[];for(const o of out){const c=o.y+o.h/2;if(pick.every(p=>Math.abs(p.y+p.h/2-c)>.055))pick.push(o);if(pick.length>3)break}
  return pick.map(o=>{const m=o.h*.42,y=Math.max(0,o.y-m),h=Math.min(1-y,o.h+2*m);return cut(B,.03,y,.86,h,1150)})}
const canvas2=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return{c,g:c.getContext('2d',{willReadFrequently:true})}};
/* are the letters lighter than their ground? */
const light=c=>{const p=c.getContext('2d').getImageData(0,0,c.width,c.height).data,H=new Array(256).fill(0);let n=0,m=0;for(let y=c.height*.25|0;y<c.height*.75;y++)for(let x=0;x<c.width*.5;x+=2){const v=p[(y*c.width+x)*4];H[v]++;n++;m+=v}let s=0,i=0;while((s+=H[i])<n/2)i++;return m/n>i};
const invert=c=>{const o=document.createElement('canvas');o.width=c.width;o.height=c.height;const g=o.getContext('2d');g.filter='invert(1)';g.drawImage(c,0,0);const a=g.getImageData(0,0,1,1).data[0],b=c.getContext('2d').getImageData(0,0,1,1).data[0];if(Math.abs(a+b-255)>8){const x=c.getContext('2d').getImageData(0,0,c.width,c.height);for(let i=0;i<x.data.length;i+=4)for(let k=0;k<3;k++)x.data[i+k]=255-x.data[i+k];g.putImageData(x,0,0)}return o};
/* card: a canvas that holds just the card. Returns the likeliest names and what the bottom line says.
   quick: only the title strip, for one of several pictures of the camera. step(share done, likeliest name so far) */
window.mcaRead=async(card,{quick,step}={})=>{const[w,all]=await Promise.all([load(),loadNames()]);const good=[],text=async(c,m)=>{await w.setParameters({tessedit_pageseg_mode:m});const d=(await w.recognize(c)).data;return d.text.split('\n').filter(x=>x.trim())},title=async(c,m)=>{await w.setParameters({tessedit_pageseg_mode:m});const d=(await w.recognize(c)).data;for(const l of d.lines){const g=l.words.filter(x=>x.confidence>55&&/\p{L}{2,}/u.test(x.text)).map(x=>x.text.replace(/[^\p{L}'’-]/gu,'')).join(' ');if(g.replace(/[^\p{L}]/gu,'').length>=4)good.push(g)}return d.text.split('\n').filter(x=>x.trim())};
  let lines=[],body=[],hits=[],n=0;const need=x=>!(hits[0]?.s>x),go=async(c,m)=>{lines.push(...await title(c,m));hits=match(lines,all,body);step?.(Math.min(.95,++n/(quick?5:9)),hits[0]?.s>.64?hits[0]:null)};step?.(.05,null);
  const L=lines4(card),pair=c=>light(c)?[local(c),c]:[c,local(c)];
  for(const c of L.slice(0,2)){const[a,b]=pair(c);if(need(.85))await go(a,'7');if(need(.85)&&c===L[0])await go(b,'7')}
  if(need(.85))for(const c of L.slice(2)){if(need(.85))await go(pair(c)[0],'7')}
  if(!quick&&need(.85)){const t=cut(card,.04,.025,.8,.085,1100);await go(t,'6');if(need(.85))await go(local(t),'6');if(need(.85)&&L[1])await go(pair(L[1])[1],'7')}
  if(!quick&&need(.8)){const u=cut(card,.02,0,.96,.17,1300);await go(u,'11');if(need(.8))await go(local(u),'11')}
  if(!quick&&need(.8)){body=await text(cut(card,.08,.6,.84,.32,1300),'6');hits=match(lines,all,body)}
  let foot='';if(!quick||!need(.6))try{const b=cut(card,.03,.9,.94,.095,1500);foot=(await text(b,'6')).join(' ')+' '+(await text(invert(b),'6')).join(' ')}catch{}
  return{hits:hits.filter(h=>h.s>.5),lines,foot,good}};
/* 0 to 1 while the reader loads, 1 when it can read */
window.mcaRead.ready=()=>part>=1&&listed?1:Math.min(.98,part*.9+(listed?.08:0));
window.mcaRead.warm=()=>{load().catch(()=>{});loadNames().catch(()=>{})};
/* how well a printing fits the bottom line: number, set code, year of the copyright line */
window.mcaRead.fit=(p,foot)=>{const u=foot.toUpperCase(),nr=u.match(/\d+/g)?.map(x=>x.replace(/^0+/,''))||[],o=p.o.replace(/\D/g,'').replace(/^0+/,'');let s=0;if(o&&nr.includes(o))s+=o.length>1?3:1;if(new RegExp('(^|[^A-Z0-9])'+p.a.toUpperCase()+'([^A-Z0-9]|$)').test(u))s+=3;if(u.includes(p.d.slice(0,4)))s+=2;return s};

/* ---------- which printing: lay the photo over the scans and compare border, frame, picture and text layout ---------- */
const CW=100,CH=140;
const grey=(src,w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';let s=src;
  while((s.width||s.naturalWidth)>w*2.2){const k=document.createElement('canvas');k.width=(s.width||s.naturalWidth)>>1;k.height=(s.height||s.naturalHeight)>>1;const q=k.getContext('2d');q.imageSmoothingQuality='high';q.drawImage(s,0,0,k.width,k.height);s=k}
  g.drawImage(s,0,0,w,h);const p=g.getImageData(0,0,w,h).data,o=new Float32Array(w*h);for(let i=0;i<o.length;i++)o[i]=p[i*4]*.3+p[i*4+1]*.59+p[i*4+2]*.11;return o};
const blur=(a,w,h,r)=>{const I=new Float64Array((w+1)*(h+1)),o=new Float32Array(w*h);for(let y=0;y<h;y++){let t=0;for(let x=0;x<w;x++){t+=a[y*w+x];I[(y+1)*(w+1)+x+1]=I[y*(w+1)+x+1]+t}}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const x0=Math.max(0,x-r),x1=Math.min(w,x+r+1),y0=Math.max(0,y-r),y1=Math.min(h,y+r+1);o[y*w+x]=(I[y1*(w+1)+x1]-I[y0*(w+1)+x1]-I[y1*(w+1)+x0]+I[y0*(w+1)+x0])/((x1-x0)*(y1-y0))}return o};
/* detail without the slow light changes of a photo; every part of the card weighs about the same */
const detail=(a,w,h)=>{const m=blur(a,w,h,6),d=a.map((v,i)=>v-m[i]),e=blur(d.map(v=>v*v),w,h,12);return d.map((v,i)=>v/(Math.sqrt(e[i])+6))};
const ncc=(a,b,w,x0,y0,x1,y1)=>{let n=0,sa=0,sb=0,aa=0,bb=0,ab=0;for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=y*w+x,p=a[i],q=b[i];if(p!==p)continue;n++;sa+=p;sb+=q;aa+=p*p;bb+=q*q;ab+=p*q}const v=(aa-sa*sa/n)*(bb-sb*sb/n);return v>0?(ab-sa*sb/n)/Math.sqrt(v):0};
/* the photo moved, turned and scaled onto the card outline; outside the photo stays empty */
const warp=(a,w,h,W,H,t)=>{const o=new Float32Array(W*H),k=w/W,c=Math.cos(t.r)*t.s*k,n=Math.sin(t.r)*t.s*k;for(let y=0;y<H;y++)for(let x=0;x<W;x++){const u=x-W/2,v=y-H/2,X=u*c-v*n+w/2+t.x*w,Y=u*n+v*c+h/2+t.y*h,i=X|0,j=Y|0;
  if(X<0||Y<0||i>=w-1||j>=h-1){o[y*W+x]=NaN;continue}const f=X-i,g=Y-j,q=j*w+i;o[y*W+x]=(a[q]*(1-f)+a[q+1]*f)*(1-g)+(a[q+w]*(1-f)+a[q+w+1]*f)*g}return o};
const edge=(a,w,h)=>{/* border brightness between the darkest and brightest tones of the card */const all=[...a].filter(v=>v===v).sort((x,y)=>x-y),lo=all[all.length*.03|0],hi=all[all.length*.97|0],r=[];for(let y=0;y<h;y++)for(let x=0;x<w;x++){const m=Math.min(x,w-1-x,y,h-1-y);if(m>=1&&m<=2&&a[y*w+x]===a[y*w+x])r.push(a[y*w+x])}r.sort((x,y)=>x-y);return r.length?Math.max(0,Math.min(1,(r[r.length>>1]-lo)/((hi-lo)||1))):null};
let cors=null;
const pic=async z=>{const get=async(u,x)=>{const i=new Image;if(x)i.crossOrigin='anonymous';i.src=u;await i.decode();return i},own='/api/scan?id='+z,far=`https://cards.scryfall.io/small/front/${z[0]}/${z[1]}/${z}.jpg`;
  if(cors===null)cors=get(far,1).then(()=>true,()=>false);return await cors?get(far,1).catch(()=>get(own)):get(own)};
/* photo: the card with a rim of `rim` times its size on every side */
window.mcaRead.compare=async(photo,ids,rim=0)=>{const M=60,m=84,pw=Math.round(200*(1+2*rim)),ph=Math.round(280*(1+2*rim)),S=1/(1+2*rim),big=grey(photo,pw,ph),soft=blur(big,pw,ph,1),pd=detail(blur(big,pw,ph,2),pw,ph);
  const cs=(await Promise.all(ids.map(async z=>{try{const i=await pic(z);return{z,g:grey(i,CW,CH),t:detail(grey(i,M,m),M,m)}}catch{return null}}))).filter(Boolean);if(!cs.length)return[];
  const at=(c,t)=>ncc(warp(pd,pw,ph,M,m,t),c.t,M,3,3,M-3,m-3);
  /* find the position with the likeliest scans, coarse to fine */
  const tr=[];for(const s of[.88,.94,1,1.06,1.12])for(const x of[-.05,-.025,0,.025,.05])for(const y of[-.05,-.025,0,.025,.05]){const t={s:s*S,x,y,r:0};tr.push([t,warp(pd,pw,ph,M,m,t)])}
  const first=cs.map(c=>{let b={v:-1};for(const[t,a]of tr){const v=ncc(a,c.t,M,3,3,M-3,m-3);if(v>b.v)b={v,t}}return{c,...b}}).sort((a,b)=>b.v-a.v).slice(0,4);
  for(const f of first)for(const k of[1,.5,.25])for(let n=0;n<3;n++)for(const[p,d]of[['s',.03],['x',.016],['y',.016],['r',.02]])for(const q of[-d*k,d*k]){const t={...f.t,[p]:f.t[p]+q},v=at(f.c,t);if(v>f.v){f.v=v;f.t=t}}
  first.sort((a,b)=>b.v-a.v);const T=first[0].t,w=warp(soft,pw,ph,CW,CH,T),wf=w.map(v=>v===v?v:128),wd=detail(wf,CW,CH).map((v,i)=>w[i]===w[i]?v:NaN),wb=edge(w,CW,CH);
  return cs.map(c=>{const d=detail(blur(c.g,CW,CH,1),CW,CH);let full=0,sym=0;for(const x of[-1,0,1])for(const y of[-1,0,1]){const mv=x||y?wd.map((_,i)=>{const X=i%CW+x,Y=(i/CW|0)+y;return X<0||Y<0||X>=CW||Y>=CH?NaN:wd[Y*CW+X]}):wd;const v=ncc(mv,d,CW,2,2,CW-2,CH-2);if(v>full){full=v;sym=(ncc(mv,d,CW,8,14,92,74)+2*ncc(mv,d,CW,6,82,94,136))/3}}
    const b=edge(c.g,CW,CH);return{z:c.z,v:full*.5+sym*.5-(wb==null?0:Math.max(0,Math.abs(wb-b)-.15)*.6)}}).sort((a,b)=>b.v-a.v)};
}
