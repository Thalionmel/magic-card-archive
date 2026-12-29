/* Runs the archive outside claude.ai: saves to /api/state, stores photos through /api/photo, and turns on real card images from Scryfall. */
{
window.MCA_SCANS=true;
const C=['edits','stars','decks','photos','cards','drafts'],ls={get:k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}},set:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
let S=null,queue=ls.get('mca-q')||{},subs={},timer=0,busy=false,last=0;
const blank=()=>Object.fromEntries(C.map(c=>[c,{}]));
const put=(s,p,d)=>{const[c,i]=p.split('/');if(d==null)delete s[c][i];else s[c][i]=d};
const fire=c=>subs[c]?.({docs:Object.entries(S[c]).map(([id,v])=>({id,data:()=>v})),metadata:{fromCache:false}});
const note=t=>{let e=document.getElementById('net');if(!e){e=document.createElement('p');e.id='net';e.setAttribute('role','status');e.style.cssText='position:fixed;top:0;left:0;right:0;margin:0;padding:8px 16px;background:#b8301f;color:#fff;text-align:center;z-index:20;font:600 15px system-ui';document.body.append(e)}e.textContent=t;e.hidden=!t};
const body=()=>JSON.stringify({ops:Object.entries(queue).map(([path,o])=>({path,...o}))});
async function load(){const r=await fetch('/api/state',{cache:'no-store',redirect:'manual'});if(!r.ok)throw new Error(r.status||'login');const j=await r.json();const s={...blank(),...j.state};for(const p in queue)put(s,p,queue[p].data);S=s;ls.set('mca-db',S);last=Date.now();C.forEach(fire)}
async function flush(){clearTimeout(timer);if(busy||!Object.keys(queue).length)return;busy=true;const sent={...queue};
  try{const r=await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:body(),redirect:'manual'});if(!r.ok)throw 0;for(const p in sent)if(queue[p]===sent[p])delete queue[p];ls.set('mca-q',queue);note('')}
  catch{note('Your last changes are kept on this device but not saved online yet. Reload the page if this stays.');timer=setTimeout(flush,20000)}
  busy=false;if(Object.keys(queue).length&&!timer)timer=setTimeout(flush,4000)}
const write=(path,data)=>{put(S,path,data);queue[path]={data,t:Date.now()};ls.set('mca-q',queue);ls.set('mca-db',S);fire(path.split('/')[0]);clearTimeout(timer);timer=setTimeout(()=>{timer=0;flush()},4000);return Promise.resolve()};
const ready=load().catch(()=>{S=ls.get('mca-db');if(!S){note('Your decks could not be loaded. Reload the page to try again.');throw 0}note('Working offline with the last saved copy.');C.forEach(fire)});
ready.then(()=>{if(Object.keys(queue).length)flush()}).catch(()=>{});
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(Object.keys(queue).length)navigator.sendBeacon('/api/state',new Blob([body()],{type:'application/json'}))}else if(S&&!Object.keys(queue).length&&Date.now()-last>60000)load().catch(()=>{})});
const db={doc:p=>({set:d=>write(p,d),delete:()=>write(p,null)}),collection:c=>({onSnapshot:f=>{subs[c]=f;ready.then(()=>fire(c)).catch(()=>{})}})};
const assets={upload:async b=>{const r=await fetch('/api/photo',{method:'POST',headers:{'Content-Type':'image/jpeg'},body:b});if(!r.ok)throw{code:'upstream_error'};return r.json()},delete:async id=>{await fetch('/api/photo?id='+encodeURIComponent(id),{method:'DELETE'})}};
const downloads={save:async({filename,data})=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'text/csv'}));a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),9000)}};
/* prices: show the stored ones at once, and ask for new ones when they are a day old */
window.mcaPrices=async cb=>{let d=null;const j=async o=>{const r=await fetch('/api/prices',{cache:'no-store',redirect:'manual',...o});if(!r.ok)throw 0;return r.json()};
  try{d=await j()}catch{}
  const have=d?.at?d:null;if(have&&Date.now()-d.at<22*3600e3)return cb(d,'');
  cb(have,have?'New prices are being fetched.':'Fetching prices for the first time. This takes about a minute.');
  try{cb(await j({method:'POST'}),'')}catch{cb(have,have?'New prices could not be fetched today.':'Prices could not be fetched. Reload the page to try again.')}};
window.mcaHistory=async()=>{const r=await fetch('/api/prices?history=1',{cache:'no-store',redirect:'manual'});if(!r.ok)throw 0;return r.json()};
window.mcaSearch=async q=>{const r=await fetch('/api/search?'+(q.said?'said='+encodeURIComponent(q.said):Array.isArray(q)?q.map(n=>'name='+encodeURIComponent(n)).join('&'):'q='+encodeURIComponent(q)),{redirect:'manual'});if(!r.ok)throw 0;return r.json()};
window.mcaPrintings=async z=>{const r=await fetch('/api/printings?id='+z,{redirect:'manual'});if(!r.ok)throw 0;return r.json()};
window.claude={use:async n=>({db,assets,downloads})[n]||null};
}
