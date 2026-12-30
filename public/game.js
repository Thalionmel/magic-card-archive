/* Rules engine and computer opponent for the play table. Reads card texts, knows the common effects, and leaves the rest to the person.
   State P: {t, s:[side, side], q:[waiting effects], log:[], n:last id}. Side: {n, life, hand, lib, bf, gy, ex, ld}. Card: {u, i, o:owner, tp:tapped, ct:counters, at:attached to, sk:just arrived, dm:damage, tb:[p,t,[keywords]] this turn}. */
(root=>{
const NUM={a:1,an:1,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10},num=s=>s==null?1:s==='X'?'X':NUM[s.toLowerCase()]??(+s||0);
const KW=['flying','reach','first strike','double strike','trample','deathtouch','lifelink','vigilance','haste','defender','menace','indestructible','hexproof','shroud','shadow','fear','intimidate','horsemanship','plainswalk','islandwalk','swampwalk','mountainwalk','forestwalk','flash','unblockable','skulk'];
const COL={white:'W',blue:'U',black:'B',red:'R',green:'G'},WALK={plainswalk:'Plains',islandwalk:'Island',swampwalk:'Swamp',mountainwalk:'Mountain',forestwalk:'Forest'};
/* lines that change little and may be passed over */
const SKIP=/^(cycling|kicker|multikicker|flashback|morph|megamorph|buyback|madness|echo of|retrace|evoke|unearth|bestow|dash|embalm|eternalize|escape|foretell|disturb|plot|warp|suspend|basic landcycling|\w+cycling|reinforce|scavenge|encore|ninjutsu|convoke|affinity|improvise|delve|prowl|surge|spectacle|overload|splice|transmute|channel|soulshift|haunt|bushido|flanking|rampage|provoke|banding|cascade|storm|phasing|prowess|exalted|persist|undying|level up|outlast|partner|crew|miracle|devoid|changeling|split second|aftermath|fuse|awaken|cleave|emerge|escalate|jump-start|entwine|~ can't be countered|this spell can't be countered|cast this spell only|activate only|protection from)\b/i;
const front=n=>n.t.split(' // ')[0],isL=n=>/Land/.test(front(n)),isC=n=>/Creature/.test(front(n)),isS=n=>/Instant|Sorcery/.test(front(n));
const kws=s=>{const o=[];for(const k of KW)if(new RegExp('\\b'+k+'\\b','i').test(s))o.push(k);return o};
const clean=n=>{let x=n.x.split('\n<>\n')[0].replace(/\([^)]*\)/g,'').replace(/ (?:It has|They have) "[^"]*"\.?/g,'').replace(/ +/g,' ');const f=n.n.split(' // ')[0],e=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');x=x.replace(new RegExp(e(f),'g'),'~');if(f.includes(','))x=x.replace(new RegExp('\\b'+e(f.split(',')[0])+'\\b','g'),'~');
  return x.replace(/\b[Tt]his (creature|spell|enchantment|artifact|land|permanent|Aura|Equipment|token|Vehicle)\b/g,'~').replace(/enters the battlefield/g,'enters').split('\n').map(s=>s.trim()).filter(Boolean)};
/* what may be a target: {w:'creature'|'any'|'player'|'perm'|'art'|'ench'|'land', ...limits} */
function what(s){const f={w:'creature'},t=s.toLowerCase();if(/any target|creature or player|creature, planeswalker, or player|creature, player/.test(t))return{w:'any'};if(/^(player|opponent)/.test(t))return{w:'player'};
  if(/nonland permanent/.test(t))f.w='perm';else if(/^permanent/.test(t))f.w='perm';else if(!/creature/.test(t)){if(/\bartifact/.test(t)&&/enchantment/.test(t))f.w='artench';else if(/artifact/.test(t))f.w='art';else if(/enchantment/.test(t))f.w='ench';else if(/\bland\b/.test(t))f.w='land';else return null}
  for(const c in COL){if(new RegExp('non'+c).test(t))(f.no??=[]).push(COL[c]);else if(new RegExp('\\b'+c+'\\b').test(t))(f.is??=[]).push(COL[c])}
  if(/nonartifact/.test(t))f.nart=1;if(/\btapped/.test(t))f.tap=1;if(/untapped/.test(t)){delete f.tap;f.unt=1}if(/attacking|blocking/.test(t))f.cmb=1;if(/with flying/.test(t))f.fly=1;if(/without flying/.test(t))f.fly=0;
  let m=/power (\d+) or (less|greater)/.exec(t);if(m)f.pw=[+m[1],m[2]];m=/toughness (\d+) or (less|greater)/.exec(t);if(m)f.tn=[+m[1],m[2]];m=/mana value (\d+) or less/.exec(t);if(m)f.mv=+m[1];if(/you control/.test(t))f.mine=1;if(/(you don't control|an opponent controls|opponent controls)/.test(t)){f.mine=0}
  if(/your opponents control/.test(t))f.mine=0;
  const rest=t.replace(/(power|toughness) \d+ or (less|greater)|mana value \d+ or less/g,'').replace(/you don't control|you control|an opponent controls|your opponents control/g,'').replace(/non(white|blue|black|red|green|artifact|land)\b/g,'').replace(/\b(white|blue|black|red|green|artifacts?|enchantments?|creatures?|permanents?|lands?|vehicle|planeswalker|tapped|untapped|attacking|blocking|with|without|flying|a|an|another|and\/or|or|target|defending)\b/g,'').replace(/[\s,]/g,'');
  if(rest||f.w==='creature'&&/\bland\b/.test(t.replace(/nonland/g,''))||f.w!=='creature'&&f.w!=='perm'&&f.w!=='land'&&/\bland\b/.test(t)||f.w==='creature'&&/artifact/.test(t.replace(/nonartifact/g,'')))return null;return f}
const T='((?:up to one )?(?:another )?target [^.]*?|any target|~|it|that creature|you|each opponent|each player|each creature[^.]*?|all creatures[^.]*?)';
/* one sentence -> list of effects, or null when it is not understood */
function sentence(s,ctx){if(/\bwhere X is\b|\bequal to the\b|divided as/.test(s))return null;if(/^(if ~ was kicked|if that creature would die this turn|if (it|a creature dealt damage this way) would die)/i.test(s.trim()))return[];s=s.replace(/^it gains haste until your next turn/i,'It gains haste until end of turn').replace(/,? (then proliferate|and untap it|and untap that creature)\.?$/,'').trim().replace(/\.$/,'').replace(/^(then|and) /i,'').replace(/^you may (have |)/i,'').replace(/^(have )/,'').replace(/^if you do, /i,'');if(!s)return[];let m;const L=s[0].toLowerCase()+s.slice(1);const R=x=>new RegExp('^'+x+'$','i').exec(s);
  if(/^if ~ was cast from a graveyard, instead|^that creature is black and is a nightmare/i.test(s))return[];if(/^(add \{|scry|surveil|shuffle|it can't be regenerated|they can't be regenerated|that creature can't be regenerated|a creature destroyed this way can't be regenerated|those creatures can't be regenerated|look at (the top|target)|damage can't be prevented|the damage can't)/i.test(L))return[];
  const tgt=x=>/^(~|it)$/i.test(x)?{self:1}:/^that creature$/i.test(x)?{same:1}:/^any target$/i.test(x)?{w:'any'}:/target /i.test(x)?what(x.replace(/.*?target /i,'')):null;
  if(m=R('(?:~|it|he|she) deals (\\d+|X) damage to '+T+'( and \\d+ damage to .*)?')){const n=num(m[1]),x=m[2].toLowerCase();if(m[3])return null;if(/^each opponent$/.test(x))return[{a:'life',n:-1,x:n,who:'opp'}];if(x==='you')return[{a:'life',n:-1,x:n,who:'you'}];if(x==='each player')return[{a:'life',n:-1,x:n,who:'all'}];
    if(/^each creature/.test(x)){const all=/and each player/.test(x),f=what(x.replace(/^each /,'').replace(/ and each player/,''));return f&&[{a:'mass',d:n,f},...(all?[{a:'life',n:-1,x:n,who:'all'}]:[])]}const f=tgt(m[2]);return f&&!f.self&&[{a:'dmg',x:n,f}]}
  if(m=R('(destroy|exile) '+T)){const x=m[2];if(/^all creatures$/i.test(x))return[{a:'wipe',ex:/exile/i.test(m[1])}];if(!/target/i.test(x)&&!/that creature/i.test(x))return null;if(/ from .*graveyard| card/.test(x))return/graveyard/.test(x)?[{a:'none'}]:null;const f=tgt(x);return f&&f.w!=='player'&&f.w!=='any'?[{a:/exile/i.test(m[1])?'exile':'kill',f}]:/^target player's graveyard$/i.test(x)?[{a:'none'}]:null}
  if(/^its controller gains life equal to its power$/i.test(s))return[{a:'swords'}];
  if(m=R('search your library for an? (|creature |artifact |enchantment |equipment |aura |instant or sorcery |legendary creature )card(?:, reveal (?:it|that card))?(?:,| and) put (?:it|that card) into your hand(?:, then shuffle)?'))return[{a:'tutor',w:m[1].trim().toLowerCase()}];
  if(m=R('(?:you )?draw (\\w+) cards? and (?:you )?lose (\\d+) life'))return NUM[m[1]]?[{a:'draw',x:num(m[1])},{a:'life',n:-1,x:+m[2],who:'you'}]:null;
  if(R('gain control of all creatures target player controls'))return[{a:'steal'}];
  if(R('sacrifice all creatures you control'))return[{a:'sacall'}];
  if(R('exile all nightmares'))return[{a:'nmout'}];
  if(R('sacrifice (?:it|~) unless you discard a creature card'))return[{a:'dsac'}];
  if(m=R('search your library for (a|up to three) (creature )?cards?,? (?:and )?put (?:that card|them|it) into your graveyard(?:, then shuffle)?'))return[{a:'bury',x:/three/i.test(m[1])?3:1,w:m[2]?'creature':''}];
  if(m=R('(?:put|return) target creature card from a graveyard (?:onto|to) the battlefield under your control'))return[{a:'raise',to:'bf',any:1}];
  if(R('spell mastery — if there are two or more instant and/or sorcery cards in your graveyard, that creature enters with two additional \\+1/\\+1 counters on it'))return[{a:'ct',x:2,f:{self:1},mast:1}];
  if(R('that player loses the game'))return[{a:'lose'}];
  if(m=R('return '+T+' to (?:its|their) owner\'s hand')){const f=tgt(m[1]);return f&&[{a:'bounce',f}]}
  if(m=R('return target creature card from your graveyard to (the battlefield|your hand)(?: tapped)?'))return[{a:'raise',to:/hand/.test(m[1])?'hand':'bf'}];
  if(m=R('(?:'+T+') gets ([+-](?:\\d+|X))/([+-](?:\\d+|X))(?: and gains ([^.]*?))? until end of turn')){if(/X/.test(m[2]+m[3]))return null;const g=m[4]?kws(m[4]):[];if(/^(all|each) creature/i.test(m[1]))return[{a:'massb',p:+m[2],t:+m[3],k:g}];const f=tgt(m[1]);return f&&[{a:'pump',p:+m[2],t:+m[3],k:g,f}]}
  if(m=R('all creatures get ([+-]\\d+)/([+-]\\d+) until end of turn'))return[{a:'massb',p:+m[1],t:+m[2],k:[]}];
  if(m=R('creatures you control (?:get ([+-]\\d+)/([+-]\\d+))?(?: and )?(?:gain ([^.]*?))? ?until end of turn'))return m[3]&&!kws(m[3]).length?null:[{a:'team',p:+(m[1]||0),t:+(m[2]||0),k:m[3]?kws(m[3]):[]}];
  if(m=R('(?:'+T+') gains ([^.]*?) until end of turn')){const g=kws(m[2]),f=tgt(m[1]);return g.length&&f?[{a:'pump',p:0,t:0,k:g,f}]:null}
  if(m=R('(?:you )?draws? (\\w+) cards?(?:,? (?:and|then) (?:you )?(.+))?')){const r=m[2]?sentence(m[2],ctx):[];return NUM[m[1].toLowerCase()]||m[1]==='X'?r&&[{a:'draw',x:num(m[1])},...r]:null}
  if(m=R('target player draws (\\w+) cards?'))return NUM[m[1]]||m[1]==='X'?[{a:'draw',x:num(m[1])}]:null;
  if(m=R('(?:you )?gain (\\d+|X) life(?: and (.+))?')){const r=m[2]?sentence(m[2],ctx):[];return r&&[{a:'life',n:1,x:num(m[1]),who:'you'},...r]}
  if(m=R('target player gains (\\d+) life'))return[{a:'life',n:1,x:+m[1],who:'you'}];
  if(m=R('(you|target player|target opponent|each opponent|that player|each player|defending player) loses? (\\d+|X) life(?:,? and (.+))?')){const r=m[3]?sentence(m[3],ctx):[];return r&&[{a:'life',n:-1,x:num(m[2]),who:/^you/i.test(m[1])?'you':/each player/i.test(m[1])?'all':'opp'},...r]}
  if(m=R('(target player|target opponent|each opponent|that player|defending player) discards (\\w+) cards?(?: at random)?'))return NUM[m[2]]?[{a:'disc',x:num(m[2]),rnd:/at random/.test(s)?1:0}]:null;
  if(m=R('discard (\\w+) cards?'))return NUM[m[1]]?[{a:'loot',x:num(m[1])}]:null;
  if(m=R('create (\\w+) (?:tapped )?(\\d+)/(\\d+) ([^.]*?)creature tokens?(?: with ([^.]*?))?(?: named [^.]*)?(?: and (.+))?')){if(!NUM[m[1].toLowerCase()]||/that's|equal|attacking/.test(s))return null;const g=m[5]?kws(m[5]):[];if(m[5]&&!g.length)return null;const w=m[4].split(' ').filter(q=>/^[A-Z]/.test(q)).join(' ')||'Creature',c=Object.keys(COL).filter(q=>m[4].includes(q)).map(q=>COL[q]).join('')||'C',r=m[6]?sentence(m[6],ctx):[];return r&&[{a:'token',x:num(m[1]),k:{n:w,t:(/artifact/.test(m[4])?'Token Artifact Creature — ':'Token Creature — ')+w,x:g.map(q=>q[0].toUpperCase()+q.slice(1)).join(', '),m:'',c,p:m[2]+'/'+m[3],v:0}},...r]}
  if(m=R('put (\\w+) \\+1/\\+1 counters? on '+T)){const x=m[2];if(!NUM[m[1].toLowerCase()])return null;if(/^each creature you control$/i.test(x))return[{a:'teamct',x:num(m[1])}];const f=tgt(x);return f&&[{a:'ct',x:num(m[1]),f}]}
  if(m=R('(tap|untap) target ([^.]*creature[^.]*)')){const f=what(m[2]);return f&&[{a:/^tap/i.test(m[1])?'tap':'untap',f}]}
  if(m=R('target creature (?:you don\'t control )?can\'t block this turn')||R('up to one target creature can\'t block this turn'))return[{a:'nobl',f:{w:'creature'}}];
  if(m=R('search your library for (?:a|up to (two)) basic land cards?,(?: reveal (?:it|them|that card),)? (?:and )?put (?:it|them|that card) (?:onto the battlefield( tapped)?|into your hand)(?:,? then shuffle)?'))return[{a:'ramp',x:m[1]?2:1,bf:/battlefield/.test(s),tp:!!m[2]}];
  if(m=R('counter target ((?:noncreature|creature|artifact|instant or sorcery) )?spell'))return[{a:'counter',f:(m[1]||'').trim()}];
  if(m=R('(?:target player|target opponent|each opponent|that player|defending player) sacrifices a creature(?: of their choice)?'))return[{a:'edict'}];
  if(m=R('(target player|target opponent|each opponent|that player|defending player|you) mills? (\\w+) cards?'))return NUM[m[2]]?[{a:'mill',x:num(m[2]),who:/^you/i.test(m[1])?'you':'opp'}]:null;
  if(m=R('target player draws (\\w+) cards? and loses (\\d+) life'))return NUM[m[1]]?[{a:'draw',x:num(m[1])},{a:'life',n:-1,x:+m[2],who:'you'}]:null;
  if(m=R('sacrifice (?:~|it)'))return[{a:'sac'}];
  if((m=s.split(/,? and (?=you gain|you draw|you lose|draw|create|target opponent|each opponent|~ deals|it deals|gain )/)).length>1){const o=[];for(const x of m){const r=sentence(x,ctx);if(!r)return null;o.push(...r)}return o}
  return null}
function effects(txt){const ops=[];let miss=0;for(const s of txt.split(/(?<=\.)\s+/)){const r=sentence(s);if(r)ops.push(...r);else miss++}return{ops,miss}}
/* "Other Goblins you control get +1/+1 and have haste" */
function lord(s){const m=/^(Other |All )?(.*?)(?: you control)? (?:get ([+-]\d+)\/([+-]\d+))?(?:(?:,| and)? ?have ([^."]*))?\.?$/.exec(s);if(!m||!(m[3]||m[5])||/as long as|for each|during|until/.test(s))return null;const all=!/ you control/.test(s)&&!/opponent/.test(s);let w=m[2].trim();if(!/creatures?$/i.test(w)&&!/^[A-Z][a-z]+s$|^Elves$|^Merfolk$|^[A-Z]\w+ creatures$/.test(w))return null;
  const o={p:+(m[3]||0),t:+(m[4]||0),k:m[5]?kws(m[5]):[],oth:/^Other/.test(m[1]||''),all};if(m[5]&&!o.k.length&&!m[3])return null;const f=[];for(const q of w.replace(/\bcreatures?\b/i,'').split(/\s+/).filter(Boolean)){const l=q.toLowerCase();if(COL[l])f.push(['c',COL[l]]);else if(l==='token')f.push(['tk']);else if(/^non(white|blue|black|red|green)$/.test(l))f.push(['nc',COL[l.slice(3)]]);else if(/^non|^premium/.test(l)||l==='attacking')return null;else if(/^[A-Z]/.test(q))f.push(['s',q==='Elves'?'Elf':q==='Dwarves'?'Dwarf':q==='Wolves'?'Wolf':q==='Merfolk'?q:q.replace(/ies$/,'y').replace(/s$/,'')]);else return null}o.f=f;return o}
const memo=new Map;
/* everything the engine knows about a card */
function read(n){let r=memo.get(n);if(r)return r;r={kw:[],on:{},lords:[],rest:[],mana:null,ops:[],miss:0,prot:[]};const L=clean(n);
  const spell=isS(n);let modes=null;
  for(let s of L){let m;
    if(m=/protection from ([^.]*)/i.exec(s)){for(const c in COL)if(m[1].toLowerCase().includes(c))r.prot.push(COL[c]);if(/^protection from[^.]*$/i.test(s))continue}
    if(/^choose one/i.test(s)){modes=[];continue}
    if(modes&&/^•/.test(s)){const e=effects(s.replace(/^• */,'').replace(/^[A-Z][\w ']+ — /,''));e.ops.forEach(o=>{if(o.f?.self)o.f={same:1}});modes.push(e.miss?null:e.ops);continue}
    if(m=/^Madness(?:—Pay six \{C\}| ((?:\{[^}]+\})+))/.exec(s)){r.mad=m[1]||'{C}'.repeat(6);continue}
    if(/protection from spells/i.test(s))r.psp=1;
    if(SKIP.test(s)&&!/^(protection)/i.test(s))continue;
    if(!spell){
      const parts=s.replace(/\.$/,'').split(/[,;] */);if(parts.every(p=>KW.includes(p.trim().toLowerCase())||/^protection from/i.test(p))){r.kw.push(...parts.map(p=>p.trim().toLowerCase()).filter(p=>KW.includes(p)));continue}
      if(m=/^\{T\}(, pay 1 life)?: Add (.*)$/.exec(s)){const x=m[2],a=/any (?:one )?color|of any/.test(x)?[...'WUBRG']:[...x.matchAll(/\{([WUBRGC])\}/g)].map(q=>q[1]);if(a.length){r.mana??={c:[],x:1};r.mana.c.push(...a);if(!/ or |any/.test(x)&&a.length>1)r.mana.x=Math.max(r.mana.x,a.length)}else r.rest.push(s);continue}
      if(/^~ enters tapped\.?$/.test(s)){r.etap=1;continue}if(/^~ can't be blocked\.?$/.test(s)){r.kw.push('unblockable');continue}if(/^~ can't block\.?$/.test(s)){r.nob=1;continue}if(/^~ attacks each (combat|turn) if able\.?$/.test(s)){r.must=1;continue}if(/^~ can't attack( or block)?\.?$/.test(s)){r.kw.push('defender');if(/block/.test(s))r.nob=1;continue}
      if(m=/^~ enters with (\w+) \+1\/\+1 counters? on it\.?$/.exec(s)){if(NUM[m[1]]){r.ect=num(m[1]);continue}}
      if(/^Enchant creature( you control)?$/i.test(s)){r.aura=1;continue}
      if(m=/^(?:Enchanted|Equipped) creature (?:gets ([+-]\d+)\/([+-]\d+))?(?:,? ?(?:and )?has ([^."]*))?(?: and can't (attack or block|block|attack))?\.?$/.exec(s)){if((m[1]||m[3]&&kws(m[3]).length)&&!/as long as/.test(s)){(r.att??={p:0,t:0,k:[]}).p+=+(m[1]||0);r.att.t+=+(m[2]||0);if(m[3])r.att.k.push(...kws(m[3]));if(m[4])r.att.no=m[4];continue}}
      if(m=/^Enchanted creature can't (attack or block|block|attack)/.exec(s)){(r.att??={p:0,t:0,k:[]}).no=m[1];continue}
      if(/^Enchanted creature doesn't untap/.test(s)){(r.att??={p:0,t:0,k:[]}).frz=1;continue}
      if(m=/^Equip (\{.*\})/.exec(s)){r.eq=m[1];continue}if(/^Equip/.test(s)){r.rest.push(s);continue}
      if(m=/^(When|Whenever) ~ (enters|dies|attacks|enters or attacks|enters or dies|deals combat damage to a player|deals damage to a player|enters or deals combat damage to a player), (.*)$/.exec(s)){const e=effects(m[3]);if(!e.miss&&e.ops.length){for(const v of m[2].split(' or '))(r.on[/enters/.test(v)?'enter':/dies/.test(v)?'die':/attacks/.test(v)?'attack':'hit']??=[]).push(...e.ops);continue}r.rest.push(s);continue}
      if(/^Whenever ~ deals (combat )?damage to a creature, destroy that creature\.?/.test(s)){r.kw.push('deathtouch');continue}
      if(/if you didn't cast it from your hand, you lose the game/.test(s)){r.cost1=1;continue}
      if(/^~ doesn't untap during your untap step\.?$/.test(s)){r.stay=1;continue}
      if(m=/^When (?:you cast ~|~ leaves the battlefield), (.*)$/.exec(s)){const e=effects(m[1]);if(!e.miss&&e.ops.length){(r.on[/^When you/.test(s)?'cast':'leave']??=[]).push(...e.ops);continue}r.rest.push(s);continue}
      if(m=/^((?:\{[^}]+\})*),? ?Discard a card: ([^.]*\.?)(?: Activate only once each turn\.?)?$/.exec(s)){const e=effects(m[2]);r.out={m:m[1],ops:e.miss?[]:e.ops,one:/once each/.test(s)?1:0};continue}
      if(m=/^((?:\{[^T}]+\})+)(, \{T\})?(, Sacrifice ~)?(?:, Pay (\d+) life)?: (.*)$/.exec(s)){const e=effects(m[5]);if(!e.miss&&e.ops.length===1&&e.ops[0].a==='raise'&&e.ops[0].to==='bf'){r.nec={m:m[1],tap:!!m[2],sac:!!m[3],life:+m[4]||0,op:{...e.ops[0],nm:/Nightmare/.test(m[5])?1:0}};continue}}
      if(m=/^At the beginning of your upkeep, sacrifice ~ unless you pay ((?:\{[^}]+\})+)\.?$/.exec(s)){r.upk=m[1];continue}
      if(m=/^At the beginning of (?:your|each) (upkeep|end step), (.*)$/.exec(s)){const e=effects(m[2]);if(!e.miss&&e.ops.length&&/upkeep/.test(m[1])&&!/^At the beginning of each/.test(s)){(r.on.upkeep??=[]).push(...e.ops);continue}r.rest.push(s);continue}
      if(m=/^((?:\{[^}]+\})+): ~ gets \+(\d+)\/\+(\d+) until end of turn\.?$/.exec(s)){r.fire={m:m[1],p:+m[2],t:+m[3]};continue}
      if(m=/^((?:\{[^}]+\})*),? ?\{T\}: ~ deals (\d+) damage to (any target|target creature)\.?$/.exec(s)){r.ping={m:m[1],x:+m[2],f:/any/.test(m[3])?{w:'any'}:{w:'creature'}};continue}
      if(m=/^~(?:'s power and toughness are each equal to| gets \+(\d+)\/\+(\d+) for each) (?:the number of )?(.*?)\.?$/.exec(s)){const c=count(m[3]);if(c){r.grow={p:m[1]==null?1:+m[1],t:m[2]==null?1:+m[2],c};continue}}
      const l=lord(s);if(l){r.lords.push(l);continue}
      r.rest.push(s)}
    else{const e=effects(s);const it=o=>{if(o.f?.self)o.f={same:1};o.l?.flat().forEach(it)};e.ops.forEach(it);r.ops.push(...e.ops);if(e.miss){r.miss+=e.miss;r.rest.push(s)}}}
  if(modes){const g=modes.filter(Boolean);if(g.length)r.ops.push({a:'mode',l:g});else r.miss++}
  if(isL(n)&&!r.mana){const c=[...'WUBRG'].filter((q,i)=>new RegExp(['Plains','Island','Swamp','Mountain','Forest'][i]).test(n.t));if(c.length)r.mana={c,x:1}}
  memo.set(n,r);return r}
function count(s){const t=s.toLowerCase();let m;if(/^creatures? you control$/.test(t))return{z:'bf',f:n=>isC(n)};if(/^lands? you control$/.test(t))return{z:'bf',f:n=>isL(n)};if(/^artifacts? you control$/.test(t))return{z:'bf',f:n=>/Artifact/.test(n.t)};if(/^cards? in your hand$/.test(t))return{z:'hand',f:()=>1};if(/^creature cards? in your graveyard$/.test(t))return{z:'gy',f:isC};if(/^creature cards? in all graveyards$/.test(t))return{z:'gy',f:isC,all:1};if(m=/^(?:other )?([A-Z]\w+?)s? you control$/.exec(s)){const w=m[1];return{z:'bf',f:n=>new RegExp('\\b'+w).test(n.t),oth:/^other/.test(s)}}return null}
const BAD=/additional cost|unless you|cumulative upkeep|skip your|you lose the game|sacrifice (a|an|two|three|it|~|another)|doesn't untap during your|opponent gains control|gains control of ~|return (a|an|~|another) .*to (its|their) owner|can't attack unless|can't attack if|~ can't attack|deals? \d+ damage to you|you lose \d+|discard (a|your|two)|at the beginning of your (upkeep|end step), .*(sacrifice|pay)|echo|enters with .*fading|vanishing|champion|devour|as ~ enters, (sacrifice|discard|pay)|exile (a|two|three|the top)/i;
const tok=(n)=>/Token/.test(n.t);

root.mcaGame=(inf,opt={})=>{const rnd=opt.rnd||Math.random;
const pick=a=>a[rnd()*a.length|0],mix=a=>{for(let i=a.length-1;i>0;i--){const j=rnd()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
const R=c=>read(inf(c)),nm=c=>inf(c).n.split(' // ')[0],isCr=c=>isC(inf(c)),isLd=c=>isL(inf(c))&&!isCr(c),id=P=>'c'+(P.n=(P.n||1000)+1);
const find=(P,u)=>{for(let k=0;k<2;k++)for(const z of['bf','hand','gy','ex','lib','cmd']){const j=(P.s[k][z]||[]).findIndex(c=>c.u===u);if(j>=0)return{k,z,j,c:P.s[k][z][j]}}return null};
const log=(P,t)=>{(P.log??=[]).push(t);if(P.log.length>60)P.log.shift()};
/* can the computer use this card? 2 fully, 1 without some of its text, 0 not at all */
const bad=r=>r.rest.some(s=>!/^(\{|Sacrifice|Discard|Pay|Tap |Remove|Exile)[^".]*: /.test(s)&&BAD.test(s.replace(/"[^"]*"/g,'')));
function knows(n){const r=read(n),t=front(n);if(isL(n))return 2;if(/\{X\}/.test(n.m)&&!r.ops.some(o=>o.x==='X'))return 0;if(isS(n)){if(BAD.test(clean(n).join(' ').replace(/and you lose \d+ life/i,''))||r.miss||!r.ops.length||r.ops.every(o=>o.a==='none'))return 0;if(r.ops.some(o=>o.f?.cmb)||/\{X\}/.test(n.m)!==JSON.stringify(r.ops).includes('"X"'))return 0;if(r.ops.some(o=>o.a==='swords'||o.f?.same)&&!r.ops.some(o=>['kill','exile','dmg','pump','ct','raise','untap'].includes(o.a)))return 0;return 2}
  if(isC(n)){if(!/^[\d*+-]+\/[\d*+-]+$/.test(n.p||'')||(/\*/.test(n.p)&&!r.grow))return 0;if(bad(r))return 0;return r.rest.length?1:2}
  if(r.aura&&r.att)return r.rest.length?(r.rest.some(s=>BAD.test(s))?0:1):2;if(r.eq&&r.att)return r.rest.length?1:2;if(/Planeswalker|Aura/.test(t))return 0;if((r.lords.length||r.mana||r.on.enter||r.on.upkeep)&&!bad(r))return r.rest.length?1:2;if(r.out?.ops.length&&!bad(r))return 1;return 0}
const base=c=>{const m=/^([\d*+-]+)\/([\d*+-]+)$/.exec(inf(c).p||'');const f=s=>{const q=/(-?\d+)/.exec(s);return q?+q[1]:0};return m?[f(m[1]),f(m[2])]:[0,0]};
/* power, toughness and abilities as they are now */
function stat(P,c){const n=inf(c),r=read(n),k0=P.s[0].bf.includes(c)?0:1;let[p,t]=base(c);const k=new Set(r.kw),o={no:'',nob:r.nob,frz:0};p+=(c.ct||0)+(c.tb?.[0]||0);t+=(c.ct||0)+(c.tb?.[1]||0);for(const q of c.tb?.[2]||[])k.add(q);
  if(r.grow){const g=r.grow.c,l=(g.all?P.s:[P.s[k0]]).reduce((a,s)=>a+s[g.z].filter(x=>g.f(inf(x))&&!(g.oth&&x===c)).length,0);p+=r.grow.p*l;t+=r.grow.t*l}
  for(let s=0;s<2;s++)for(const x of P.s[s].bf){if(x.at===c.u){const a=R(x).att;if(a){p+=a.p;t+=a.t;a.k.forEach(q=>k.add(q));if(a.no)o.no+=a.no;if(a.frz)o.frz=1}continue}
    const l=R(x).lords;if(l.length)for(const b of l){if(!b.all&&s!==k0||b.oth&&x===c)continue;if(b.f.every(([a,v])=>a==='c'?(n.c||'').includes(v):a==='nc'?!(n.c||'').includes(v):a==='tk'?!!c.k:v==='Nightmare'&&c.nm||new RegExp('\\b'+v+'\\b').test(n.t)||/changeling/i.test(n.x))){p+=b.p;t+=b.t;b.k.forEach(q=>k.add(q))}}}
  o.p=p;o.t=t;o.k=k;o.col=n.c||'';o.prot=r.prot;return o}
const worth=(P,c)=>{if(!isCr(c))return isLd(c)?1.5:2+(inf(c).v||0)*.5;const s=stat(P,c);let v=Math.max(0,s.p)*1.1+Math.max(0,s.t)*.8+.6;for(const[q,w]of[['flying',1.4],['double strike',2],['first strike',.7],['deathtouch',1.3],['lifelink',1.1],['trample',.5],['hexproof',.6],['indestructible',2.2],['menace',.6],['unblockable',1.3],['defender',-1.2]])if(s.k.has(q))v+=w;if(/attack/.test(s.no))v*=.25;if(R(c).mana)v+=1;v+=R(c).lords.length*2;v+=(R(c).ping?1.6:0)+Math.min(1.5,(R(c).rest.length)*.4);return v};
/* mana */
const cost=m=>{const o={g:0,c:[],x:0};for(const[,q]of(m||'').split(' // ')[0].matchAll(/\{([^}]+)\}/g)){if(/^\d+$/.test(q))o.g+=+q;else if(q==='X')o.x++;else{const c=[...q.replace(/[^WUBRGC]/g,'')];if(/^2\//.test(q)||!c.length)o.g+=c.length?2:0;else o.c.push(c)}}return o};
const sources=(P,k)=>P.s[k].bf.filter(c=>!c.tp&&R(c).mana&&!(isCr(c)&&c.sk&&!stat(P,c).k.has('haste'))).map(c=>({c,m:R(c).mana}));
function pay(P,k,m,x=0){const q=cost(m),src=sources(P,k),use=[],free=new Set(src);const cs=[...q.c].sort((a,b)=>src.filter(s=>a.some(c=>s.m.c.includes(c))).length-src.filter(s=>b.some(c=>s.m.c.includes(c))).length);let extra=0;
  const pool=[];for(const w of cs){const p=pool.find(p=>p.n>0&&w.some(c=>p.c.includes(c)));if(p){p.n--;extra--;continue}const l=[...free].filter(s=>w.some(c=>s.m.c.includes(c))).sort((a,b)=>new Set(a.m.c).size-new Set(b.m.c).size||isCr(a.c)-isCr(b.c)||(w.length===1&&w[0]==='C'?b.m.x-a.m.x:0));if(!l.length)return null;free.delete(l[0]);use.push(l[0].c);if(l[0].m.x>1){pool.push({c:l[0].m.c,n:l[0].m.x-1});extra+=l[0].m.x-1}}
  let g=q.g+q.x*x-extra;const stay=s=>R(s.c).stay?1:0;for(const s of[...free].sort((a,b)=>stay(a)-stay(b)||new Set(a.m.c).size-new Set(b.m.c).size||isCr(a.c)-isCr(b.c)||b.m.x-a.m.x)){if(g<=0)break;use.push(s.c);g-=s.m.x}return g>0?null:use}
const spend=(P,k,m,x)=>{const u=pay(P,k,m,x);if(!u)return false;u.forEach(c=>c.tp=1);return true};
const maxX=(P,k,m)=>{let x=0;while(pay(P,k,m,x+1)&&x<20)x++;return x};
/* moving cards */
function leave(P,c,to){const w=find(P,c.u);if(!w)return;if(w.z==='bf')fire(P,'leave',w.k,c);P.s[w.k][w.z].splice(w.j,1);if(w.z==='bf')for(const s of P.s)for(const x of s.bf)if(x.at===c.u)delete x.at;if(P.cb){P.cb.at=P.cb.at.filter(u=>u!==c.u);delete P.cb.bl[c.u];for(const a in P.cb.bl)P.cb.bl[a]=P.cb.bl[a].filter(u=>u!==c.u)}if(c.k)return;const n={u:c.u,i:c.i,o:c.o};if(to==='top')P.s[c.o].lib.unshift(n);else P.s[c.o][to].push(n)}
function enter(P,k,c){const r=R(c),x={u:c.u,i:c.i,o:c.o,sk:1,w:P.t};if(c.k)x.k=c.k;if(r.etap)x.tp=1;if(r.ect)x.ct=r.ect;P.s[k].bf.push(x);fire(P,'enter',k,x);return x}
function fire(P,ev,k,c){const o=R(c).on[ev];if(o)(P.q??=[]).push(...o.map(op=>({op,k,src:c.u,n:nm(c)})));return!!o}
function draw(P,k,x){const s=P.s[k];for(let i=0;i<x;i++){if(!s.lib.length){s.out=1;log(P,`${s.n} ${s.ai?'has':'have'} no cards left to draw.`);break}if(s.ai)sift(P,k);s.hand.push(s.lib.shift())}}
/* the computer puts cards that it cannot use under its library */
function sift(P,k){const s=P.s[k];let g=Math.min(12,s.lib.length);while(g--&&!knows(inf(s.lib[0])))s.lib.push(s.lib.shift())}
function die(P,c,how){const w=find(P,c.u);if(!w||w.z!=='bf')return;const k=w.k;log(P,`${nm(c)} ${how||'dies'}.`);const on=isCr(c)&&R(c).on.die;leave(P,c,'gy');if(on)(P.q??=[]).push(...on.map(op=>({op,k,src:c.u,n:nm(c)})));else if(!P.s[k].ai&&isCr(c)&&!c.k){const t=R(c).rest.find(s=>/^When(ever)? ~ dies/.test(s));if(t)log(P,`Remember ${nm(c)}: ${t.replace(/~/g,'it')}`)}}
/* creatures without toughness, and players without life */
function check(P){for(let g=0;g<20;g++){const d=P.s.flatMap(s=>s.bf).filter(c=>{if(!isCr(c))return false;const s=stat(P,c);return s.t<=0||((c.dm||0)>=s.t||c.dt&&c.dm>0)&&!s.k.has('indestructible')});const a=P.s.flatMap(s=>s.bf).filter(c=>/Aura/.test(inf(c).t)&&c.at&&!find(P,c.at)||R(c).aura&&P.auras&&!c.at&&!P.q?.some(e=>e.op.a==='attach'&&e.src===c.u));if(!d.length&&!a.length)break;d.forEach(c=>die(P,c));a.forEach(c=>leave(P,c,'gy'))}
  const l=P.s.map(s=>s.life<=0||s.out);if(!P.over&&(l[0]||l[1]))P.over=l[0]&&l[1]?'draw':l[0]?1:0}
/* targets */
const shield=(P,k,c)=>{const q=stat(P,c),w=find(P,c.u);return q.k.has('shroud')||q.k.has('hexproof')&&w.k!==k};
function fits(P,f,k,c,src){const w=P.s[0].bf.includes(c)?0:1,n=inf(c);if(f.mine===1&&w!==k||f.mine===0&&w===k)return false;if(shield(P,k,c))return false;const s=src&&inf(src).c||'';
  if(f.w==='creature'||f.w==='any'){if(!isCr(c))return false}else if(f.w==='perm'){if(isLd(c))return false}else if(f.w==='art'){if(!/Artifact/.test(n.t))return false}else if(f.w==='ench'){if(!/Enchantment/.test(n.t))return false}else if(f.w==='artench'){if(!/Artifact|Enchantment/.test(n.t))return false}else if(f.w==='land'){if(!isL(n))return false}else return false;
  if(src&&R(c).psp&&(isS(inf(src))||src.sk||P.s.every(s=>!s.bf.includes(src))))return false;if(isCr(c)){const q=stat(P,c);if(q.prot.some(x=>s.includes(x)))return false;if(f.fly===1&&!q.k.has('flying')||f.fly===0&&q.k.has('flying'))return false;if(f.pw&&(f.pw[1]==='less'?q.p>f.pw[0]:q.p<f.pw[0]))return false;if(f.tn&&(f.tn[1]==='less'?q.t>f.tn[0]:q.t<f.tn[0]))return false}
  if(f.no?.some(x=>(n.c||'').includes(x))||f.is&&!f.is.some(x=>(n.c||'').includes(x))||f.nart&&/Artifact/.test(n.t)||f.tap&&!c.tp||f.unt&&c.tp||f.mv!=null&&(n.v||0)>f.mv)return false;if(f.cmb&&!(P.cb&&(P.cb.at.includes(c.u)||Object.values(P.cb.bl).flat().includes(c.u))))return false;return true}
const needs=op=>op.f&&op.f.w&&!['mass'].includes(op.a)||['raise','mode','drop','sacr','dsac','mad'].includes(op.a);
/* legal targets: {u} a card, {pl} a player, {m} a mode */
function legal(P,op,k,src){if(op.a==='mode')return op.l.map((_,m)=>({m}));if(op.a==='drop')return P.s[k].hand.map(c=>({u:c.u}));if(op.a==='sacr')return P.s[k].bf.filter(isCr).map(c=>({u:c.u}));if(op.a==='dsac')return P.s[k].hand.filter(c=>isC(inf(c))).map(c=>({u:c.u}));if(op.a==='mad')return src&&pay(P,k,R(src).mad)?[{u:src.u}]:[];if(op.a==='raise')return(op.any?P.s.flatMap(s=>s.gy):P.s[k].gy).filter(c=>isC(inf(c))&&c.u!==src?.u).map(c=>({u:c.u}));const o=P.s.flatMap(s=>s.bf).filter(c=>fits(P,op.f,k,c,src)).map(c=>({u:c.u}));if(op.f.w==='any'||op.f.w==='player')o.push({pl:1-k},{pl:k});return o}
const X=(op,e)=>op.x==='X'?e.x||0:op.x;
/* what the computer aims at; g = how good that is */
function aim(P,op,k,e){let b=null;const src=e.src&&find(P,e.src)?.c||e.c;const put=(t,g)=>{if(!b||g>b.g)b={t,g}};
  if(op.a==='mode'){op.l.forEach((l,m)=>{const g=l.reduce((a,o)=>a+gain(P,o,k,e),0);put({m},g)});return b}
  if(op.a==='mad'){const l=legal(P,op,k,src);return l.length?{t:l[0],g:5}:null}
  if(op.a==='dsac'){for(const t of legal(P,op,k,src)){const c=find(P,t.u).c;put(t,back(c)>=7?20:9-keep(P,k,c))}return b}
  if(op.a==='drop'){for(const t of legal(P,op,k,src))put(t,99-keep(P,k,find(P,t.u).c));return b}
  for(const t of legal(P,op,k,src)){if(t.pl!=null){if(op.a==='dmg'){const x=X(op,e);put(t,t.pl===k?-9:x>=P.s[t.pl].life?60:x*(P.s[t.pl].life<=10?.75:.45))}continue}
    const w=find(P,t.u),c=w.c,mine=w.k===k,v=worth(P,c);let g=0;
    if(op.a==='kill'||op.a==='exile'){const s=isCr(c)&&stat(P,c);g=s&&op.a==='kill'&&s.k.has('indestructible')?-1:v+(isCr(c)?0:-.5)}else if(op.a==='bounce')g=c.k?v:v*.45;else if(op.a==='dmg'){const s=stat(P,c),x=X(op,e);g=x>=s.t-(c.dm||0)&&!s.k.has('indestructible')?v+.2:-.5}
    else if(op.a==='pump'){if(op.t<0||op.p<0){const s=stat(P,c);g=s.t-(c.dm||0)+op.t<=0?v:-.2}else{put(t,mine&&!c.tp&&!c.sk?.3+op.p*.35:-1);continue}}else if(op.a==='ct'){put(t,mine?v*.1+1.5*op.x:-3);continue}else if(op.a==='tap'){put(t,mine?-1:c.tp?0:v*.35);continue}else if(op.a==='nobl'){put(t,mine?-1:c.tp?0:v*.3);continue}else if(op.a==='untap'){put(t,mine?.2:-1);continue}else if(op.a==='sacr'){put(t,99-v);continue}else if(op.a==='raise'){put(t,op.to==='bf'?back(c):1.5+(inf(c).v||0)*.2);continue}else g=.1;
    put(t,mine?-g:g)}
  return b}
/* rough value of an effect for player k */
function gain(P,op,k,e={}){const me=P.s[k],yo=P.s[1-k],x=X(op,e);if(needs(op)){const a=aim(P,op,k,e);return a?a.g:-4}
  switch(op.a){case'steal':return yo.bf.filter(isCr).reduce((a,c)=>a+worth(P,c),0);case'sacall':return 0;case'bury':{const l=me.lib.filter(c=>!op.w||isC(inf(c))),g=big(l)-Math.max(1,big(me.gy));return g<=2||!me.rz?-3:Math.min(5,g*.35)+(me.hand.some(raiser)?2.5:0)}case'tutor':return 2.4;case'lose':return 60;case'draw':return Math.min(x,me.lib.length>8?9:0)*1.7;case'life':{const u=op.who==='you',o=op.who==='opp',l=op.n*x;if(op.who==='all')return me.life<=x?-50:yo.life<=x?50:(yo.life<me.life?.6:-.6);return u?(l<0?(me.life+l<=0?-60:me.life<6?l*.8:l*.25):l*(me.life<8?.45:.2)):(l<0?(yo.life+l<=0?60:-l*.55):-1)}
    case'disc':return Math.min(x,yo.hand.length)*1.6;case'loot':return-.4*x;case'edict':{const l=yo.bf.filter(isCr).map(c=>worth(P,c));return l.length?Math.min(...l)-.3:-3}case'mill':return op.who==='opp'?(yo.lib.length<=x?20:.05*x):-.1;case'token':return x*(1+(+op.k.p.split('/')[0]||0)*1.1+(+op.k.p.split('/')[1]||0)*.6);case'ramp':return me.bf.filter(isLd).length<6?2.6:.6;
    case'team':{const a=me.bf.filter(c=>isCr(c)&&!c.sk&&!c.tp).length;return a<3?-.5:a*(op.p*.7+op.k.length*.4)}case'teamct':return me.bf.filter(isCr).length*1.4*x;
    case'wipe':case'mass':case'massb':{const lose=c=>{if(!isCr(c))return 0;const s=stat(P,c);if(op.a==='wipe')return s.k.has('indestructible')&&!op.ex?0:worth(P,c);if(op.f&&!fitsMass(P,op.f,c,k))return 0;const d=op.a==='mass'?x:-op.t;return s.t-(c.dm||0)<=d?worth(P,c):0};return yo.bf.reduce((a,c)=>a+lose(c),0)-me.bf.reduce((a,c)=>a+lose(c),0)-2}
    case'pump':case'ct':return .8+(op.p||op.x||0)*.4;case'swords':return-.3;case'sac':return-1.5;default:return 0}}
const fitsMass=(P,f,c,k)=>{const q=stat(P,c),w=P.s[0].bf.includes(c)?0:1;return!(f.mine===0&&w===k||f.mine===1&&w!==k)&&!(f.fly===1&&!q.k.has('flying')||f.fly===0&&q.k.has('flying'))&&!(f.no?.some(x=>inf(c).c.includes(x)))&&!(f.is&&!f.is.some(x=>inf(c).c.includes(x)))};
const toss=(P,k,c)=>{const md=R(c).mad;const h=P.s[k].hand,j=h.findIndex(x=>x.u===c.u);if(j<0)return;const d=h.splice(j,1)[0];P.s[d.o].gy.push({u:d.u,i:d.i,o:d.o});log(P,`${P.s[k].n} ${P.s[k].ai?'discards':'discard'} ${nm(d)}.`);if(md&&pay(P,k,md)&&(!P.s[k].ai||knows(inf(d))))(P.q??=[]).unshift({op:{a:'mad'},k,src:d.u,n:nm(d),m:md})};
/* how good it is to bring a creature back from the graveyard */
const back=c=>{const n=inf(c),r=R(c);return!isC(n)?-9:r.cost1?-50:!knows(n)?-5:(n.v||0)*1.1+1},big=l=>l.reduce((a,c)=>Math.max(a,back(c)),-9),raiser=c=>knows(inf(c))&&R(c).ops.some(o=>o.a==='raise'&&o.to==='bf');
/* carry out one effect */
function act(P,e,t){const{op,k}=e,me=P.s[k],yo=P.s[1-k],x=X(op,e),by=e.n?e.n+': ':'';const w=t?.u&&find(P,t.u),c=w?.c||(op.f?.self&&find(P,e.src)?.z==='bf'&&find(P,e.src).c)||(op.f?.same&&P.lastT&&find(P,P.lastT)?.z==='bf'&&find(P,P.lastT).c);
  if(t?.u)P.lastT=t.u;const who=op.who==='you'?[k]:op.who==='opp'?[1-k]:[0,1];
  switch(op.a){case'steal':{const l=yo.bf.filter(isCr);for(const b of l){yo.bf.splice(yo.bf.indexOf(b),1);b.sk=1;me.bf.push(b)}log(P,l.length?`${by}${me.n} ${me.ai?'takes':'take'} control of ${l.map(nm).join(', ')}.`:`${by}there are no creatures to take.`);break}
    case'sacall':{const l=me.bf.filter(isCr);l.forEach(b=>die(P,b,'is sacrificed'));break}
    case'nmout':for(const b of P.s.flatMap(s=>s.bf).filter(b=>b.nm||/Nightmare/.test(inf(b).t))){log(P,`${nm(b)} is exiled.`);leave(P,b,'ex')}break;
    case'dsac':if(c)toss(P,k,c);else{const b=find(P,e.src);if(b?.z==='bf')die(P,b.c,'is sacrificed')}break;
    case'mad':if(c&&w.z==='gy'&&spend(P,k,R(c).mad)){P.s[w.k].gy.splice(w.j,1);log(P,`${me.n} ${me.ai?'casts':'cast'} ${nm(c)} for its madness cost.`);cast(P,k,c)}break;
    case'bury':{if(!me.ai){log(P,`${by}open your library and put ${op.x>1?'up to three creature cards':'a card'} into the graveyard.`);break}const l=[...me.lib].filter(b=>isC(inf(b))).sort((p,q)=>back(q)-back(p)),seen=new Set;for(const b of l){if(seen.size>=op.x)break;if(seen.has(b.i)||back(b)<4)continue;seen.add(b.i);me.lib.splice(me.lib.indexOf(b),1);me.gy.push(b);log(P,`${by}${nm(b)} goes from the library to the graveyard.`)}mix(me.lib);break}
    case'lose':P.s[1-k].life=Math.min(0,P.s[1-k].life);log(P,`${by}${P.s[1-k].n} ${P.s[1-k].ai?'loses':'lose'} the game.`);break;
    case'tutor':{const fit=n=>!op.w||op.w.split(' or ').some(w=>w.split(' ').every(q=>new RegExp(q,'i').test(n.t)));if(!me.ai){log(P,`${by}open your library and take ${op.w?'a card of this kind: '+op.w:'the card you want'}.`);break}
      const ln=me.bf.filter(isLd).length+me.hand.filter(b=>isL(inf(b))).length,b=me.lib.filter(b=>fit(inf(b))&&knows(inf(b))).map(b=>{const n=inf(b);return{b,g:isL(n)?(ln<4?9:-1):(n.v||0)<=ln+2?(n.v||0)+(isC(n)?1.5:0)+(R(b).on.hit?.some(o=>o.a==='lose')?4:0)+(raiser(b)&&big(me.gy)>=7&&!me.hand.some(raiser)?15:0)+(R(b).ops[0]?.a==='bury'&&big(me.gy)<7&&me.rz?me.hand.some(raiser)?14:7:0):0}}).sort((p,q)=>q.g-p.g)[0]?.b;if(b){me.lib.splice(me.lib.indexOf(b),1);me.hand.push(b);log(P,`${by}${me.n} takes a card from the library.`)}mix(me.lib);break}
    case'attach':{const a=find(P,e.src);if(c&&a?.z==='bf'){a.c.at=c.u;log(P,`${nm(a.c)} goes on ${nm(c)}.`)}break}case'mode':P.q.unshift(...op.l[t.m].map(o=>({...e,op:o})));break;
    case'draw':draw(P,k,x);log(P,`${by}${me.n} ${me.ai?'draws':'draw'} ${x} ${x===1?'card':'cards'}.`);break;
    case'life':for(const p of who){P.s[p].life+=op.n*x;log(P,`${by}${P.s[p].n} ${P.s[p].ai?(op.n>0?'gains':'loses'):(op.n>0?'gain':'lose')} ${x} life.`)}break;
    case'dmg':if(t?.pl!=null){P.s[t.pl].life-=x;log(P,`${by}${x} damage to ${P.s[t.pl].ai?P.s[t.pl].n:'you'}.`)}else if(c){c.dm=(c.dm||0)+x;log(P,`${by}${x} damage to ${nm(c)}.`)}break;
    case'kill':if(c){e.pw=isCr(c)?stat(P,c).p:0;P.pw=e.pw;P.pwk=w?.k;if(isCr(c)&&stat(P,c).k.has('indestructible'))break;die(P,c,'is destroyed')}break;
    case'exile':if(c){P.pw=isCr(c)?stat(P,c).p:0;P.pwk=w?.k;log(P,`${nm(c)} is exiled.`);leave(P,c,'ex')}break;
    case'swords':if(P.pwk!=null){P.s[P.pwk].life+=P.pw||0}break;
    case'bounce':if(c){log(P,`${nm(c)} goes back to hand.`);leave(P,c,'hand')}break;
    case'raise':if(w){P.s[w.k].gy.splice(w.j,1);log(P,`${nm(c)} comes back from the graveyard.`);if(op.to==='bf'){const b=enter(P,k,c);if(op.nm)b.nm=1;if(R(c).cost1){me.life=Math.min(0,me.life);log(P,`${nm(c)} was not cast from hand: ${me.n} ${me.ai?'loses':'lose'} the game.`)}}else me.hand.push(c)}break;
    case'pump':if(c){c.tb=[(c.tb?.[0]||0)+op.p,(c.tb?.[1]||0)+op.t,[...(c.tb?.[2]||[]),...op.k]];log(P,`${by}${nm(c)} gets ${op.p||op.t||!op.k.length?`${op.p>=0?'+':''}${op.p}/${op.t>=0?'+':''}${op.t}${op.k.length?' and ':''}`:''}${op.k.join(', ')} this turn.`)}break;
    case'ct':if(op.mast&&me.gy.filter(b=>isS(inf(b))).length<3)break;if(c){c.ct=(c.ct||0)+op.x;log(P,`${nm(c)} gets ${op.x} +1/+1 ${op.x===1?'counter':'counters'}.`)}break;
    case'team':case'massb':for(const s of op.a==='team'?[me]:P.s)for(const b of s.bf)if(isCr(b))b.tb=[(b.tb?.[0]||0)+op.p,(b.tb?.[1]||0)+op.t,[...(b.tb?.[2]||[]),...op.k]];log(P,`${by}${op.a==='team'?(me.ai?'all creatures of '+me.n:'your creatures'):'all creatures'} get ${op.p>=0?'+':''}${op.p}/${op.t>=0?'+':''}${op.t} this turn.`);break;
    case'teamct':me.bf.filter(isCr).forEach(b=>b.ct=(b.ct||0)+op.x);break;
    case'mass':for(const s of P.s)for(const b of s.bf)if(isCr(b)&&fitsMass(P,op.f,b,k))b.dm=(b.dm||0)+(op.d==='X'?e.x||0:op.d);log(P,`${by}${op.d==='X'?e.x:op.d} damage to each creature${op.f.fly===0?' without flying':''}.`);break;
    case'wipe':for(const b of P.s.flatMap(s=>s.bf).filter(isCr)){if(op.ex)leave(P,b,'ex');else if(!stat(P,b).k.has('indestructible'))die(P,b,'is destroyed')}break;
    case'disc':if(!yo.hand.length)break;if(op.rnd)for(let i=0;i<x&&yo.hand.length;i++)toss(P,1-k,pick(yo.hand));else P.q.unshift(...Array(Math.min(x,yo.hand.length)).fill({op:{a:'drop'},k:1-k,n:e.n,src:e.src}));break;
    case'loot':P.q.unshift(...Array(Math.min(x,me.hand.length)).fill({op:{a:'drop'},k,n:e.n,src:e.src}));break;
    case'drop':if(c)toss(P,k,c);break;
    case'edict':if(yo.bf.some(isCr))P.q.unshift({op:{a:'sacr'},k:1-k,n:e.n,src:e.src});else log(P,`${by}no creature to sacrifice.`);break;
    case'sacr':if(c)die(P,c,'is sacrificed');break;
    case'mill':{const z=P.s[who[0]],q=z.lib.splice(0,x);z.gy.push(...q);log(P,`${by}${q.length} ${q.length===1?'card':'cards'} go from ${z.ai?'the library of '+z.n:'your library'} to the graveyard.`);break}
    case'untap':if(c)c.tp=0;break;
    case'token':for(let i=0;i<x;i++)me.bf.push({u:id(P),i:0,o:k,k:op.k,sk:1,w:P.t});log(P,`${by}${x} ${op.k.p} ${op.k.n} ${x===1?'token':'tokens'}.`);break;
    case'ramp':for(let i=0;i<op.x;i++){const j=me.lib.findIndex(b=>/^Basic Land/.test(inf(b).t));if(j<0)break;const b=me.lib.splice(j,1)[0];op.bf?me.bf.push({u:b.u,i:b.i,o:b.o,tp:op.tp?1:0,sk:1}):me.hand.push(b);log(P,`${by}${nm(b)} from the library.`)}mix(me.lib);break;
    case'tap':if(c)c.tp=1;break;case'nobl':if(c)c.tb=[c.tb?.[0]||0,c.tb?.[1]||0,[...(c.tb?.[2]||[]),'noblock']];break;
    case'sac':{const b=find(P,e.src);if(b?.z==='bf')die(P,b.c,'is sacrificed')}break}
  check(P)}
/* work through waiting effects. Returns the first one that needs the person to choose a target. */
function run(P){let g=0;while(P.q?.length&&g++<80&&P.over==null){const e=P.q[0];if(!needs(e.op)){P.q.shift();act(P,e);continue}
    if(P.s[e.k].ai){P.q.shift();const a=e.t?{t:e.t,g:9}:aim(P,e.op,e.k,e);const ok=a&&(a.g>0||e.must)&&(a.t.m!=null||a.t.pl!=null||find(P,a.t.u));if(ok)act(P,e,a.t);else if(e.op.a==='dsac')act(P,e,null);continue}
    if(!legal(P,e.op,e.k,find(P,e.src)?.c).length){P.q.shift();if(e.op.a==='dsac'){act(P,e,null);continue}if(e.op.a==='mad')continue;log(P,`${e.n}: there is no target.`);continue}return e}
  return null}
/* playing cards */
const keep=(P,k,c)=>{const n=inf(c),l=P.s[k].bf.filter(isLd).length;if(P.s[k].rz&&isC(n)&&n.v>=l+3&&back(c)>=7)return .1;return isL(n)?(l+P.s[k].hand.filter(x=>isL(inf(x))).length>6?.2:4):knows(n)?2+(n.v<=l+1?2:0)+(n.v||0)*.2:0};
function land(P,k,c){const s=P.s[k];s.hand.splice(s.hand.indexOf(c),1);s.ld=1;return enter(P,k,c)}
/* put a paid card to use: spells queue their effects, others enter */
function cast(P,k,c,o={}){const s=P.s[k],n=inf(c),r=read(n),j=s.hand.findIndex(x=>x.u===c.u);if(j>=0)s.hand.splice(j,1);P.lastT=null;fire(P,'cast',k,c);
  if(isS(n)){s.gy.push({u:c.u,i:c.i,o:c.o});(P.q??=[]).push(...r.ops.map(op=>({op,k,src:c.u,n:nm(c),x:o.x,must:1,t:needs(op)?o.t:undefined})));return}
  const b=enter(P,k,c);if(r.aura){if(o.t?.u)b.at=o.t.u;else(P.q??=[]).unshift({op:{a:'attach',f:{w:'creature'}},k,src:c.u,n:nm(c),must:1})}return b}
/* how much the computer wants to cast a card now, and at what */
function want(P,k,c){const n=inf(c),r=read(n),s=P.s[k],yo=P.s[1-k];if(!knows(n)||isL(n))return null;const x=/\{X\}/.test(n.m)?maxX(P,k,n.m):0;if(/\{X\}/.test(n.m)&&x<2)return null;if(!pay(P,k,n.m,x))return null;const e={k,x,c,n:nm(c)};
  if(isS(n)){if(r.ops[0].a==='counter')return null;let g=0,t=null;for(const op of r.ops){if(needs(op)){const a=aim(P,op,k,e);if(!a)return null;g+=a.g;t??=a.t}else g+=gain(P,op,k,e)}const trick=r.ops.some(o=>o.a==='pump'&&o.p>=0&&o.t>=0);if(trick)return null;return g>1?{c,x,t:r.ops.filter(needs).length===1?t:undefined,g:g-(n.v||0)*.12}:null}
  if(r.upk&&sources(P,k).length<(n.v||0)-1+0&&0)return null;
  if(r.on.enter?.some(o=>o.a==='dsac')&&!s.hand.some(y=>y!==c&&isC(inf(y))))return null;if(raiser(c)&&s.rz){const now=big(s.gy.concat(r.ops.some(o=>o.any)?yo.gy:[]));if(now<5&&big(s.lib)>now+4)return null}
  if(isC(n)){let[p,q]=base(c),g=(r.upk?-1.2:0)+1.6+p*.9+q*.55+r.kw.length*.5+(r.grow?2:0)+r.lords.length*2;for(const op of r.on.enter||[])g+=Math.max(-3,gain(P,op,k,e));for(const op of r.on.cast||[])g+=gain(P,op,k,e);if(r.nec)g+=1.5;if(r.out&&s.rz)g+=1.2;if(r.grow){const z=r.grow.c;if(!(z.all?P.s:[s]).some(a=>a[z.z].some(b=>z.f(inf(b))))&&q===0)return null}if(q<=0&&!r.ect&&!r.grow)return null;return g>.5?{c,x,g:g+.5}:null}
  if(r.aura){const a=r.att,neg=a.no||a.p<0||a.t<0||a.frz;let b=null;for(const y of(neg?yo:s).bf)if(isCr(y)&&!shield(P,k,y)&&!R(y).psp&&!stat(P,y).prot.some(q=>(n.c||'').includes(q))){const st=stat(P,y),v=worth(P,y),g=neg?(a.t<0&&st.t+a.t<=0?v:a.no==='attack or block'||a.frz?(/attack/.test(st.no)?0:v*.85):a.no?v*.5:Math.min(v*.6,-a.p*.8)):(st.k.has('defender')?0:1+a.p*.9+a.t*.4+a.k.length*.7+(st.k.has('flying')?.6:0)-.4);if(!b||g>b.g)b={c,t:{u:y.u},g}}return b&&b.g>1.6?b:null}
  if(r.eq)return s.bf.some(isCr)?{c,g:2.5}:{c,g:1};if(r.lords.length){const m=s.bf.filter(isCr).length;return{c,g:m*1.3+.4}}if(r.mana)return{c,g:s.bf.filter(isLd).length<5?2.4:.6};let g=0;for(const op of r.on.enter||[])g+=gain(P,op,k,e);if(r.on.upkeep)g+=2;if(r.out)g+=1.3;return g>.8?{c,g}:null}
function landPick(P,k){const s=P.s[k],l=s.hand.filter(c=>isL(inf(c)));if(!l.length||s.ld)return null;const have=new Set(s.bf.flatMap(c=>R(c).mana?.c||[])),need={};for(const c of s.hand)if(!isL(inf(c)))for(const w of cost(inf(c).m).c)for(const q of w)need[q]=(need[q]||0)+(have.has(q)?.35:1.5);
  return l.map(c=>{const r=R(c),cs=new Set(r.mana?.c||[]);let g=r.mana?1:0;for(const q of cs)g+=need[q]||0;if(r.etap)g+=s.hand.some(x=>!isL(inf(x))&&(inf(x).v||0)===s.bf.filter(isLd).length+1)?-1.2:.4;return{c,g}}).sort((a,b)=>b.g-a.g)[0].c}
function begin(P,k,first){const s=P.s[k];s.ld=0;for(const c of s.bf){if(!(isCr(c)&&stat(P,c).frz)&&!R(c).stay)c.tp=0;delete c.sk}for(const c of[...s.bf]){const m=R(c).upk;if(m){if(s.ai){if(spend(P,k,m))log(P,`${s.n} pays ${m.replace(/[{}]/g,'')} for ${nm(c)}.`);else die(P,c,'is sacrificed')}else log(P,`${nm(c)}: pay ${m.replace(/[{}]/g,'')} now, or sacrifice it.`)}fire(P,'upkeep',k,c)}if(!first)draw(P,k,1);check(P)}
/* main phase of the computer; stops when nothing useful is left */
const play=(P,k,b)=>{const s=P.s[k];log(P,`${s.n} casts ${nm(b.c)}${b.x?` with X = ${b.x}`:''}${b.t?.u&&find(P,b.t.u)?.z==='bf'?` on ${nm(find(P,b.t.u).c)}`:''}.`);cast(P,k,b.c,{x:b.x,t:b.t});const e=run(P);check(P);return e};
/* cards with which the person could stop a spell */
const answers=(P,k,c)=>{const n=inf(c);return/can't be countered/.test(n.x)?[]:P.s[k].hand.filter(x=>{const o=R(x).ops.find(o=>o.a==='counter'||o.a==='mode'&&o.l.some(l=>l[0]?.a==='counter'));return o&&stops(o,n)&&pay(P,k,inf(x).m)})};
/* pay for an ability that brings a creature back */
const raise=(P,k,c)=>{const s=P.s[k],q=R(c).nec;if(!spend(P,k,q.m))return false;s.life-=q.life;if(q.tap)c.tp=1;(P.q??=[]).push({op:q.op,k,src:c.u,n:nm(c),must:1});log(P,`${s.n} ${s.ai?'uses':'use'} ${nm(c)}.`);if(q.sac)die(P,c,'is sacrificed');return true};
/* a card worth discarding on purpose */
const spare=(P,k,o)=>{const s=P.s[k],q=R(o).out,l=s.bf.filter(isLd).length;const m=s.hand.find(c=>R(c).mad&&knows(inf(c))&&(inf(c).v||0)>l&&pay(P,k,(q.m||'')+R(c).mad));if(m)return m;const b=s.hand.filter(c=>back(c)>=7&&inf(c).v>=l+3).sort((x,y)=>back(y)-back(x))[0];if(b&&back(b)>big(s.gy)+1&&(s.rz||0))return b;return q.ops[0]?.a==='token'&&l>5?s.hand.find(c=>isL(inf(c))):null};
/* returns true when the person has to decide something first; call it again afterwards */
function main(P,k,one){const s=P.s[k];if(run(P))return true;const l=landPick(P,k);if(l){log(P,`${s.n} plays ${nm(l)}.`);land(P,k,l);if(run(P)||one)return true}
  for(let g=0;g<25&&P.over==null;g++){const o=s.hand.map(c=>want(P,k,c)).filter(Boolean);
    /* prefer what uses the mana well */
    const av=sources(P,k).length;const b=o.map(w=>({...w,g:w.g+Math.min(inf(w.c).v||0,av)*.35})).sort((x,y)=>y.g-x.g)[0];
    if(b){spend(P,k,inf(b.c).m,b.x);if(!P.s[1-k].ai&&answers(P,1-k,b.c).length){P.hold={u:b.c.u,x:b.x,t:b.t};return true}P.show=b.c.i;if(play(P,k,b)||one)return true;continue}
    const nc=s.bf.find(c=>{const q=R(c).nec;return q&&!(q.tap&&(c.tp||c.sk))&&s.life>q.life+4&&pay(P,k,q.m)&&big(q.op.any?P.s.flatMap(a=>a.gy):s.gy)>=(q.sac?5.5:4)});if(nc){raise(P,k,nc);if(run(P)||one)return true;continue}
    const ou=s.bf.find(c=>{const q=R(c).out;return q&&c.od!==P.t&&pay(P,k,q.m)&&spare(P,k,c)});if(ou){const c=spare(P,k,ou),q=R(ou).out;ou.od=P.t;spend(P,k,q.m);P.q.push(...q.ops.map(op=>({op,k,src:ou.u,n:nm(ou)})));toss(P,k,c);if(run(P)||one)return true;continue}
    /* equip, ping */
    const eq=s.bf.find(c=>R(c).eq&&R(c).att&&!c.eqd&&pay(P,k,R(c).eq)&&s.bf.some(y=>isCr(y)&&!y.sk&&!y.tp&&y.u!==c.at));if(eq){const y=s.bf.filter(y=>isCr(y)&&!y.sk&&!y.tp&&!stat(P,y).k.has('defender')).sort((a,b)=>worth(P,b)+(stat(P,b).k.has('flying')?3:0)-worth(P,a)-(stat(P,a).k.has('flying')?3:0))[0];eq.eqd=1;if(y&&y.u!==eq.at){spend(P,k,R(eq).eq);eq.at=y.u;log(P,`${s.n} equips ${nm(y)} with ${nm(eq)}.`)}continue}
    break}
  for(const c of s.bf)delete c.eqd;check(P);return false}
const pingAll=(P,k)=>{const s=P.s[k];for(const c of[...s.bf]){const r=R(c);if(!r.ping||c.tp||c.sk&&isCr(c)||!pay(P,k,r.ping.m||''))continue;const op={a:'dmg',x:r.ping.x,f:r.ping.f},a=aim(P,op,k,{src:c.u,x:0});if(a&&a.g>0){spend(P,k,r.ping.m||'');c.tp=1;act(P,{op,k,src:c.u,n:nm(c)},a.t);run(P)}}};
/* combat */
const canAtt=(P,c)=>{if(!isCr(c)||c.tp)return false;const s=stat(P,c);return!(c.sk&&!s.k.has('haste'))&&!s.k.has('defender')&&!/attack/.test(s.no)};
function canBlock(P,b,a){if(!isCr(b)||b.tp)return false;const x=stat(P,a),y=stat(P,b),d=P.s[0].bf.includes(b)?0:1;if(y.nob||/block/.test(y.no)||y.k.has('noblock')||x.k.has('unblockable'))return false;if(x.k.has('flying')&&!y.k.has('flying')&&!y.k.has('reach'))return false;if(x.k.has('shadow')!==y.k.has('shadow'))return false;if(x.k.has('horsemanship')&&!y.k.has('horsemanship'))return false;
  if(x.k.has('fear')&&!/Artifact/.test(inf(b).t)&&!y.col.includes('B'))return false;if(x.k.has('intimidate')&&!/Artifact/.test(inf(b).t)&&![...x.col].some(c=>y.col.includes(c)))return false;if(x.k.has('skulk')&&y.p>x.p)return false;if(x.prot.some(c=>y.col.includes(c)))return false;for(const w in WALK)if(x.k.has(w)&&P.s[d].bf.some(c=>new RegExp(WALK[w]).test(inf(c).t)))return false;return true}
/* result of one fight without changing anything: who dies, damage that gets through */
function fight(P,a,bs){const x=stat(P,a),ys=bs.map(b=>({b,s:stat(P,b),d:b.dm||0,dt:0,dead:0}));let ad=a.dm||0,adt=0,dead=0,thru=0,ll=0,bl=0;const pro=(s,c)=>s.prot.some(q=>c.includes(q));
  const hitA=()=>{if(dead)return;let p=Math.max(0,x.p);const alive=ys.filter(y=>!y.dead);if(!bs.length){thru+=p;ll+=x.k.has('lifelink')?p:0;return}if(!alive.length){if(x.k.has('trample')){thru+=p;ll+=x.k.has('lifelink')?p:0}return}ll+=x.k.has('lifelink')?p:0;alive.forEach((y,i)=>{const need=x.k.has('deathtouch')?1:Math.max(0,y.s.t-y.d),last=i===alive.length-1,g=last&&!x.k.has('trample')?p:Math.min(p,need);if(!pro(y.s,x.col)){y.d+=g;if(g&&x.k.has('deathtouch'))y.dt=1}p-=g});if(x.k.has('trample'))thru+=p};
  const hitB=l=>{for(const y of l){if(y.dead)continue;const p=Math.max(0,y.s.p);if(y.s.k.has('lifelink'))bl+=p;if(pro(x,y.s.col))continue;ad+=p;if(p&&y.s.k.has('deathtouch'))adt=1}};
  const bury=()=>{for(const y of ys)if(!y.s.k.has('indestructible')&&(y.d>=y.s.t||y.dt))y.dead=1;if(!x.k.has('indestructible')&&(ad>=x.t||adt))dead=1};
  const F=s=>s.k.has('first strike')||s.k.has('double strike'),N=s=>!s.k.has('first strike')||s.k.has('double strike');
  if(F(x)||ys.some(y=>F(y.s))){const w=ys.filter(y=>F(y.s));if(F(x))hitA();hitB(w);bury()}
  if(N(x))hitA();hitB(ys.filter(y=>N(y.s)));bury();return{dead,ys,thru,ll,bl}}
/* blocks for player d against these attackers */
function blocks(P,d,atts){const o={},free=P.s[d].bf.filter(b=>isCr(b)&&!b.tp),life=P.s[d].life;let inc=0;const A=atts.map(a=>{const h=fight(P,a,[]).thru;return{a,v:worth(P,a),h:h&&R(a).on.hit?.some(o=>o.a==='lose')?Math.max(h,life):h}}).sort((x,y)=>y.v+y.h-x.v-x.h);A.forEach(x=>{inc+=x.h;o[x.a.u]=[]});
  const use=(x,bs)=>{for(const b of bs)free.splice(free.indexOf(b),1);o[x.a.u]=bs.map(b=>b.u);inc-=x.h-fight(P,x.a,bs).thru};const tight=life<=8||inc>=life*.5;
  for(const x of A){const men=stat(P,x.a).k.has('menace'),can=free.filter(b=>canBlock(P,b,x.a));if(!can.length||men&&can.length<2)continue;let best=null;const sets=men?[]:can.map(b=>[b]);if(can.length>1&&(x.v>4||men))for(let i=0;i<Math.min(6,can.length);i++)for(let j=i+1;j<Math.min(6,can.length);j++)sets.push([can[i],can[j]]);
    for(const bs of sets){const f=fight(P,x.a,bs);const lost=f.ys.filter(y=>y.dead).reduce((q,y)=>q+worth(P,y.b),0);let g=(f.dead?x.v:0)-lost*1.02+(x.h-f.thru)*(tight?.8:.28)-(bs.length-1)*.5;if(f.dead&&(R(x.a).on.die))g-=.5;if(!best||g>best.g)best={bs,g}}
    if(best&&best.g>.25)use(x,best.bs)}
  /* throw creatures in front when the damage would be deadly */
  for(const x of[...A].sort((p,q)=>q.h-p.h)){if(inc<life)break;if(o[x.a.u].length||stat(P,x.a).k.has('trample')&&x.h>4&&0)continue;const men=stat(P,x.a).k.has('menace'),can=free.filter(b=>canBlock(P,b,x.a)).sort((p,q)=>worth(P,p)-worth(P,q));if(can.length>(men?1:0))use(x,can.slice(0,men?2:1))}
  return o}
/* attackers for player k: tries sets and imagines the best blocks and the answer next turn */
function attack(P,k){const s=P.s[k],y=P.s[1-k],can=s.bf.filter(c=>canAtt(P,c));if(!can.length)return[];const must=can.filter(c=>R(c).must);
  const back=y.bf.filter(c=>isCr(c)&&!stat(P,c).k.has('defender')&&!/attack/.test(stat(P,c).no));
  const score=set=>{if(!set.length)return 0;const b=blocks(P,1-k,set);let dmg=0,g=0,ll=0;const gone=new Set;for(const a of set){const bs=b[a.u].map(u=>find(P,u).c),f=fight(P,a,bs);dmg+=f.thru;ll+=f.ll-f.bl;if(f.dead){g-=worth(P,a);gone.add(a)}for(const q of f.ys)if(q.dead){g+=worth(P,q.b);gone.add(q.b)}if(f.thru&&!bs.length&&R(a).on.hit)g+=R(a).on.hit.some(o=>o.a==='lose')?500:1.5}
    if(dmg>=y.life)return 1000;g+=dmg*(y.life<=10?1:.62)+ll*.2;
    const stay=s.bf.filter(c=>isCr(c)&&!gone.has(c)&&(!set.includes(c)||stat(P,c).k.has('vigilance'))),in2=back.filter(c=>!gone.has(c)).map(c=>({c,p:Math.max(0,stat(P,c).p)})).sort((p,q)=>q.p-p.p);let hit=0,bl=[...stay];for(const x of in2){const j=bl.findIndex(b=>canBlock({...P},{...b,tp:0,u:b.u},x.c)||0);if(j>=0)bl.splice(j,1);else hit+=x.p}const l=s.life+ll-hit;if(l<=0)g-=dmg>=y.life?0:40;else if(l<6)g-=(6-l)*.9;else g-=hit*.12;return g};
  let set=can.filter(c=>stat(P,c).p>0),b=score(set);const one=must.length?must:[];let s0=score(one);if(s0>b){set=one;b=s0}
  for(let g=0;g<30;g++){let n=null,nb=b;for(const c of can){if(must.includes(c)&&set.includes(c))continue;const t=set.includes(c)?set.filter(x=>x!==c):stat(P,c).p>0?[...set,c]:null;if(!t)continue;const v=score(t);if(v>nb+.01){nb=v;n=t}}if(!n)break;set=n;b=nb}
  return b>.3||must.length?set:must}
/* the computer strengthens its creatures once blocks are known */
function tricks(P,k,cb){const s=P.s[k],att=P.s[k].bf.some(c=>cb.at.includes(c.u));for(const u of cb.at){const a=find(P,u)?.c;if(!a)continue;const bs=(cb.bl[u]||[]).map(b=>find(P,b)?.c).filter(Boolean);
    for(const m of att?[a]:bs){const r=R(m);if(r.fire){while(pay(P,k,r.fire.m)&&(att&&!bs.length||r.fire.p+r.fire.t>0)){if(!att&&!bs.length)break;const f=fight(P,a,bs);if(att?f.dead===0&&f.ys.every(q=>q.dead)&&bs.length:f.dead)break;if(r.fire.p===0&&att&&!bs.length)break;spend(P,k,r.fire.m);m.tb=[(m.tb?.[0]||0)+r.fire.p,(m.tb?.[1]||0)+r.fire.t,m.tb?.[2]||[]];m.fz=(m.fz||0)+1;if(m.fz>12)break}if(m.fz){const q=stat(P,m);log(P,`${s.n} makes ${nm(m)} ${q.p}/${q.t} this turn.`);delete m.fz}}
      const f=fight(P,a,bs);if(!bs.length)continue;for(const c of[...s.hand]){const n=inf(c),q=R(c);if(!isS(n)||!/Instant/.test(n.t)||!knows(n)||q.ops[0].a!=='pump'||q.ops[0].p<0||!pay(P,k,n.m)||shield(P,k,m))continue;const op=q.ops[0],o=m.tb;m.tb=[(o?.[0]||0)+op.p,(o?.[1]||0)+op.t,[...(o?.[2]||[]),...op.k]];const g=fight(P,a,bs);m.tb=o;const me=x=>att?!x.dead:!x.ys.find(y=>y.b===m)?.dead,ki=x=>att?x.ys.filter(y=>y.dead).length:x.dead;if(me(g)&&!me(f)||ki(g)>ki(f)&&me(g)){spend(P,k,n.m);log(P,`${s.n} casts ${nm(c)} on ${nm(m)}.`);cast(P,k,c,{t:{u:m.u}});run(P);break}}}}}
/* damage of the whole combat; cb = {at:[ids], bl:{id:[ids]}} */
function damage(P,k,cb){const s=P.s[k],y=P.s[1-k];let sum=0;const res=[];for(const u of cb.at){const a=find(P,u);if(!a||a.z!=='bf')continue;const was=(cb.bl[u]||[]).length||cb.bd?.[u],bs=(cb.bl[u]||[]).map(b=>find(P,b)).filter(b=>b?.z==='bf').map(b=>b.c);const f=was&&!bs.length?(stat(P,a.c).k.has('trample')?fight(P,a.c,[]):{dead:0,ys:[],thru:0,ll:0,bl:0}):fight(P,a.c,bs);res.push({a:a.c,f});sum+=f.thru}
  let ls=0,ly=0;for(const{f}of res){ls+=f.ll;ly+=f.bl}y.life-=sum;s.life+=ls;y.life+=ly;if(sum)log(P,`${y.ai?y.n+' takes':'You take'} ${sum} damage.`);if(ls)log(P,`${s.n} ${s.ai?'gains':'gain'} ${ls} life.`);if(ly)log(P,`${y.n} ${y.ai?'gains':'gain'} ${ly} life.`);
  const hit=res.filter(r=>r.f.thru>0).map(r=>r.a);for(const{a,f}of res){for(const q of f.ys)q.dead?die(P,q.b):q.b.dm=q.d;if(f.dead)die(P,a)}for(const a of hit)if(find(P,a.u)?.z==='bf')fire(P,'hit',k,a);if(!sum&&!res.some(r=>r.f.dead||r.f.ys.some(q=>q.dead)))log(P,'Nobody is hurt.');check(P)}
function swing(P,k,us){for(const u of us){const c=find(P,u)?.c;if(!c)continue;if(!stat(P,c).k.has('vigilance'))c.tp=1;fire(P,'attack',k,c)}}
function end(P,k){const s=P.s[k];for(const x of P.s)for(const c of x.bf){delete c.dm;delete c.tb;delete c.dt}if(s.ai)while(s.hand.length>7){const d=[...s.hand].sort((a,b)=>keep(P,k,a)-keep(P,k,b))[0];s.hand.splice(s.hand.indexOf(d),1);s.gy.push(d);log(P,`${s.n} discards ${nm(d)}.`)}check(P)}
const stops=(o,n)=>!(o.f==='creature'&&!isC(n)||o.f==='noncreature'&&isC(n)||o.f==='artifact'&&!/Artifact/.test(n.t)||o.f==='instant or sorcery'&&!isS(n));
/* does the computer counter this card? */
function counter(P,k,c){const s=P.s[k],n=inf(c);if(isL(n))return null;const h=s.hand.find(x=>{const r=R(x),o=r.ops[0];if(o?.a!=='counter'||!pay(P,k,inf(x).m))return false;return stops(o,n)&&(n.v||0)>=2});if(!h||/can't be countered/.test(n.x))return null;spend(P,k,inf(h).m);s.hand.splice(s.hand.indexOf(h),1);s.gy.push(h);log(P,`${s.n} casts ${nm(h)}: ${nm(c)} is countered.`);return h}
/* a starting hand the computer can live with */
function hand(P,k){const s=P.s[k];s.rz=[...s.lib,...s.hand].some(c=>raiser(c)||R(c).nec&&knows(inf(c)))?1:0;for(let g=0;g<6;g++){s.lib.push(...s.hand);mix(s.lib);s.hand=[];for(let i=0;i<7;i++){sift(P,k);if(s.lib.length)s.hand.push(s.lib.shift())}const l=s.hand.filter(c=>isL(inf(c))).length;if(l>=2&&l<=5)return}}
/* does the engine carry out all of a spell? */
const whole=n=>{const r=read(n);return isS(n)&&!r.miss&&r.ops.length>0&&!r.ops.some(o=>o.a==='counter')&&/\{X\}/.test(n.m)===JSON.stringify(r.ops).includes('"X"')};
return{toss,raise,play,answers,whole,maxX,die,read:c=>R(c),readN:read,knows,stat,worth,cost,sources,pay,spend,find,leave,enter,cast,land,draw,run,act,aim,legal,needs,check,begin,main,pingAll,canAtt,canBlock,fight,blocks,attack,tricks,damage,swing,end,counter,hand,fire,log,isC:isCr,isL:isLd,isS:c=>isS(inf(c)),mix}};
})(typeof window==='undefined'?globalThis:window);
