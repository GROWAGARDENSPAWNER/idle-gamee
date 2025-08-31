// Idle Clicker 2.0 - modular version with extra features
const el = (id)=>document.getElementById(id);
const fmt = (n)=>{ if(!isFinite(n)) return '∞'; if(n<1000) return Math.floor(n).toLocaleString(); const units=['K','M','B','T','Qa','Qi']; let u=-1,x=n; while(x>=1000&&u<units.length-1){x/=1000;u++;} return x.toFixed(2).replace(/\.00$/,'') + (units[u]||'e'+Math.floor(Math.log10(n))); }

// default state
function defaultState(){ return {
  coins:0, totalCoins:0, gems:0, clicks:0,
  perClickBase:1, multipliers:[], doubleActive:false,
  items:{
    clicker:{name:'Auto Clicker',base:25,amount:0,inc:0.5,scale:1.12,type:'cps'},
    miner:{name:'Miner',base:250,amount:0,inc:6,scale:1.15,type:'cps'},
    factory:{name:'Factory',base:2000,amount:0,inc:45,scale:1.17,type:'cps'},
    bank:{name:'Bank',base:14000,amount:0,inc:300,scale:1.20,type:'cps'},
    research:{name:'Research Lab',base:100000,amount:0,inc:2200,scale:1.22,type:'cps'}
  },
  boosts:{x2:{bought:0,base:500,scale:4,mult:2}, x5:{bought:0,base:2500,scale:6,mult:5}},
  prestigeShop:{offlineBoost:false,cheaper:false,clickBoost:false},
  quests:[],
  achievements:{},
  unlockedSkins:[], currentSkin:'default',
  lastSave:Date.now(), doubleCooldown:0, lastEvent:0
};}

let state = load() || defaultState();
let autoSaveTimer = null;
let lastTick = performance.now();

// core calculations
function gemMultiplier(){ return 1 + state.gems*0.12 + state.boosts.x2.bought*0.05 + state.boosts.x5.bought*0.12; }
function perClick(){ let base = state.perClickBase; // base + multipliers
  let boost = 1; if(state.prestigeShop.clickBoost) boost *= 1.2;
  return (base * boost + (state.boosts.x2.bought* (state.boosts.x2.mult-1) * base) + (state.boosts.x5.bought*(state.boosts.x5.mult-1)*base)) * gemMultiplier();
}
function perSecond(){ let cps=0; for(const k in state.items){ const it=state.items[k]; cps += it.inc * it.amount; } cps *= gemMultiplier(); if(state.doubleActive) cps *= 2; return cps; }

function itemCost(itKey, extra=0){ const it = state.items[itKey]; const n = it.amount + extra; return Math.floor(it.base * Math.pow(it.scale, n)); }
function canBuyItem(itKey, qty){ let total=0; for(let i=0;i<qty;i++){ total += itemCost(itKey, i); } return state.coins >= total; }
function buyItem(itKey, qty=1){ let total=0; for(let i=0;i<qty;i++) total += itemCost(itKey,i); if(state.coins < total) { toast('Not enough coins'); return false;} state.coins -= total; state.items[itKey].amount += qty; toast(`Bought ${qty} ${state.items[itKey].name}`); save(); render(); return true; }

// boosts
function boostCost(name){ const b = state.boosts[name]; return Math.floor(b.base * Math.pow(b.scale, b.bought)); }
function buyBoost(name){ const cost = boostCost(name); if(state.coins < cost){ toast('Not enough coins'); return; } state.coins -= cost; state.boosts[name].bought++; toast(`Bought ${name} boost`); save(); render(); }

// temporary double (cost gems)
function activateDouble(){ if(state.doubleCooldown > 0){ toast('Double on cooldown'); return; } if(state.gems < 1){ toast('Need 1 Gem'); return; } state.gems -= 1; state.doubleActive = true; state.doubleCooldown = 120; toast('Double active for 30s'); setTimeout(()=>{ state.doubleActive = false; toast('Double ended'); render(); }, 30000); save(); render(); }

// prestige: ascend for gems
function prestigeGemsFor(total){ return Math.floor(Math.sqrt(total / 5e5)); } // tuned
function doPrestige(){ const g = prestigeGemsFor(state.totalCoins); if(g <= state.gems){ toast('No new Gems to gain'); return; } if(!confirm(`Ascend for ${g} Gems? This will reset most progress.`)) return; state = defaultState(); state.gems = g; toast(`Ascended: ${g} Gems`); save(true); render(); }

// quests simple
const QUEST_POOL = [
  {id:'q1',desc:'Click 500 times',check:(s)=> s.clicks>=500,reward:{coins:1000}},
  {id:'q2',desc:'Earn 10k coins total',check:(s)=> s.totalCoins>=10000,reward:{coins:2000}},
  {id:'q3',desc:'Buy a Miner',check:(s)=> s.items.miner.amount>=1,reward:{coins:500,gems:0}},
];
function ensureQuests(){ if(state.quests.length===0){ state.quests = JSON.parse(JSON.stringify(QUEST_POOL)); save(); } }
function claimQuest(id){ const q = state.quests.find(x=>x.id===id); if(!q) return; if(q.claimed) return; if(!q.check(state)){ toast('Quest not completed'); return; } q.claimed = true; if(q.reward.coins) state.coins += q.reward.coins; if(q.reward.gems) state.gems += q.reward.gems; toast('Quest claimed'); save(); render(); }

// achievements
const ACH = [
  {id:'a1',desc:'First Click',cond:s=>s.totalCoins>=1,rew:50},
  {id:'a2',desc:'100K Total',cond:s=>s.totalCoins>=100000,rew:5000},
];
function checkAchievements(){ let gained=0; for(const a of ACH){ if(!state.achievements[a.id] && a.cond(state)){ state.achievements[a.id]=true; state.coins += a.rew; gained += a.rew; } } if(gained) toast(`Achievements: +${fmt(gained)} coins`); }

// random events: golden button and coin rain
function spawnGolden(){ const btn = document.createElement('button'); btn.className='event-btn'; btn.textContent='💰 Golden Button!'; btn.onclick = ()=>{ state.coins += 5000; toast('You clicked Golden Button! +5000'); btn.remove(); save(); render(); }; document.getElementById('eventArea').appendChild(btn); setTimeout(()=>btn.remove(),12000); }
function coinRain(){ const amount = Math.floor(500 + Math.random()*5000); state.coins += amount; toast(`Coin Rain: +${fmt(amount)}`); save(); render(); }

function maybeEvent(){ const now = Date.now(); if(now - state.lastEvent < 60_000) return; const r = Math.random(); if(r < 0.08) spawnGolden(); else if(r < 0.16) coinRain(); state.lastEvent = now; save(); }

// save / load
function save(force=false){ state.lastSave = Date.now(); localStorage.setItem('idle_save_v2', JSON.stringify(state)); if(force) toast('Saved (forced)'); }
function load(){ try{ const raw = localStorage.getItem('idle_save_v2'); if(!raw) return null; const s = JSON.parse(raw); // offline progress
  const dt = Math.max(0, Date.now() - (s.lastSave||Date.now()))/1000; const perSec = perSecondFrom(s); const offline = perSec * Math.min(3600*12, dt); s.coins += offline; s.totalCoins += offline; return s; }catch(e){ console.warn('Load failed',e); return null; } }
function perSecondFrom(s){ let cps=0; for(const k in s.items){ cps += s.items[k].amount * s.items[k].inc; } const gm = 1 + (s.gems||0)*0.12; return cps * gm; }

// UI renderers
function toast(msg){ const t = el('toast'); t.textContent = msg; t.style.display='block'; clearTimeout(toast._id); toast._id = setTimeout(()=> t.style.display='none', 2600); }
function render(){ el('coins').textContent = fmt(state.coins); el('perClick').textContent = fmt(perClick()); el('perSecond').textContent = fmt(perSecond()); el('gems').textContent = fmt(state.gems); renderGenerators(); renderBoosts(); renderPrestigeShop(); renderQuests(); checkAchievements(); }
function renderGenerators(){ const container = el('generators'); container.innerHTML = ''; for(const [k,it] of Object.entries(state.items)){ const div = document.createElement('div'); div.className='generator'; const left = document.createElement('div'); left.innerHTML = `<strong>${it.name}</strong> <div class="small">x${it.amount} • +${it.inc}/s each</div>`; const right = document.createElement('div'); const btnBuy = document.createElement('button'); btnBuy.textContent = `Buy (${fmt(itemCost(k))})`; btnBuy.onclick = ()=>{ buyItem(k,1); }; right.appendChild(btnBuy); div.appendChild(left); div.appendChild(right); container.appendChild(div); } }
function renderBoosts(){ const container = el('boosts'); container.innerHTML=''; for(const [k,b] of Object.entries(state.boosts)){ const div = document.createElement('div'); div.className='boost'; const left = document.createElement('div'); left.innerHTML = `<strong>${k.toUpperCase()}</strong> <div class="small">Bought: ${b.bought}</div>`; const right = document.createElement('div'); const btn = document.createElement('button'); btn.textContent = `Buy (${fmt(boostCost(k))})`; btn.onclick = ()=> buyBoost(k); right.appendChild(btn); div.appendChild(left); div.appendChild(right); container.appendChild(div); } }
function renderPrestigeShop(){ const container = el('prestigeShop'); container.innerHTML=''; const items = [
  {id:'p1',name:'Offline x2',desc:'Double offline gains',cost:5,key:'offlineBoost'},
  {id:'p2',name:'Cheaper Buildings',desc:'Buildings cost 10% less',cost:8,key:'cheaper'},
  {id:'p3',name:'Click Boost',desc:'Permanent 20% click boost',cost:12,key:'clickBoost'}
]; for(const it of items){ const div = document.createElement('div'); div.className='prestige'; div.innerHTML = `<div><strong>${it.name}</strong><div class='small'>${it.desc}</div></div>`; const btn = document.createElement('button'); btn.textContent = `Buy (${it.cost} Gems)`; btn.onclick = ()=>{ if(state.gems < it.cost) { toast('Not enough Gems'); return; } state.gems -= it.cost; state.prestigeShop[it.key] = true; toast(`${it.name} purchased`); save(); render(); }; div.appendChild(btn); container.appendChild(div); } }
function renderQuests(){ ensureQuests(); const container = el('quests'); container.innerHTML=''; for(const q of state.quests){ const div = document.createElement('div'); div.className='quest'; const left = document.createElement('div'); left.innerHTML = `<strong>${q.desc}</strong> <div class='small'>Reward: ${q.reward.coins?fmt(q.reward.coins):0} coins ${q.reward.gems?'+'+q.reward.gems+' gems':''}</div>`; const right = document.createElement('div'); const btn = document.createElement('button'); btn.textContent = q.claimed ? 'Claimed' : (q.check(state)?'Claim':'Incomplete'); btn.disabled = q.claimed || !q.check(state); btn.onclick = ()=> claimQuest(q.id); right.appendChild(btn); div.appendChild(left); div.appendChild(right); container.appendChild(div); } }

// interactions
el('clickBtn').addEventListener('click', ()=>{ const gain = perClick(); state.coins += gain; state.totalCoins += gain; state.clicks++; el('clickCount').textContent = state.clicks; checkAchievements(); save(); render(); maybeEvent(); });
el('doubleBtn').addEventListener('click', ()=> activateDouble());
el('saveBtn').addEventListener('click', ()=>{ save(true); });
el('resetBtn').addEventListener('click', ()=>{ if(confirm('Hard reset? This will remove Gems too.')){ localStorage.removeItem('idle_save_v2'); state = defaultState(); save(true); render(); toast('Reset done'); } });
el('claimAllQuests').addEventListener('click', ()=>{ for(const q of state.quests) if(q.check(state) && !q.claimed){ q.claimed=true; if(q.reward.coins) state.coins += q.reward.coins; if(q.reward.gems) state.gems += q.reward.gems; } save(); render(); toast('Claimed available quests'); });

// game loop
function tick(ts){ const dt = (ts - lastTick)/1000; lastTick = ts; const gain = perSecond() * dt; state.coins += gain; state.totalCoins += gain; // cooldowns
  if(state.doubleCooldown>0){ state.doubleCooldown = Math.max(0, state.doubleCooldown - dt); el('doubleCd').textContent = Math.ceil(state.doubleCooldown); }
  renderLite(); requestAnimationFrame(tick); }
function renderLite(){ el('coins').textContent = fmt(state.coins); el('perSecond').textContent = fmt(perSecond()); el('gems').textContent = fmt(state.gems); el('perClick').textContent = fmt(perClick()); }

// autosave
setInterval(()=> save(), 20000);

// initial setup
ensureQuests(); render(); requestAnimationFrame(tick); setInterval(()=> maybeEvent(), 25000);