/* Worker for the deck tournament: the computer plays both decks and reports who won.
   Message in: {cards:{id:card}, decks:{key:{id:count}}, list:[[a, b], ...]}. Messages out: {r:[[a, b, w], ...]} with w = 1, 0 or .5 for deck a, then {done:1}. */
importScripts('game.js');
let N={};const G=mcaGame(c=>c.k||N[c.i]);
function game(a,b){let u=1;const side=(d,o)=>{const lib=[];for(const i in d)for(let q=0;q<d[i];q++)lib.push({u:'c'+u++,i,o});G.mix(lib);return{n:'',ai:1,life:20,hand:lib.splice(0,7),lib,bf:[],gy:[],ex:[],cmd:[]}};
  const P={t:1,s:[side(a,0),side(b,1)],q:[],log:[],auras:1,n:9999};G.hand(P,0);G.hand(P,1);
  for(let h=1,k=0;h<=120&&P.over==null;h++,k=1-k){P.t=Math.ceil(h/2);G.begin(P,k,h===1);G.run(P);if(P.over!=null)break;G.main(P,k);if(P.over!=null)break;
    const at=G.attack(P,k).map(c=>c.u);
    if(at.length){P.cb={at,bl:{},bd:{}};G.swing(P,k,at);G.run(P);P.cb.bl=G.blocks(P,1-k,P.cb.at.map(x=>G.find(P,x).c));for(const x in P.cb.bl)if(P.cb.bl[x].length)P.cb.bd[x]=1;G.tricks(P,k,P.cb);G.tricks(P,1-k,P.cb);G.damage(P,k,P.cb);delete P.cb;G.run(P)}
    if(P.over!=null)break;G.main(P,k);G.pingAll(P,k);G.end(P,k);G.run(P)}
  return P.over===0?1:P.over===1?0:.5}
onmessage=e=>{const{cards,decks,list}=e.data;N=cards;let r=[],t=Date.now();
  for(const[a,b]of list){let w=.5;try{w=game(decks[a],decks[b])}catch{}r.push([a,b,w]);if(Date.now()-t>400){postMessage({r});r=[];t=Date.now()}}
  postMessage({r});postMessage({done:1})};
