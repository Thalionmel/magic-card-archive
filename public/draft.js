/* Booster draft: makes balanced packs from owned cards, picks for computer players, and builds a first deck from a pool. No page code here. */
(root=>{
const front=n=>n.t.split(' // ')[0],land=n=>/Land/.test(front(n)),cre=n=>/Creature/.test(front(n)),CI='WUBRG';
const mix=(a,rnd=Math.random)=>{for(let i=a.length-1;i>0;i--){const j=rnd()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
const group=n=>land(n)?'L':n.c.length>1?'M':n.c;
const fit=n=>!/Token|Dungeon|^Card|Conspiracy|Vanguard|Scheme|Plane\b/.test(n.t)&&!/^Basic /.test(n.t)&&/[vc]/.test(n.g)&&!/\bante\b/.test(n.x);
/* list: [{e:entry id, n:name object, r:rarity, q:copies that may be used}] */
function packs(list,{count,size},rnd=Math.random){
  const pool={},left=new Map,used=new Map;let have=0;
  for(const x of mix([...list],rnd)){if(!fit(x.n)||x.q<1)continue;const r=x.r==='M'||x.r==='S'?'R':x.r==='B'?'C':x.r;((pool[group(x.n)]??={})[r]??=[]).push(x);left.set(x,Math.min(x.q,r==='C'?2:1))}
  const cap=x=>x.r==='C'?2:1,open=x=>left.get(x)>0&&(used.get(x.n.i)||0)<cap(x);
  const names=new Map;for(const x of left.keys())names.set(x.n.i,Math.max(names.get(x.n.i)||0,0)+left.get(x));for(const[i,v]of names)have+=Math.min(v,2);
  const total=count*size;if(have<total)return{short:total-have,have};
  const gold=Math.max(1,Math.round(size*.07)),art=Math.max(1,Math.round(size*.1)),lands=size>=12?1:0,mono=size-gold-art-lands,unc=Math.round(size*.22);
  /* the five colours come out equally often over the whole draft, and every pack holds each at least once */
  const extra=[];while(extra.length<count*(mono%5))extra.push(...mix([...CI],rnd));
  const out=[];for(let p=0;p<count;p++){const s=[];for(let k=0;k<Math.floor(mono/5);k++)s.push(...CI);s.push(...extra.splice(0,mono%5));for(let k=0;k<gold;k++)s.push('M');for(let k=0;k<art;k++)s.push('C');if(lands)s.push('L');
    const rar=mix(['R',...Array(unc).fill('U'),...Array(size-1-unc).fill('C')],rnd);out.push(s.map((g,k)=>({g,r:rar[k]})))}
  const near={C:'CUR',U:'UCR',R:'RUC'},res=out.map(()=>[]);
  const take=(g,r,c,here)=>{const want=x=>open(x)&&!here.some(y=>y.n===x.n);for(const q of near[r]){const a=pool[g]?.[q];if(!a)continue;let j=c==null?-1:a.findIndex(x=>want(x)&&cre(x.n)===c);if(j<0)j=a.findIndex(want);if(j>=0){const x=a[j];left.set(x,left.get(x)-1);used.set(x.n.i,(used.get(x.n.i)||0)+1);if(left.get(x)<1)a.splice(j,1);else a.push(a.splice(j,1)[0]);return x}}return null};
  const rest=g=>Object.values(pool[g]||{}).reduce((s,a)=>s+a.filter(open).length,0);
  const jobs=mix(out.flatMap((s,p)=>s.map(x=>({...x,p}))),rnd).sort((a,b)=>(b.r==='R')-(a.r==='R'));
  for(const j of jobs){const h=res[j.p],c='WUBRG'.includes(j.g)?rnd()<.56:j.g==='C'?rnd()<.4:null;let x=take(j.g,j.r,c,h);
    if(!x)for(const g of[...CI+'CML'].sort((a,b)=>rest(b)-rest(a))){x=take(g,j.r,null,h);if(x)break}
    if(!x)return{short:1,have};h.push(x)}
  return{packs:res.map(p=>mix(p,rnd).map(x=>x.e))}}

/* a rough worth of a card in a draft, from its size, cost, rarity and words */
const memo=new Map;
function rate(n){if(memo.has(n))return memo.get(n);const x=n.x.toLowerCase(),v=n.v||0;let s=0;
  if(cre(n)){const m=/^(\d+)\/(\d+)/.exec(n.p||''),p=m?+m[1]:1,t=m?+m[2]:1;s=2.1+Math.max(-1.6,Math.min(1.3,(p*1.05+t*.75-v*1.55)*.42));if(/skip your|unless you (sacrifice|pay|discard)|sacrifice (it|\S+) unless|doesn't untap during|opponent gains control|can't attack unless|sacrifice a (creature|land|permanent)/.test(x))s-=1.4;for(const[k,w]of[['flying',.9],['trample',.25],['haste',.25],['lifelink',.5],['deathtouch',.6],['first strike',.4],['double strike',.9],['vigilance',.2],['hexproof',.4],['menace',.3],['shadow',.7],['enters',.35],['regenerate',.35]])if(x.includes(k))s+=w;if(/can't attack|defender/.test(x))s-=.7}
  else if(land(n))s=/any color/.test(x)?1.9:/add \{[wubrg]\} or/.test(x)?1.5:.9;
  else{s=1.5;if(/equipped creature gets/.test(x))s=2.7;if(/enchanted creature gets \+/.test(x))s=1.8;if(/planeswalker/i.test(n.t))s=4.2;if(/counter target/.test(x))s=2.2;if(/draws? (two|three|four|\w+ cards)/.test(x))s+=.8;if(/create .*creature token/.test(x))s+=1}
  if(/(destroy|exile) target (\w+ ){0,2}(creature|permanent)|enchanted creature can't attack|deals? (\d+|x) damage to (any target|target creature|target \w+ or)|gets -\d+\/-[2-9]|return target (nonland permanent|creature)/.test(x))s+=1.7;if(/destroy all creatures|damage to each creature/.test(x))s+=1.2;
  if(/at the beginning of your upkeep, (sacrifice|pay)|cumulative upkeep/.test(x))s-=.7;if(v>=6)s-=(v-5)*.45;if(v===2||v===3)s+=.15;s=Math.max(.2,Math.min(5,s));memo.set(n,s);return s}
const cols=n=>land(n)?'':n.c.replace(/[^WUBRG]/g,'');
function lean(pool){const w={W:0,U:0,B:0,R:0,G:0};for(const n of pool)for(const c of cols(n))w[c]+=Math.max(0,rate(n)-1.2)/cols(n).length;return w}
/* which card of the pack a computer player takes */
function pick(pack,pool,rnd=Math.random){const w=lean(pool),two=[...CI].sort((a,b)=>w[b]-w[a]).slice(0,2),sure=Math.min(1,pool.length/14);let b=0,bs=-9;
  pack.forEach((n,i)=>{const c=cols(n),off=[...c].filter(k=>!two.includes(k)).length;let s=rate(n)-off*2.6*sure**1.5+(c&&!off?.35*sure:0)-(c.length>1?.35*(1-sure):0)+rnd()*.35;if(cre(n)&&pool.length>20&&pool.filter(cre).length<pool.length*.45)s+=.4;if(s>bs){bs=s;b=i}});return b}
/* a first deck: the best two colours, 23 cards, 17 lands (40 in all), as indexes into the pool */
function deck(pool,{spells=23,lands=17}={}){let best=null;for(let a=0;a<5;a++)for(let b=a+1;b<5;b++){const t=CI[a]+CI[b],ok=pool.map((n,i)=>({n,i,s:rate(n)})).filter(x=>!land(x.n)&&[...cols(x.n)].every(c=>t.includes(c)));
    const curve={},main=[];let cr=0;const left=[...ok].sort((x,y)=>y.s-x.s);
    while(main.length<spells&&left.length){let j=0,js=-9;left.slice(0,30).forEach((x,k)=>{const v=Math.min(6,Math.max(1,x.n.v)),s=x.s-Math.max(0,(curve[v]||0)-[0,3,6,6,5,4,3][v])*.35+(cre(x.n)?(cr<14?.35:-.1):0);if(s>js){js=s;j=k}});const x=left.splice(j,1)[0];main.push(x);if(cre(x.n)){cr++;const v=Math.min(6,Math.max(1,x.n.v));curve[v]=(curve[v]||0)+1}}
    const v=main.reduce((s,x)=>s+x.s,0)-(spells-main.length)*1.5;if(!best||v>best.v)best={v,t,main}}
  const main=best.main.map(x=>x.i),special=pool.map((n,i)=>({n,i})).filter(x=>land(x.n)&&(/any color/.test(x.n.x)||[...best.t].every(c=>x.n.x.includes('{'+c+'}')))).slice(0,2).map(x=>x.i);
  return{t:best.t,main:[...main,...special],basics:basics(main.map(i=>pool[i]),spells+lands-main.length-special.length,best.t)}}
/* basic lands by the mana symbols in the costs */
function basics(ns,num,only=CI){const p={};for(const n of ns)for(const m of n.m.matchAll(/\{([^}]+)\}/g))for(const c of m[1])if(only.includes(c)&&CI.includes(c))p[c]=(p[c]||0)+1;const k=Object.keys(p),o={};if(num<=0)return o;if(!k.length){if(only)o[only[0]]=num;return o}const all=k.reduce((s,c)=>s+p[c],0);let left=num;for(const c of k){o[c]=Math.max(k.length<3?Math.min(6,Math.floor(num/2)):1,Math.floor(p[c]/all*num));left-=o[c]}k.sort((a,b)=>p[b]-p[a]);for(let i=0;left;i++){const c=k[i%k.length];if(left>0){o[c]++;left--}else if(o[c]>1){o[c]--;left++}}return o}
root.mcaDraft={packs,pick,deck,basics,rate,group,fit,mix};
})(typeof window==='undefined'?globalThis:window);
