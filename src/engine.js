/* Hexhaven rules engine: base game for 3 or 4 players.
   No DOM access here, so the same code runs in Node for automated tests. */
'use strict';

const RES = ['wood', 'brick', 'sheep', 'wheat', 'ore'];
const RES_NAME = { wood: 'Lumber', brick: 'Brick', sheep: 'Wool', wheat: 'Grain', ore: 'Ore' };
const TERRAIN_NAME = { wood: 'Forest', brick: 'Hills', sheep: 'Pasture', wheat: 'Fields', ore: 'Mountains', desert: 'Desert' };
const COST = {
  road: { wood: 1, brick: 1 },
  settlement: { wood: 1, brick: 1, sheep: 1, wheat: 1 },
  city: { wheat: 2, ore: 3 },
  dev: { sheep: 1, wheat: 1, ore: 1 },
};
const DEV_COUNTS = { knight: 14, vp: 5, road: 2, plenty: 2, monopoly: 2 };
const DEV_NAME = { knight: 'Knight', vp: 'Victory Point', road: 'Road Building', plenty: 'Year of Plenty', monopoly: 'Monopoly' };
const DEV_DESC = {
  knight: 'Move the robber, then steal 1 random resource from a player with a building on its new hex. Three or more knights can earn Largest Army.',
  vp: 'Worth 1 victory point. It stays hidden from other players until the game ends.',
  road: 'Place 2 roads for free, following the normal road rules.',
  plenty: 'Take any 2 resources from the bank.',
  monopoly: 'Name a resource. Every other player must give you all of that resource they hold.',
};
const SEAT_COLORS = [
  { name: 'Red', main: '#e0483e', dark: '#6e1a14', text: '#ff8178' },
  { name: 'Blue', main: '#3b7be0', dark: '#14366e', text: '#7fb0ff' },
  { name: 'Orange', main: '#f2911f', dark: '#7d4505', text: '#ffb65e' },
  { name: 'Green', main: '#33a65a', dark: '#124a25', text: '#66d68d' },
];
const HEX_SIZE = 60;
const SQ3 = Math.sqrt(3);
const PIPS = n => (n ? 6 - Math.abs(7 - n) : 0);

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function emptyRes() { return { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 }; }
function sumRes(r) { return RES.reduce((s, k) => s + (r[k] || 0), 0); }
function addRes(a, b) { const o = emptyRes(); RES.forEach(k => (o[k] = (a[k] || 0) + (b[k] || 0))); return o; }
function subRes(a, b) { const o = emptyRes(); RES.forEach(k => (o[k] = (a[k] || 0) - (b[k] || 0))); return o; }
function hasRes(have, need) { return RES.every(k => (have[k] || 0) >= (need[k] || 0)); }
function cleanRes(r) {
  const o = emptyRes();
  if (r && typeof r === 'object') RES.forEach(k => { const n = Math.floor(+r[k] || 0); o[k] = Math.max(0, Math.min(19, n)); });
  return o;
}
function resText(r) { return RES.filter(k => r[k] > 0).map(k => `${r[k]} {r:${k}}`).join(' '); }

/* ---------- Board topology (fixed for every game) ---------- */
const TOPO = (() => {
  const hexes = [], vertices = [], edges = [];
  const vMap = new Map(), eMap = new Map();
  const vid = (x, y) => {
    const k = Math.round(x) + ',' + Math.round(y);
    if (!vMap.has(k)) {
      vMap.set(k, vertices.length);
      vertices.push({ id: vertices.length, x, y, hexes: [], adj: [], edges: [] });
    }
    return vMap.get(k);
  };
  const eid = (a, b) => {
    const lo = Math.min(a, b), hi = Math.max(a, b), k = lo + '-' + hi;
    if (!eMap.has(k)) {
      eMap.set(k, edges.length);
      edges.push({ id: edges.length, v: [lo, hi], hexes: [], x: 0, y: 0 });
    }
    return eMap.get(k);
  };
  for (let r = -2; r <= 2; r++) {
    for (let q = -2; q <= 2; q++) {
      if (Math.abs(q + r) > 2) continue;
      const x = HEX_SIZE * SQ3 * (q + r / 2), y = HEX_SIZE * 1.5 * r;
      const h = { id: hexes.length, q, r, x, y, v: [], e: [], nb: [] };
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 180) * (60 * k - 90);
        h.v.push(vid(x + HEX_SIZE * Math.cos(a), y + HEX_SIZE * Math.sin(a)));
      }
      for (let k = 0; k < 6; k++) h.e.push(eid(h.v[k], h.v[(k + 1) % 6]));
      hexes.push(h);
    }
  }
  hexes.forEach(h => {
    h.v.forEach(v => vertices[v].hexes.push(h.id));
    h.e.forEach(e => edges[e].hexes.push(h.id));
    h.nb = hexes.filter(o => o !== h && Math.abs(o.q - h.q) + Math.abs(o.r - h.r) + Math.abs(o.q + o.r - h.q - h.r) === 2).map(o => o.id);
  });
  edges.forEach(e => {
    const [a, b] = e.v;
    vertices[a].adj.push(b); vertices[b].adj.push(a);
    vertices[a].edges.push(e.id); vertices[b].edges.push(e.id);
    e.x = (vertices[a].x + vertices[b].x) / 2;
    e.y = (vertices[a].y + vertices[b].y) / 2;
  });
  const coast = edges.filter(e => e.hexes.length === 1)
    .sort((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x))
    .map(e => e.id);
  return { hexes, vertices, edges, coast };
})();

// Nine harbors spaced around the 30 coastal edges.
const HARBOR_SLOTS = (() => {
  const gaps = [3, 3, 4, 3, 3, 4, 3, 3, 4];
  const out = [];
  let i = 1;
  for (const g of gaps) { out.push(TOPO.coast[i % TOPO.coast.length]); i += g; }
  return out;
})();

let G = null;

function log(text, priv, who) {
  G.log.push(priv ? { t: text, p: priv, w: who } : { t: text });
  if (G.log.length > 400) G.log.splice(0, G.log.length - 400);
}

function logTurn() {
  log(`Turn ${Math.ceil(G.turn / G.players.length)}: {p${G.cur}}`);
  G.log[G.log.length - 1].turn = 1;
}

/* ---------- New game ---------- */
function numbersOk(nums, strict) {
  for (const h of TOPO.hexes) {
    const a = nums[h.id];
    if (!a) continue;
    for (const nb of h.nb) {
      const b = nums[nb];
      if ((a === 6 || a === 8) && (b === 6 || b === 8)) return false;
      if (strict && a === b) return false;
    }
  }
  return true;
}

function generateBoard() {
  const base = ['wood', 'wood', 'wood', 'wood', 'brick', 'brick', 'brick', 'sheep', 'sheep', 'sheep', 'sheep',
    'wheat', 'wheat', 'wheat', 'wheat', 'ore', 'ore', 'ore', 'desert'];
  const numBase = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
  let tiles, nums;
  for (let attempt = 0; attempt < 20000; attempt++) {
    tiles = shuffle(base.slice());
    const ns = shuffle(numBase.slice());
    nums = [];
    let j = 0;
    for (let i = 0; i < 19; i++) nums.push(tiles[i] === 'desert' ? 0 : ns[j++]);
    if (numbersOk(nums, attempt < 10000)) break;
  }
  return { tiles, nums };
}

function newGame(cfg) {
  const board = generateBoard();
  const types = shuffle(['any', 'any', 'any', 'any', 'wood', 'brick', 'sheep', 'wheat', 'ore']);
  const n = cfg.players.length;
  const first = Math.floor(Math.random() * n);
  const order = [];
  for (let i = 0; i < n; i++) order.push((first + i) % n);
  const deck = [];
  for (const t in DEV_COUNTS) for (let i = 0; i < DEV_COUNTS[t]; i++) deck.push(t);
  G = {
    version: 1,
    cfg: { vpTarget: cfg.vpTarget || 10, speed: cfg.speed || 'normal' },
    hexes: board.tiles.map((res, i) => ({ res, num: board.nums[i] })),
    harbors: HARBOR_SLOTS.map((e, i) => ({ e, type: types[i] })),
    robber: board.tiles.indexOf('desert'),
    buildings: {},
    roads: {},
    players: cfg.players.map((p, i) => ({
      id: i, name: p.name, color: p.color ?? i, bot: !!p.bot,
      res: emptyRes(), dev: [], knights: 0,
      roadsLeft: 15, settlementsLeft: 5, citiesLeft: 4, lrLen: 0,
    })),
    bank: { wood: 19, brick: 19, sheep: 19, wheat: 19, ore: 19 },
    devDeck: shuffle(deck),
    phase: 'setup',
    setupOrder: order.concat(order.slice().reverse()),
    setupIdx: 0,
    setupStep: 'settlement',
    lastSetupV: -1,
    first, cur: first, turn: 0, stage: 'setup',
    dice: null, rolled: false, devPlayed: false,
    pendingDiscards: {}, stealFrom: [], robberReturn: 'main', freeRoads: 0, rbReturn: 'main',
    longestRoad: -1, largestArmy: -1, winner: -1, offer: null,
    rollSeq: 0, lastRoll: null, diceHist: Array(13).fill(0),
    botActs: 0, botBankTrades: 0, botOffers: 0,
    log: [],
  };
  log(`New game. First to place: {p${first}}.`);
  return G;
}

/* ---------- Queries ---------- */
function roadAt(e) { const o = G.roads[e]; return o === undefined ? -1 : o; }
function otherEnd(e, v) { const ed = TOPO.edges[e].v; return ed[0] === v ? ed[1] : ed[0]; }

function publicVP(pid) {
  let vp = 0;
  for (const k in G.buildings) { const b = G.buildings[k]; if (b.p === pid) vp += b.t === 'c' ? 2 : 1; }
  if (G.longestRoad === pid) vp += 2;
  if (G.largestArmy === pid) vp += 2;
  return vp;
}
function hiddenVP(pid) { return G.players[pid].dev.filter(d => d.t === 'vp').length; }
function totalVP(pid) { return publicVP(pid) + hiddenVP(pid); }

function portsOf(pid) {
  const s = new Set();
  for (const h of G.harbors) for (const v of TOPO.edges[h.e].v) {
    const b = G.buildings[v];
    if (b && b.p === pid) s.add(h.type);
  }
  return s;
}
function portAt(v) {
  for (const h of G.harbors) if (TOPO.edges[h.e].v.includes(v)) return h.type;
  return null;
}
function tradeRatio(pid, r) { const s = portsOf(pid); return s.has(r) ? 2 : s.has('any') ? 3 : 4; }

function vertexFree(v) {
  return !G.buildings[v] && TOPO.vertices[v].adj.every(a => !G.buildings[a]);
}
function canPlaceSettlementAt(pid, v, setup) {
  if (!vertexFree(v)) return false;
  if (setup) return true;
  return TOPO.vertices[v].edges.some(e => roadAt(e) === pid);
}
function canPlaceRoadAt(pid, e, fromV) {
  if (roadAt(e) !== -1) return false;
  const [a, b] = TOPO.edges[e].v;
  if (fromV !== undefined) return a === fromV || b === fromV;
  return [a, b].some(v => {
    const bd = G.buildings[v];
    if (bd) return bd.p === pid;
    return TOPO.vertices[v].edges.some(x => x !== e && roadAt(x) === pid);
  });
}
function legalSettlementSpots(pid, setup) {
  const out = [];
  for (const v of TOPO.vertices) if (canPlaceSettlementAt(pid, v.id, setup)) out.push(v.id);
  return out;
}
function legalRoadSpots(pid, fromV) {
  const out = [];
  for (const e of TOPO.edges) if (canPlaceRoadAt(pid, e.id, fromV)) out.push(e.id);
  return out;
}
function legalCitySpots(pid) {
  return Object.keys(G.buildings).map(Number).filter(v => G.buildings[v].p === pid && G.buildings[v].t === 's');
}
function canAfford(pid, cost) { return hasRes(G.players[pid].res, cost); }
function pay(pid, cost) {
  RES.forEach(k => { const n = cost[k] || 0; G.players[pid].res[k] -= n; G.bank[k] += n; });
}

function canBuild(pid, what) {
  if (G.phase !== 'main' || G.stage !== 'main' || pid !== G.cur) return false;
  const p = G.players[pid];
  if (!canAfford(pid, COST[what])) return false;
  if (what === 'road') return p.roadsLeft > 0 && legalRoadSpots(pid).length > 0;
  if (what === 'settlement') return p.settlementsLeft > 0 && legalSettlementSpots(pid, false).length > 0;
  if (what === 'city') return p.citiesLeft > 0 && legalCitySpots(pid).length > 0;
  if (what === 'dev') return G.devDeck.length > 0;
  return false;
}

/* ---------- Longest road and largest army ---------- */
function longestFor(pid) {
  let best = 0;
  const used = new Set();
  const blocked = v => { const b = G.buildings[v]; return b && b.p !== pid; };
  const dfs = (v, len) => {
    if (len > best) best = len;
    if (len > 0 && blocked(v)) return;
    for (const e of TOPO.vertices[v].edges) {
      if (roadAt(e) !== pid || used.has(e)) continue;
      used.add(e);
      dfs(otherEnd(e, v), len + 1);
      used.delete(e);
    }
  };
  const starts = new Set();
  for (const k in G.roads) if (G.roads[k] === pid) TOPO.edges[k].v.forEach(v => starts.add(v));
  starts.forEach(v => dfs(v, 0));
  return best;
}

function updateLongestRoad() {
  const lens = G.players.map(p => longestFor(p.id));
  G.players.forEach((p, i) => (p.lrLen = lens[i]));
  const holder = G.longestRoad;
  const max = Math.max(...lens);
  let next;
  if (max < 5) next = -1;
  else if (holder >= 0 && lens[holder] === max) next = holder;
  else {
    const top = lens.map((l, i) => (l === max ? i : -1)).filter(i => i >= 0);
    next = top.length === 1 ? top[0] : -1;
  }
  if (next !== holder) {
    G.longestRoad = next;
    if (next >= 0) log(`Longest Road (${lens[next]}) goes to {p${next}}.`);
    else log('Longest Road is set aside: no single longest road of 5 or more.');
  }
}

function updateLargestArmy(pid) {
  const k = G.players[pid].knights;
  if (k < 3 || G.largestArmy === pid) return;
  const h = G.largestArmy;
  if (h < 0 || k > G.players[h].knights) {
    G.largestArmy = pid;
    log(`Largest Army (${k} knights) goes to {p${pid}}.`);
  }
}

function checkWin() {
  if (G.phase !== 'main') return false;
  const pid = G.cur;
  if (totalVP(pid) >= G.cfg.vpTarget) {
    G.phase = 'over';
    G.stage = 'over';
    G.winner = pid;
    G.offer = null;
    log(`Victory for {p${pid}} with ${totalVP(pid)} points!`);
    return true;
  }
  return false;
}

/* ---------- Setup phase ---------- */
function setupPlaceSettlement(v) {
  const pid = G.cur;
  if (G.phase !== 'setup' || G.setupStep !== 'settlement' || !canPlaceSettlementAt(pid, v, true)) return false;
  G.buildings[v] = { p: pid, t: 's' };
  G.players[pid].settlementsLeft--;
  G.lastSetupV = v;
  G.setupStep = 'road';
  log(`{p${pid}} placed a settlement.`);
  if (G.setupIdx >= G.players.length) {
    const got = emptyRes();
    TOPO.vertices[v].hexes.forEach(h => {
      const r = G.hexes[h].res;
      if (r !== 'desert' && G.bank[r] > 0) { G.bank[r]--; G.players[pid].res[r]++; got[r]++; }
    });
    if (sumRes(got)) log(`{p${pid}} collected ${resText(got)}`);
  }
  return true;
}

function setupPlaceRoad(e) {
  const pid = G.cur;
  if (G.phase !== 'setup' || G.setupStep !== 'road' || !canPlaceRoadAt(pid, e, G.lastSetupV)) return false;
  G.roads[e] = pid;
  G.players[pid].roadsLeft--;
  G.setupIdx++;
  G.setupStep = 'settlement';
  updateLongestRoad();
  if (G.setupIdx >= G.setupOrder.length) {
    G.phase = 'main';
    G.cur = G.first;
    G.turn = 1;
    G.stage = 'preroll';
    log('Setup complete. Let the trading begin.');
    logTurn();
  } else {
    G.cur = G.setupOrder[G.setupIdx];
  }
  return true;
}

/* ---------- Dice, production, robber ---------- */
function rollDice(d1, d2) {
  if (G.phase !== 'main' || G.stage !== 'preroll') return false;
  d1 = d1 || 1 + Math.floor(Math.random() * 6);
  d2 = d2 || 1 + Math.floor(Math.random() * 6);
  const s = d1 + d2;
  G.dice = [d1, d2];
  G.rolled = true;
  G.rollSeq++;
  G.diceHist[s]++;
  G.lastRoll = { sum: s, by: G.cur };
  log(`{p${G.cur}} rolled ${s}.`);
  if (s === 7) {
    const pend = {};
    G.players.forEach(p => { const n = sumRes(p.res); if (n > 7) pend[p.id] = Math.floor(n / 2); });
    G.pendingDiscards = pend;
    G.robberReturn = 'main';
    G.stage = Object.keys(pend).length ? 'discard' : 'robber';
    Object.keys(pend).forEach(id => log(`{p${id}} must discard ${pend[id]}.`));
  } else {
    produce(s);
    G.stage = 'main';
  }
  return true;
}

function produce(s) {
  const owed = {};
  G.hexes.forEach((h, i) => {
    if (h.num !== s || i === G.robber) return;
    TOPO.hexes[i].v.forEach(v => {
      const b = G.buildings[v];
      if (!b) return;
      owed[h.res] = owed[h.res] || {};
      owed[h.res][b.p] = (owed[h.res][b.p] || 0) + (b.t === 'c' ? 2 : 1);
    });
  });
  const gains = G.players.map(() => emptyRes());
  for (const r in owed) {
    const o = owed[r];
    const pids = Object.keys(o).map(Number);
    const total = pids.reduce((a, p) => a + o[p], 0);
    if (total <= G.bank[r]) pids.forEach(p => (gains[p][r] += o[p]));
    else if (pids.length === 1) {
      gains[pids[0]][r] += G.bank[r];
      log(`The bank is short on {r:${r}}. What is left goes to {p${pids[0]}}.`);
    } else log(`The bank is short on {r:${r}}, so nobody collects it.`);
  }
  let any = false;
  gains.forEach((g, pid) => {
    RES.forEach(r => { G.players[pid].res[r] += g[r]; G.bank[r] -= g[r]; });
    if (sumRes(g)) { any = true; log(`{p${pid}} got ${resText(g)}`); }
  });
  if (!any) log('Nobody collects anything.');
  G.lastRoll.gains = gains;
}

function discard(pid, cards) {
  const need = G.pendingDiscards[pid];
  if (G.stage !== 'discard' || !need || sumRes(cards) !== need) return false;
  if (!hasRes(G.players[pid].res, cards)) return false;
  RES.forEach(r => { const n = cards[r] || 0; G.players[pid].res[r] -= n; G.bank[r] += n; });
  delete G.pendingDiscards[pid];
  log(`{p${pid}} discarded ${need}.`, `{p${pid}} discarded ${resText(cards)}`, [pid]);
  if (!Object.keys(G.pendingDiscards).length) G.stage = 'robber';
  return true;
}

function victimsAt(h, pid) {
  const s = new Set();
  TOPO.hexes[h].v.forEach(v => {
    const b = G.buildings[v];
    if (b && b.p !== pid && sumRes(G.players[b.p].res) > 0) s.add(b.p);
  });
  return [...s];
}

function moveRobber(h) {
  if (G.phase !== 'main' || G.stage !== 'robber' || h === G.robber || h < 0 || h >= 19) return false;
  G.robber = h;
  const hx = G.hexes[h];
  log(`{p${G.cur}} moved the robber to ${TERRAIN_NAME[hx.res]}${hx.num ? ' ' + hx.num : ''}.`);
  const c = victimsAt(h, G.cur);
  if (!c.length) G.stage = G.robberReturn;
  else if (c.length === 1) { G.stealFrom = c; steal(c[0]); }
  else { G.stealFrom = c; G.stage = 'steal'; }
  return true;
}

function steal(victim) {
  if (!G.stealFrom.includes(victim)) return false;
  const vr = G.players[victim].res;
  const pool = [];
  RES.forEach(r => { for (let i = 0; i < vr[r]; i++) pool.push(r); });
  if (pool.length) {
    const r = pool[Math.floor(Math.random() * pool.length)];
    vr[r]--;
    G.players[G.cur].res[r]++;
    log(`{p${G.cur}} stole a card from {p${victim}}.`, `{p${G.cur}} stole {r:${r}} from {p${victim}}.`, [G.cur, victim]);
  }
  G.stealFrom = [];
  G.stage = G.robberReturn;
  return true;
}

/* ---------- Building ---------- */
function buildRoad(e) {
  const pid = G.cur, p = G.players[pid];
  const free = G.stage === 'roadbuild';
  if (G.phase !== 'main' || (!free && G.stage !== 'main')) return false;
  if (p.roadsLeft <= 0 || !canPlaceRoadAt(pid, e)) return false;
  if (!free) { if (!canAfford(pid, COST.road)) return false; pay(pid, COST.road); }
  G.roads[e] = pid;
  p.roadsLeft--;
  log(`{p${pid}} built a road${free ? ' (free)' : ''}.`);
  if (free) {
    G.freeRoads--;
    if (G.freeRoads <= 0 || p.roadsLeft <= 0 || !legalRoadSpots(pid).length) { G.freeRoads = 0; G.stage = G.rbReturn; }
  }
  updateLongestRoad();
  checkWin();
  return true;
}

function buildSettlement(v) {
  const pid = G.cur, p = G.players[pid];
  if (G.phase !== 'main' || G.stage !== 'main' || p.settlementsLeft <= 0) return false;
  if (!canAfford(pid, COST.settlement) || !canPlaceSettlementAt(pid, v, false)) return false;
  pay(pid, COST.settlement);
  G.buildings[v] = { p: pid, t: 's' };
  p.settlementsLeft--;
  log(`{p${pid}} built a settlement.`);
  updateLongestRoad();
  checkWin();
  return true;
}

function buildCity(v) {
  const pid = G.cur, p = G.players[pid];
  if (G.phase !== 'main' || G.stage !== 'main' || p.citiesLeft <= 0) return false;
  const b = G.buildings[v];
  if (!b || b.p !== pid || b.t !== 's' || !canAfford(pid, COST.city)) return false;
  pay(pid, COST.city);
  b.t = 'c';
  p.citiesLeft--;
  p.settlementsLeft++;
  log(`{p${pid}} upgraded to a city.`);
  checkWin();
  return true;
}

function buyDev() {
  const pid = G.cur, p = G.players[pid];
  if (G.phase !== 'main' || G.stage !== 'main' || !G.devDeck.length || !canAfford(pid, COST.dev)) return false;
  pay(pid, COST.dev);
  const t = G.devDeck.pop();
  p.dev.push({ t, turn: G.turn });
  log(`{p${pid}} bought a development card.`, `{p${pid}} bought a ${DEV_NAME[t]} card.`, [pid]);
  checkWin();
  return true;
}

/* ---------- Development cards ---------- */
function devBlockReason(pid, t) {
  if (t === 'vp') return 'Victory Point cards count automatically and are revealed when someone wins.';
  if (G.phase !== 'main' || pid !== G.cur) return 'You can only play cards on your own turn.';
  if (G.devPlayed) return 'You already played a development card this turn.';
  if (!['preroll', 'main'].includes(G.stage)) return 'Finish the current step first.';
  const p = G.players[pid];
  if (!p.dev.some(d => d.t === t)) return 'You do not have this card.';
  if (!p.dev.some(d => d.t === t && d.turn < G.turn)) return 'Cards bought this turn can be played from your next turn.';
  if (t === 'road' && (p.roadsLeft <= 0 || !legalRoadSpots(pid).length)) return 'You have no road you could place.';
  if (t === 'plenty' && sumRes(G.bank) === 0) return 'The bank is empty.';
  return '';
}
function canPlayDev(pid, t) { return devBlockReason(pid, t) === ''; }
function takeDev(pid, t) {
  const p = G.players[pid];
  const i = p.dev.findIndex(d => d.t === t && d.turn < G.turn);
  p.dev.splice(i, 1);
  G.devPlayed = true;
}

function playKnight() {
  const pid = G.cur;
  if (!canPlayDev(pid, 'knight')) return false;
  takeDev(pid, 'knight');
  G.players[pid].knights++;
  log(`{p${pid}} played a Knight.`);
  G.robberReturn = G.rolled ? 'main' : 'preroll';
  G.stage = 'robber';
  updateLargestArmy(pid);
  checkWin();
  return true;
}

function playRoadBuilding() {
  const pid = G.cur;
  if (!canPlayDev(pid, 'road')) return false;
  takeDev(pid, 'road');
  log(`{p${pid}} played Road Building.`);
  G.freeRoads = Math.min(2, G.players[pid].roadsLeft);
  G.rbReturn = G.rolled ? 'main' : 'preroll';
  G.stage = 'roadbuild';
  return true;
}

function playYearOfPlenty(a, b) {
  const pid = G.cur;
  if (!canPlayDev(pid, 'plenty') || !RES.includes(a) || !RES.includes(b)) return false;
  const want = emptyRes(); want[a]++; want[b]++;
  if (!hasRes(G.bank, want)) return false;
  takeDev(pid, 'plenty');
  RES.forEach(r => { G.bank[r] -= want[r]; G.players[pid].res[r] += want[r]; });
  log(`{p${pid}} played Year of Plenty and took ${resText(want)}`);
  return true;
}

function playMonopoly(r) {
  const pid = G.cur;
  if (!canPlayDev(pid, 'monopoly') || !RES.includes(r)) return false;
  takeDev(pid, 'monopoly');
  let total = 0;
  G.players.forEach(o => {
    if (o.id === pid) return;
    total += o.res[r];
    G.players[pid].res[r] += o.res[r];
    o.res[r] = 0;
  });
  log(`{p${pid}} played Monopoly on {r:${r}} and collected ${total}.`);
  return true;
}

/* ---------- Trading ---------- */
function bankTrade(give, get) {
  const pid = G.cur;
  if (G.phase !== 'main' || G.stage !== 'main' || give === get || !RES.includes(give) || !RES.includes(get)) return false;
  const ratio = tradeRatio(pid, give);
  if (G.players[pid].res[give] < ratio || G.bank[get] < 1) return false;
  G.players[pid].res[give] -= ratio; G.bank[give] += ratio;
  G.players[pid].res[get] += 1; G.bank[get] -= 1;
  log(`{p${pid}} traded ${ratio} {r:${give}} with the bank for 1 {r:${get}}.`);
  return true;
}

// Bank or harbor trade with any mix: each resource given must come in groups of its rate,
// and every group buys exactly 1 card of a different resource.
function bankTradeCheck(pid, give, get) {
  give = cleanRes(give); get = cleanRes(get);
  let credits = 0;
  for (const r of RES) {
    if (give[r] && get[r]) return { ok: false, why: 'You cannot give and get the same resource.' };
    if (!give[r]) continue;
    const k = tradeRatio(pid, r);
    if (give[r] % k) return { ok: false, why: `The bank takes ${RES_NAME[r]} in groups of ${k}.` };
    credits += give[r] / k;
  }
  const want = sumRes(get);
  if (!credits) return { ok: false, why: sumRes(give) ? '' : 'Add cards from your hand to trade.' };
  if (want < credits) return { ok: false, why: `Pick ${credits - want} more card${credits - want > 1 ? 's' : ''} to get from the bank.` };
  if (want > credits) return { ok: false, why: `The bank gives ${credits} card${credits > 1 ? 's' : ''} for this. Remove ${want - credits}.` };
  if (!hasRes(G.players[pid].res, give)) return { ok: false, why: 'You do not have those cards.' };
  const short = RES.find(r => get[r] > G.bank[r]);
  if (short) return { ok: false, why: `The bank is out of ${RES_NAME[short]}.` };
  return { ok: true, credits };
}

function bankTradeMulti(give, get) {
  const pid = G.cur;
  if (G.phase !== 'main' || G.stage !== 'main') return false;
  give = cleanRes(give); get = cleanRes(get);
  if (!bankTradeCheck(pid, give, get).ok) return false;
  RES.forEach(r => {
    G.players[pid].res[r] += get[r] - give[r];
    G.bank[r] += give[r] - get[r];
  });
  log(`{p${pid}} traded ${resText(give)} with the bank for ${resText(get)}`);
  return true;
}

function tradeValid(from, to, give, get) {
  if (G.phase !== 'main' || G.stage !== 'main' || from === to) return false;
  if (from !== G.cur && to !== G.cur) return false;
  if (sumRes(give) < 1 || sumRes(get) < 1) return false;
  if (RES.some(r => (give[r] || 0) > 0 && (get[r] || 0) > 0)) return false;
  return hasRes(G.players[from].res, give) && hasRes(G.players[to].res, get);
}

function domesticTrade(from, to, give, get) {
  if (!tradeValid(from, to, give, get)) return false;
  RES.forEach(r => {
    const a = give[r] || 0, b = get[r] || 0;
    G.players[from].res[r] += b - a;
    G.players[to].res[r] += a - b;
  });
  log(`{p${from}} traded ${resText(give)} to {p${to}} for ${resText(get)}`);
  return true;
}

/* ---------- Turn flow ---------- */
function endTurn() {
  if (G.phase !== 'main' || G.stage !== 'main') return false;
  G.offer = null;
  G.trade = null;
  G.cur = (G.cur + 1) % G.players.length;
  G.turn++;
  G.stage = 'preroll';
  G.rolled = false;
  G.devPlayed = false;
  G.botActs = 0; G.botBankTrades = 0; G.botOffers = 0;
  logTurn();
  checkWin();
  return true;
}

if (typeof module !== 'undefined') module.exports = {};
