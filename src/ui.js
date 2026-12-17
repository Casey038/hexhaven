/* Hexhaven UI: full-screen table, player quadrants, dock, modals, input, bots, autosave, online sync. */
'use strict';

const SVGNS = 'http://www.w3.org/2000/svg';
const $ = s => document.querySelector(s);
const SAVE_KEY = 'hexhaven.save.v1';
const SETUP_KEY = 'hexhaven.setup.v2';
const SPEED_MS = { fast: 250, normal: 650, slow: 1200 };
const SPEED_NEXT = { fast: 'normal', normal: 'slow', slow: 'fast' };
const SPEED_LABEL = { fast: 'Fast', normal: 'Normal', slow: 'Slow' };
const PLAYER_OPTS = [[3, '3'], [4, '4'], [5, '5'], [6, '6']];
// Seats clockwise around the screen, starting with you at the bottom left.
const SLOT_ORDERS = { 3: ['bl', 'tl', 'tr'], 4: ['bl', 'tl', 'tr', 'br'], 5: ['bl', 'tl', 'tr', 'mr', 'br'], 6: ['bl', 'ml', 'tl', 'tr', 'mr', 'br'] };
const SETTLE_PATH = 'M-10 9V-2.5L0-12l10 9.5V9z';
const CITY_PATH = 'M-15 10V-1.5l7-7 7 7V-5.5h15V10z';
const ROBBER_BODY = 'M-9 15c0-9 3-15 9-16 6 1 9 7 9 16z';

// Tile decorations: [symbol, dx, dy, size]
const DECOR = {
  wood: [['tree', -24, -30, 22], ['tree', 3, -38, 19], ['tree', 26, -27, 22], ['tree', -39, -3, 20], ['tree', 39, -1, 20], ['tree', -26, 27, 22], ['tree', 25, 28, 22], ['tree', 0, 38, 17]],
  brick: [['hill', -22, -29, 26], ['hill', 22, -29, 26], ['hill', -36, 6, 23], ['hill', 36, 6, 23], ['hill', 0, 35, 22]],
  sheep: [['sheep', -24, -29, 20], ['grass', 4, -40, 13], ['sheep', 25, -27, 18], ['grass', -39, 4, 14], ['sheep', 35, 9, 19], ['sheep', -21, 31, 18], ['grass', 22, 33, 14]],
  wheat: [['wheat', -24, -29, 22], ['wheat', 2, -39, 18], ['wheat', 26, -28, 22], ['wheat', -38, 4, 20], ['wheat', 38, 4, 20], ['wheat', -22, 30, 22], ['wheat', 22, 30, 22]],
  ore: [['peak', -22, -27, 28], ['peak', 22, -28, 26], ['peak', -36, 9, 22], ['peak', 36, 9, 24], ['peak', 0, 35, 22]],
  desert: [['dune', -26, -24, 24], ['cactus', 22, -28, 20], ['dune', -30, 14, 22], ['dune', 0, -4, 26], ['dune', 30, 16, 24], ['cactus', -10, 34, 18], ['dune', 18, 36, 18]],
};

const UI = {
  mode: null, modal: null, modalKey: '', devType: null, menuTab: 'local',
  viewer: null, revealed: null, hideOver: false, preview: false,
  tradeOpen: false, give: emptyRes(), get: emptyRes(),
  discardSel: emptyRes(), plentySel: emptyRes(), monoSel: null,
  known: null, lastRollSeq: null, prevHand: null, prevDev: null, rolling: false,
  setup: null, fails: 0, toastT: null, boardSig: '',
};
let botTimer = null;

/* ---------- helpers ---------- */
function el(tag, attrs, parent) {
  const e = document.createElementNS(SVGNS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
function hexPoints(cx, cy, s) {
  const pts = [];
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 180) * (60 * k - 90);
    pts.push((cx + s * Math.cos(a)).toFixed(1) + ',' + (cy + s * Math.sin(a)).toFixed(1));
  }
  return pts.join(' ');
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function icon(id, cls = '') { return `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true"><use href="#ic-${id}"/></svg>`; }
function isYou(pid) { return /^you$/i.test(G.players[pid].name.trim()); }
function pc(pid) { return SEAT_COLORS[G.players[pid].color]; }
function pname(pid) { return `<b class="pn" style="color:${pc(pid).text}">${esc(G.players[pid].name)}</b>`; }
function fmt(s) {
  return esc(s).replace(/\{p(\d+)\}/g, (_, i) => (G.players[+i] ? pname(+i) : '?')).replace(/\{r:(\w+)\}/g, (_, r) => icon(r, 'inl'));
}
function chips(r) {
  const out = RES.filter(k => r[k] > 0).map(k => `<span class="chip">${icon(k)}<b>${r[k]}</b></span>`).join('');
  return out || '<span class="muted">nothing</span>';
}
function costIcons(c) { return RES.flatMap(r => Array(c[r] || 0).fill(icon(r))).join(''); }
function cardCount(p) { return p.nCards ?? sumRes(p.res); }
function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }
function load(k) { try { const s = localStorage.getItem(k); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
function toast(html, ms = 2400) {
  const t = $('#toast');
  t.innerHTML = html;
  t.classList.add('show');
  clearTimeout(UI.toastT);
  UI.toastT = setTimeout(() => t.classList.remove('show'), ms);
}
function setHTML(sel, html) { const e = typeof sel === 'string' ? $(sel) : sel; if (e._h !== html) { e.innerHTML = html; e._h = html; } }
function inviteLink(code) {
  if (!/^https?:$/.test(location.protocol)) return '';
  return location.href.split('#')[0] + '#join=' + code;
}
function copyText(text, okMsg) {
  const fallback = () => { window.prompt('Copy this:', text); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast(okMsg, 1800), fallback);
  else fallback();
}
function refresh() { if (G) render(true); else renderModal(true); }

/* ---------- who acts, who watches ---------- */
function humans() { return G.players.filter(p => !p.bot).map(p => p.id); }
function actor() {
  if (!G || G.phase === 'over') return null;
  if (G.stage === 'discard') {
    const h = Object.keys(G.pendingDiscards).map(Number).find(id => !G.players[id].bot);
    return h === undefined ? null : h;
  }
  if (G.offer) return G.offer.to[G.offer.idx];
  return G.players[G.cur].bot ? null : G.cur;
}
function viewer() {
  if (online()) return NET.seat;
  const a = actor();
  if (a !== null) UI.viewer = a;
  if (UI.viewer === null || !G.players[UI.viewer] || G.players[UI.viewer].bot) UI.viewer = humans()[0] ?? null;
  return UI.viewer;
}
function homeSeat() { return online() ? NET.seat : (humans()[0] ?? 0); }
function needsPass() {
  if (online()) return false;
  const a = actor();
  return a !== null && humans().length > 1 && UI.revealed !== a;
}
function myTurn() {
  if (!G || G.phase === 'over') return false;
  if (online()) return G.cur === NET.seat && !G.offer && G.stage !== 'discard' && G.phase !== 'over';
  const a = actor();
  return a !== null && a === G.cur && !G.offer && G.stage !== 'discard' && !needsPass();
}
function discardSeat() { return online() ? NET.seat : actor(); }

/* ---------- actions (local, host, or sent to host) ---------- */
const ACT_FNS = {
  setupSettlement: v => setupPlaceSettlement(+v), setupRoad: e => setupPlaceRoad(+e),
  roll: () => rollDice(), end: () => endTurn(),
  road: e => buildRoad(+e), settlement: v => buildSettlement(+v), city: v => buildCity(+v), dev: () => buyDev(),
  bank: (a, b) => bankTrade(a, b), bankMulti: (g, w) => bankTradeMulti(g, w),
  knight: () => playKnight(), roadBuilding: () => playRoadBuilding(), plenty: (a, b) => playYearOfPlenty(a, b), monopoly: r => playMonopoly(r),
  robber: h => moveRobber(+h), steal: p => steal(+p),
  propose: (give, get) => proposeTrade(give, get), execTrade: p => executeTrade(+p),
  cancelTrade: () => { if (!G.trade) return false; G.trade = null; return true; },
};
/* ---------- turn timer ----------
   1:00 a turn (half that for a build-phase step); every build or completed trade adds 15 seconds.
   The host (or the one computer in a local game) keeps the clock in G.timer.deadline; friends get the
   time left with each update and count down on their own clock. When time runs out, the game finishes
   only what must happen (roll, robber, discards) the way a bot would, then ends the turn. */
const TURN_MS = (+new URLSearchParams(location.search).get('turnsecs') || 60) * 1000; // ?turnsecs= shortens it for tests
const BUILD_MS = TURN_MS / 2, BONUS_MS = 15000;
const TIMER_BONUS = ['road', 'settlement', 'city', 'dev', 'bank', 'bankMulti', 'execTrade'];
function timerSig() { return G.phase === 'setup' ? 's' + G.setupIdx : `${G.turn}:${G.cur}:${G.stage === 'special' ? 'b' : 't'}`; }
function timerTick() { // a fresh clock for every turn, on the computer that runs the game
  if (!G || NET.role === 'client' || UI.preview) return;
  const t = G.timer || (G.timer = { on: false });
  const sig = timerSig();
  if (t.sig !== sig) { t.sig = sig; t.deadline = Date.now() + (G.stage === 'special' ? BUILD_MS : TURN_MS); }
}
function timeLeft() {
  if (!G || !G.timer || !G.timer.on || G.phase === 'over' || UI.preview) return null;
  const dl = NET.role === 'client' ? UI.clientDeadline : G.timer.deadline;
  return dl ? Math.max(0, dl - Date.now()) : null;
}
// Is a person (not a bot) the one holding the game up right now?
function humanHolds() {
  if (G.offer) return !G.players[G.offer.to[G.offer.idx]].bot;
  if (G.stage === 'discard') return Object.keys(G.pendingDiscards).some(id => !G.players[id].bot);
  return !G.players[G.cur].bot;
}
function timeUp() {
  const sig = timerSig(), who = G.cur, human = !G.players[who].bot;
  if (human && !G.offer) log(`{p${who}} ran out of time.`);
  for (let guard = 0; guard < 30 && G.phase !== 'over' && timerSig() === sig; guard++) {
    if (G.offer) { // a bot asked someone who did not answer: decline, and give the next person 15 seconds
      if (G.players[G.offer.to[G.offer.idx]].bot) break;
      answerOffer(false); G.timer.deadline = Date.now() + BONUS_MS; break;
    }
    if (G.stage === 'discard') {
      const ids = Object.keys(G.pendingDiscards).map(Number).filter(id => !G.players[id].bot);
      if (!ids.length) break;
      ids.forEach(id => discard(id, botDiscardChoice(id, G.pendingDiscards[id])));
      continue;
    }
    if (!human) break; // a bot's turn carries on by itself
    if (G.phase === 'setup') { if (G.setupStep === 'settlement') setupPlaceSettlement(bestSetupVertex(who)); else setupPlaceRoad(bestSetupRoad(who)); continue; }
    if (G.stage === 'preroll') rollDice();
    else if (G.stage === 'robber') moveRobber(botRobberHex(who));
    else if (G.stage === 'steal') steal(botStealTarget(who));
    else if (G.stage === 'roadbuild') { G.freeRoads = 0; G.stage = G.rbReturn; }
    else if (G.stage === 'main' || G.stage === 'special') { G.trade = null; endTurn(); }
    else break;
  }
  UI.mode = null; UI.tradeOpen = false;
  render(true);
}
function renderTimer() {
  const left = timeLeft(), box = $('#turnTimer');
  if (left === null) { if (box.className) { box.className = ''; box.dataset.act = ''; setHTML(box, ''); } return null; }
  const s = Math.ceil(left / 1000), boss = NET.role !== 'client';
  box.className = 'on' + (s <= 10 ? ' low' : '') + (myTurn() ? ' mine' : '') + (boss ? ' boss' : '');
  box.dataset.act = boss ? 'timerToggle' : '';
  box.title = boss ? 'Time left this turn. Click to turn the timer off.' : 'Time left this turn. Each build or trade adds 15 seconds.';
  setHTML(box, `${icon('clock')}<span>${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</span>`);
  return left;
}
setInterval(() => {
  if (!G) return;
  const now = Date.now();
  // A paused game (menu open on this computer, host reopening the room) does not use up anyone's time.
  if (NET.role !== 'client' && G.timer && G.timer.deadline && UI.lastTick && paused()) G.timer.deadline += now - UI.lastTick;
  UI.lastTick = now;
  const left = renderTimer();
  if (left === 0 && NET.role !== 'client' && !paused() && humanHolds()) timeUp();
}, 250);

function applyAct(seat, name, args) {
  if (!G || seat === null || seat === undefined) return false;
  if (name === 'chat') return !!G.players[seat] && addChat(seat, args[0]); // anyone, any time, even after the game
  if (G.phase === 'over') return false;
  if (name === 'discard') return !!G.pendingDiscards[seat] && discard(seat, cleanRes(args[0]));
  if (name === 'answerOffer') return !!G.offer && G.offer.to[G.offer.idx] === seat && answerOffer(!!args[0]);
  if (name === 'respond') {
    const pid = online() ? seat : +args[0];
    return !!G.players[pid] && respondTrade(pid, !!args[1]);
  }
  const fn = ACT_FNS[name];
  if (!fn || seat !== G.cur || G.players[seat].bot) return false;
  const ok = !!fn(...args);
  if (ok && TIMER_BONUS.includes(name) && G.timer && G.timer.deadline) G.timer.deadline += BONUS_MS; // building or trading buys time
  return ok;
}
function act(name, ...args) {
  if (NET.role === 'client') { netSend({ t: 'act', name, args }); return; }
  const seat = online() ? NET.seat : name === 'respond' ? +args[0] : name === 'chat' ? viewer() : actor();
  applyAct(seat, name, args);
  render(true);
}

/* ---------- board ---------- */
function boardSig() { return G.hexes.map(h => h.res + h.num).join() + '|' + G.harbors.map(h => h.e + h.type).join(); }
function renderStatic() {
  const svg = $('#board');
  svg.innerHTML = '';
  svg.setAttribute('viewBox', TOPO.view.join(' '));
  svg.style.setProperty('--board-ratio', `${TOPO.view[2]} / ${TOPO.view[3]}`);
  const ly = {};
  ['Beach', 'Harbor', 'Tiles', 'Dim', 'Fx', 'Roads', 'Build', 'Robber', 'Hot'].forEach(n => (ly[n] = el('g', { id: 'ly' + n }, svg)));
  TOPO.hexes.forEach(h => el('polygon', { points: hexPoints(h.x, h.y, HEX_SIZE), class: 'beach' }, ly.Beach));
  G.harbors.forEach(hb => {
    const ed = TOPO.edges[hb.e];
    const hx = TOPO.hexes[ed.hexes[0]];
    let nx = ed.x - hx.x, ny = ed.y - hx.y;
    const L = Math.hypot(nx, ny); nx /= L; ny /= L;
    const cx = ed.x + nx * 38, cy = ed.y + ny * 38;
    const g = el('g', { class: 'harbor' }, ly.Harbor);
    ed.v.forEach(vi => {
      const v = TOPO.vertices[vi];
      el('line', { x1: v.x, y1: v.y, x2: cx, y2: cy, class: 'pier' }, g);
      el('line', { x1: v.x, y1: v.y, x2: cx, y2: cy, class: 'pier-planks' }, g);
    });
    el('circle', { cx, cy, r: 18, class: 'hbc' }, g);
    if (hb.type === 'any') el('text', { x: cx, y: cy + 0.5, class: 'hbt' }, g).textContent = '3:1';
    else {
      el('use', { href: '#ic-' + hb.type, x: cx - 8.5, y: cy - 15, width: 17, height: 17 }, g);
      el('text', { x: cx, y: cy + 9.5, class: 'hbt sm' }, g).textContent = '2:1';
    }
    el('title', {}, g).textContent = hb.type === 'any' ? 'Harbor: trade 3 of a kind for 1' : `Harbor: trade 2 ${RES_NAME[hb.type]} for 1`;
  });
  TOPO.hexes.forEach(h => {
    const hx = G.hexes[h.id];
    const g = el('g', { class: 'tile t-' + hx.res }, ly.Tiles);
    el('polygon', { points: hexPoints(h.x, h.y, HEX_SIZE - 1), class: 'hexbg' }, g);
    el('polygon', { points: hexPoints(h.x, h.y, HEX_SIZE - 4), class: 'hexin' }, g);
    (DECOR[hx.res] || []).forEach(([sym, dx, dy, s]) =>
      el('use', { href: '#d-' + sym, x: h.x + dx - s / 2, y: h.y + dy - s / 2, width: s, height: s }, g));
    if (hx.num) {
      const red = hx.num === 6 || hx.num === 8;
      const t = el('g', { class: 'token' + (red ? ' red' : ''), filter: 'url(#fShadow)' }, g);
      el('circle', { cx: h.x, cy: h.y, r: 19, class: 'tk' }, t);
      el('text', { x: h.x, y: h.y - 3 }, t).textContent = hx.num;
      const p = PIPS(hx.num);
      for (let i = 0; i < p; i++) el('circle', { cx: h.x + (i - (p - 1) / 2) * 4.4, cy: h.y + 10.5, r: 1.6, class: 'pip' }, t);
    }
    el('title', {}, g).textContent = TERRAIN_NAME[hx.res] + (hx.res === 'desert' ? '' : ` (${RES_NAME[hx.res]})`) + (hx.num ? `, rolls ${hx.num}` : '');
  });
  UI.known = null;
  UI.boardSig = boardSig();
}

function renderPieces() {
  const lr = $('#lyRoads'), lb = $('#lyBuild');
  lr.innerHTML = ''; lb.innerHTML = '';
  const fresh = UI.known === null;
  const known = UI.known || new Set();
  const next = new Set();
  for (const k in G.roads) {
    const c = pc(G.roads[k]);
    const ed = TOPO.edges[k];
    const a = TOPO.vertices[ed.v[0]], b = TOPO.vertices[ed.v[1]];
    const pts = { x1: a.x + (b.x - a.x) * 0.17, y1: a.y + (b.y - a.y) * 0.17, x2: a.x + (b.x - a.x) * 0.83, y2: a.y + (b.y - a.y) * 0.83 };
    const key = 'r' + k;
    next.add(key);
    const g = el('g', { class: !fresh && !known.has(key) ? 'pop' : '' }, lr);
    el('line', { ...pts, stroke: c.dark, class: 'road-o' }, g);
    el('line', { ...pts, stroke: c.main, class: 'road-i' }, g);
  }
  for (const k in G.buildings) {
    const bd = G.buildings[k];
    const c = pc(bd.p);
    const v = TOPO.vertices[k];
    const key = 'b' + k + bd.t;
    next.add(key);
    const outer = el('g', { transform: `translate(${v.x.toFixed(1)},${v.y.toFixed(1)})` }, lb);
    const g = el('g', { class: !fresh && !known.has(key) ? 'pop' : '', filter: 'url(#fShadow)' }, outer);
    el('path', { d: bd.t === 'c' ? CITY_PATH : SETTLE_PATH, fill: c.main, stroke: c.dark, 'stroke-width': 2.2, 'stroke-linejoin': 'round' }, g);
    if (bd.t === 'c') el('path', { d: 'M5 0h4v4H5zM-10 3h5v7h-5z', fill: c.dark, opacity: 0.55 }, g);
    else el('path', { d: 'M-2.5 9V3h5v6z', fill: c.dark, opacity: 0.55 }, g);
  }
  UI.known = next;
}

function renderRobber() {
  const d = $('#lyDim'), r = $('#lyRobber');
  d.innerHTML = ''; r.innerHTML = '';
  const h = TOPO.hexes[G.robber];
  el('polygon', { points: hexPoints(h.x, h.y, HEX_SIZE - 1), class: 'dim' }, d);
  const g = el('g', { transform: `translate(${(h.x - 30).toFixed(1)},${(h.y + 4).toFixed(1)})`, filter: 'url(#fShadow)' }, r);
  el('ellipse', { cx: 0, cy: 15, rx: 11, ry: 3.5, class: 'rb-shadow' }, g);
  el('path', { d: ROBBER_BODY, class: 'rb-body' }, g);
  el('circle', { cx: 0, cy: -11, r: 6.5, class: 'rb-body' }, g);
}

function hotSpots(pid) {
  if (G.phase === 'setup') return G.setupStep === 'settlement' ? { v: legalSettlementSpots(pid, true) } : { e: legalRoadSpots(pid, G.lastSetupV) };
  if (G.stage === 'robber') return { h: G.hexes.map((_, i) => i).filter(i => i !== G.robber) };
  if (G.stage === 'roadbuild') return { e: legalRoadSpots(pid) };
  if (buildStage()) {
    if (UI.mode === 'road') return { e: legalRoadSpots(pid) };
    if (UI.mode === 'settlement') return { v: legalSettlementSpots(pid, false) };
    if (UI.mode === 'city') return { c: legalCitySpots(pid) };
  }
  return null;
}

function renderHot() {
  const ly = $('#lyHot');
  ly.innerHTML = '';
  if (!myTurn() || currentModal()) return;
  const pid = G.cur;
  ly.setAttribute('style', `--pc:${pc(pid).hot || pc(pid).main}`);
  const s = hotSpots(pid);
  if (!s) return;
  (s.h || []).forEach(i => {
    const h = TOPO.hexes[i];
    el('polygon', { points: hexPoints(h.x, h.y, HEX_SIZE - 7), class: 'spot-h', 'data-hh': i }, ly);
  });
  (s.e || []).forEach(e => {
    const ed = TOPO.edges[e];
    const a = TOPO.vertices[ed.v[0]], b = TOPO.vertices[ed.v[1]];
    const at = f => ({ x1: a.x + (b.x - a.x) * f, y1: a.y + (b.y - a.y) * f, x2: a.x + (b.x - a.x) * (1 - f), y2: a.y + (b.y - a.y) * (1 - f) });
    el('line', { ...at(0.22), class: 'spot-e-bg' }, ly);
    el('line', { ...at(0.22), class: 'spot-e' }, ly);
    el('line', { ...at(0.15), class: 'hit-e', 'data-he': e }, ly);
  });
  (s.v || []).forEach(v => { const p = TOPO.vertices[v]; el('circle', { cx: p.x, cy: p.y, r: 9, class: 'spot', 'data-hv': v }, ly); });
  (s.c || []).forEach(v => { const p = TOPO.vertices[v]; el('circle', { cx: p.x, cy: p.y, r: 18, class: 'spot ring', 'data-hv': v }, ly); });
}

function rollFx() {
  if (UI.lastRollSeq === G.rollSeq) return;
  const first = UI.lastRollSeq === null;
  UI.lastRollSeq = G.rollSeq;
  if (first || !G.lastRoll) return;
  UI.rolling = true;
  setTimeout(() => { UI.rolling = false; const d = $('#dice'); if (d) d.classList.remove('rolling'); }, 700);
  const s = G.lastRoll.sum;
  if (s === 7) { toast(`${pname(G.lastRoll.by)} rolled a 7. The robber moves.`); return; }
  const fx = $('#lyFx');
  G.hexes.forEach((hx, i) => {
    if (hx.num !== s) return;
    const h = TOPO.hexes[i];
    const p = el('polygon', { points: hexPoints(h.x, h.y, HEX_SIZE - 3), class: 'glow' + (i === G.robber ? ' blocked' : '') }, fx);
    setTimeout(() => p.remove(), 1700);
  });
}

/* ---------- player quadrants ---------- */
function playerCard(p, vw) {
  const c = SEAT_COLORS[p.color];
  // Everyone sees public points. Only the card's owner sees their secret total with Victory Point
  // cards, shown as "5 (6)"; at the end of the game everyone's full total is revealed.
  const over = G.phase === 'over';
  const pub = publicVP(p.id), hid = p.id === vw || over ? hiddenVP(p.id) : 0;
  const secret = !over && hid ? `<em class="secret" title="Your total with your hidden Victory Point cards. Only you can see this.">(${pub + hid})</em>` : '';
  const n = cardCount(p);
  const isCur = p.id === G.cur && G.phase !== 'over' && !UI.preview;
  const tags = [
    p.bot && !p.botCover ? '<span class="tag">BOT</span>' : '',
    p.botCover ? '<span class="tag">BOT COVERING</span>' : '',
    p.remote && !p.bot ? '<span class="tag net">ONLINE</span>' : '',
    p.away ? '<span class="tag off">OFFLINE</span>' : '',
    p.id === vw ? '<span class="tag you">YOU</span>' : '',
  ].join('');
  const badges = (G.longestRoad === p.id ? `<span class="badge">${icon('road')}Longest Road</span>` : '') +
    (G.largestArmy === p.id ? `<span class="badge">${icon('knight')}Largest Army</span>` : '');
  const building = G.stage === 'special';
  const turn = isCur ? `<div class="turnflag">${p.bot ? 'Thinking<span class="dots"><i></i><i></i><i></i></span>' : building ? 'Building' : p.id === vw ? 'Your turn' : 'Their turn'}</div>` : '';
  let pill = '';
  const tr = G.trade;
  if (tr && tr.from !== p.id && tr.resp[p.id]) {
    const st = tr.resp[p.id];
    if (st === 'yes') pill = vw === tr.from ? `<button class="tpill yes" data-act="ptrade" data-p="${p.id}">${icon('trade')}Accepts. Click to trade</button>` : '<span class="tpill yes">Accepts</span>';
    else if (st === 'no' || st === 'cant') pill = '<span class="tpill no">Declines</span>'; // never why: hands are private
    else pill = '<span class="tpill ask">Deciding<span class="dots"><i></i><i></i><i></i></span></span>';
  } else if (tr && tr.from === p.id) pill = '<span class="tpill ask">Offering a trade</span>';
  const cover = NET.role === 'host' && p.away && !p.bot ? `<button class="btn sm" data-act="cover" data-p="${p.id}">Let a bot play for now</button>` : '';
  return `<div class="pcard ${isCur ? 'cur' : ''} ${p.id === vw ? 'me' : ''} ${p.away ? 'away' : ''}" style="--pc:${c.main};--pcd:${c.dark};--pci:${c.ink || '#fff'}">
    <div class="pc-head">
      <div class="av">${esc(p.name.slice(0, 1).toUpperCase())}</div>
      <div class="pc-name"><div class="nm">${esc(p.name)}</div><div class="tags">${tags}</div></div>
      <div class="pc-vp"><b>${over ? pub + hid : pub}${secret}</b><span>VP</span></div>
    </div>
    <div class="pc-stats">
      <span title="Resource cards in hand${n > 7 ? ': more than 7, so a 7 makes them discard half' : ''}" class="st-res ${n > 7 ? 'hot' : ''}">${icon('star')}<b>${n}</b></span>
      <span title="Development cards in hand" class="st-dev">${icon('dev')}<b>${p.dev.length}</b></span>
      <span title="Knights played" class="st-knight">${icon('knight')}<b>${p.knights}</b></span>
      <span title="Longest road (segments)" class="st-road">${icon('road')}<b>${p.lrLen}</b></span>
    </div>
    ${badges ? `<div class="pc-badges">${badges}</div>` : ''}${pill ? `<div class="pc-trade">${pill}</div>` : ''}${turn}${cover}
  </div>`;
}
function renderSlots(vw) {
  const n = G.players.length, base = homeSeat(), order = SLOT_ORDERS[n];
  const html = { bl: '', ml: '', tl: '', tr: '', mr: '', br: '' };
  G.players.forEach(p => { html[order[(p.id - base + n) % n]] = playerCard(p, vw); });
  for (const k in html) setHTML('#slot-' + k, html[k]);
  document.body.classList.toggle('crowd', n >= 5);
}

function renderFeed(vw) {
  const box = $('#log');
  const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  const ci = $('#chatIn');
  ci.disabled = !!UI.preview;
  ci.placeholder = UI.preview ? 'Chat opens when the game starts' : 'Chat: type and press Enter';
  box.innerHTML = G.log.slice(-160).map(e => {
    if (e.chat !== undefined && G.players[e.chat]) {
      const c = pc(e.chat);
      return `<div class="le chat" style="--pc:${c.main}"><b class="pn" style="color:${c.text}">${esc(G.players[e.chat].name)}:</b> ${esc(e.t)}</div>`;
    }
    const txt = e.p && e.w && e.w.includes(vw) ? e.p : e.t;
    return `<div class="le ${e.turn ? 'turn' : ''}">${fmt(txt)}</div>`;
  }).join('');
  if (stick) box.scrollTop = box.scrollHeight;
}

function renderBank() {
  const cost = (k, label) => `<div class="crow"><span>${label}</span><span class="grow"></span>${costIcons(COST[k])}</div>`;
  setHTML('#bankBox', `<div class="ptitle">Bank <span class="goal">First to ${G.cfg.vpTarget} wins</span></div>
    <div class="bank">${RES.map(r => `<span class="chip ${G.bank[r] <= 3 ? 'low' : ''}" title="${RES_NAME[r]} left">${icon(r)}<b>${G.bank[r]}</b></span>`).join('')}
    <span class="chip" title="Development cards left">${icon('dev')}<b>${G.devDeck.length}</b></span></div>
    <div class="ptitle costs-t">Costs</div>
    <div class="costs">${cost('road', 'Road')}${cost('settlement', 'Settlement')}${cost('city', 'City')}${cost('dev', 'Dev card')}</div>`);
}
/* ---------- dice tracker: opens from the top bar, updates live for everyone ----------
   Like a casino board: the last rolls, then every total with how often it came up, its share,
   and the share fair dice give (the white line). HOT and COLD flag totals well off fair. */
const DICE_WAYS = [1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1]; // ways to roll 2 through 12 with two dice
function renderDiceStats() {
  const box = $('#diceStats');
  if (!UI.diceOpen || !G || UI.preview) { if (box.className) { box.className = ''; setHTML(box, ''); } return; }
  const N = G.diceHist.reduce((a, b) => a + b, 0);
  const last = (G.rolls || []).slice(-20).reverse();
  const max = Math.max(1, ...G.diceHist.slice(2), ...DICE_WAYS.map(w => N * w / 36));
  const rows = DICE_WAYS.map((w, i) => {
    const n = i + 2, c = G.diceHist[n], p = w / 36;
    const z = N ? (c - N * p) / Math.sqrt(N * p * (1 - p)) : 0;
    const tag = N >= 12 && z >= 1.5 ? '<span class="ds-hot">HOT</span>' : N >= 12 && z <= -1.5 ? '<span class="ds-cold">COLD</span>' : '<span></span>';
    return `<div class="ds-row ${n === 7 ? 'seven' : ''}" title="${n}: ${c} of ${N} rolls. Fair dice average ${(N * p).toFixed(1)}.">
      <b class="ds-n">${n}</b><span class="ds-c">${c}</span>
      <div class="ds-track"><i class="ds-bar" style="width:${(c / max * 100).toFixed(1)}%"></i>${N ? `<i class="ds-fair" style="left:${(N * p / max * 100).toFixed(1)}%"></i>` : ''}</div>
      <span class="ds-pct">${N ? (c / N * 100).toFixed(1) + '%' : '-'}</span><span class="ds-fairpct">${(p * 100).toFixed(1)}%</span>${tag}</div>`;
  }).join('');
  const chips = last.map((s, i) => `<span class="ds-chip ${s === 7 ? 'seven' : s === 6 || s === 8 ? 'red' : ''} ${i === 0 ? 'newest' : ''}">${s}</span>`).join('');
  // Fairness check on this game's rolls (chi-square against fair dice, Wilson-Hilferty p-value).
  let verdict = `<span class="muted">Fairness check starts after 30 rolls (${N} so far).</span>`;
  if (N >= 30) {
    const chi = DICE_WAYS.reduce((s, w, i) => { const e = N * w / 36; return s + (G.diceHist[i + 2] - e) ** 2 / e; }, 0);
    const z = (Math.cbrt(chi / 10) - (1 - 2 / 90)) / Math.sqrt(2 / 90);
    const pv = 0.5 * erfc(z / Math.SQRT2);
    verdict = pv >= 0.01 ? `<span class="ok">Fairness check: these ${N} rolls look normal for fair dice</span> <span class="muted">(p = ${pv.toFixed(2)}; anything above 0.01 is normal).</span>`
      : `<span class="bad">Fairness check: an unusual run</span> <span class="muted">(p = ${pv.toFixed(3)}): fair dice do this in about 1 game in ${Math.round(1 / pv)}.</span>`;
  }
  const balanced = G.cfg.dice === 'balanced';
  const mode = NET.role === 'client'
    ? `<div class="ds-mode muted xs">${balanced ? 'Balanced dice: every combination once per 30 rolls, in random order.' : 'Real random dice: every roll independent.'} The host chooses.</div>`
    : `<div class="ds-mode"><span class="muted xs">Dice</span>${seg('diceMode', balanced ? 1 : 0, [[0, 'Real random'], [1, 'Balanced']])}
      <span class="muted xs">${balanced ? 'All 36 combinations once each before a reshuffle.' : 'Every roll independent, like real dice.'}</span></div>`;
  box.className = 'show';
  setHTML(box, `<div class="ds-head"><b>${icon('dice')}Dice tracker</b><span class="muted xs">${N} roll${N === 1 ? '' : 's'} this game</span><button class="tp-x" data-act="diceStats" title="Close (Esc)">${icon('close')}</button></div>
    ${mode}
    <div class="ds-last"><span class="ds-lbl">Last rolls</span>${chips || '<span class="muted xs">No rolls yet</span>'}</div>
    <div class="ds-cols"><span>Roll</span><span>Times</span><span></span><span>Share</span><span>Fair</span><span></span></div>
    ${rows}
    <p class="xs ds-verdict">${verdict}</p>
    <p class="muted xs ds-foot">White line: what fair dice average after ${N} roll${N === 1 ? '' : 's'}. HOT and COLD mark totals well above or below it; over a single game, swings like that are normal.</p>`);
}
function erfc(x) { // complementary error function (Numerical Recipes approximation, accurate to about 1e-7)
  const t = 1 / (1 + 0.5 * Math.abs(x));
  const y = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? y : 2 - y;
}

/* ---------- top bar ---------- */
function statusText() {
  if (UI.preview) return UI.modal === 'peek' ? 'Choosing a board' : 'Set up a game';
  if (G.phase === 'over') return `${pname(G.winner)} ${isYou(G.winner) ? 'win' : 'wins'} the game!`;
  if (G.stage === 'discard') return `A 7! Waiting for ${Object.keys(G.pendingDiscards).map(Number).map(pname).join(', ')} to discard`;
  if (G.offer) return `${pname(G.offer.from)} is offering a trade`;
  if (!myTurn()) {
    const p = G.players[G.cur];
    if (p.away && !p.bot) return `Waiting for ${pname(G.cur)} to reconnect`;
    if (G.phase === 'setup') return `${pname(G.cur)} is placing a ${G.setupStep}`;
    if (G.stage === 'special') return `${pname(G.cur)} may build before the next turn`;
    return `${pname(G.cur)} is playing`;
  }
  if (G.phase === 'setup') {
    const round = G.setupIdx < G.players.length ? 'first' : 'second';
    return G.setupStep === 'settlement' ? `Place your ${round} settlement` : 'Place a road touching it';
  }
  switch (G.stage) {
    case 'preroll': return 'Your turn: roll the dice';
    case 'robber': return 'Click a hex to move the robber';
    case 'steal': return 'Choose who to rob';
    case 'roadbuild': return `Place ${G.freeRoads} free road${G.freeRoads > 1 ? 's' : ''}`;
    case 'special':
      if (UI.mode) return `Click a glowing spot for your ${UI.mode} (Esc cancels)`;
      return 'Build phase: build or buy a card, then click Done';
    case 'main':
      if (UI.mode) return `Click a glowing spot for your ${UI.mode} (Esc cancels)`;
      if (G.trade && G.trade.from === G.cur) {
        const v = Object.values(G.trade.resp);
        if (v.every(x => x === 'no' || x === 'cant')) return 'Everyone declined your offer';
        if (v.includes('yes')) return 'Offer accepted. Pick who to trade with';
        return 'Offer sent. Waiting for answers';
      }
      if (UI.tradeOpen) return 'Pick cards to give and get';
      return 'Trade, build, or end your turn';
  }
  return '';
}
function renderTop() {
  const mine = myTurn();
  setHTML('#status', `<div class="pill ${mine ? 'mine' : ''}" style="--pc:${pc(G.cur).main}"><span class="sdot"></span><span>${statusText()}</span></div>`);
  const speed = NET.role === 'client' ? '' : `<button class="btn ghost" data-act="speed" title="How fast bots play">Bots: ${SPEED_LABEL[G.cfg.speed] || 'Normal'}</button>
    <button class="btn ghost" data-act="timerToggle" title="Turn timer: 1:00 a turn, each build or trade adds 15 seconds">Timer: ${G.timer && G.timer.on ? 'On' : 'Off'}</button>`;
  let net = '';
  if (NET.role === 'host') net = `<button class="chip room" data-act="${inviteLink(NET.code) ? 'copyInvite' : 'copyCode'}" title="${inviteLink(NET.code) ? 'Copy the invite link' : 'Copy the room code'}">${icon('link')}Room <b>${NET.code}</b>${NET.status === 'open' ? '' : ' <span class="bad">offline</span>'}</button>`;
  if (NET.role === 'client') {
    net = NET.status === 'lost' || NET.status === 'error'
      ? `<button class="chip room lost" data-act="rejoin">Disconnected. Rejoin</button>`
      : `<span class="chip room">${icon('link')}Room <b>${NET.code}</b></span>`;
  }
  const nRolls = G.diceHist.reduce((a, b) => a + b, 0);
  const diceBtn = UI.preview ? '' : `<button class="btn ghost ${UI.diceOpen ? 'active' : ''}" data-act="diceStats" title="Dice tracker: every total and how often it came up">${icon('dice')}<b>${G.lastRoll ? G.lastRoll.sum : '-'}</b><span class="muted xs">${nRolls}</span></button>`;
  setHTML('#topRight', `${net}${diceBtn}${speed}
    <button class="btn ghost icon" data-act="rules" title="Rules">${icon('help')}</button>
    <button class="btn ghost icon" data-act="fullscreen" title="Full screen (F)">${icon(document.fullscreenElement ? 'shrink' : 'expand')}</button>
    <button class="btn ghost" data-act="newgame">Menu</button>`);
}

/* ---------- dock ---------- */
const PIP_POS = {
  1: [[12, 12]], 2: [[7, 7], [17, 17]], 3: [[7, 7], [12, 12], [17, 17]],
  4: [[7, 7], [17, 7], [7, 17], [17, 17]], 5: [[7, 7], [17, 7], [12, 12], [7, 17], [17, 17]],
  6: [[7, 6.5], [17, 6.5], [7, 12], [17, 12], [7, 17.5], [17, 17.5]],
};
function dieSVG(n, cls) {
  return `<svg class="die ${cls}" viewBox="0 0 24 24"><rect x="1" y="1" width="22" height="22" rx="5"/>${(PIP_POS[n] || []).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2"/>`).join('')}</svg>`;
}
function renderDice() {
  const d = G.dice || [0, 0];
  const can = myTurn() && G.phase === 'main' && G.stage === 'preroll';
  const stale = G.stage === 'preroll' || G.phase !== 'main';
  $('#diceArea').innerHTML = `<div class="drow"><div id="dice" class="${UI.rolling ? 'rolling' : ''} ${stale ? 'stale' : ''}">${dieSVG(d[0], 'a')}${dieSVG(d[1], 'b')}</div>
    <div class="dsum ${stale ? 'stale' : ''}">${G.dice ? d[0] + d[1] : ''}</div></div>
    <button class="btn primary roll ${can ? 'ready' : ''}" data-act="roll" ${can ? '' : 'disabled'} title="Roll (R)">${icon('dice')}Roll</button>`;
}

function renderHand(vw) {
  const box = $('#handArea');
  if (vw === null) { box.innerHTML = '<div class="muted spect">Spectating. Every seat is a bot.</div>'; return; }
  const p = G.players[vw];
  const prev = UI.prevHand && UI.prevHand.pid === vw ? UI.prevHand.res : null;
  const picking = tradeEditing() && vw === G.cur;
  const cards = RES.map(r => {
    const bump = prev && p.res[r] > prev[r] ? 'bump' : '';
    if (!picking) {
      return `<div class="card c-${r} ${p.res[r] ? '' : 'zero'} ${bump}" title="${RES_NAME[r]}">
        ${icon(r)}<span class="cname">${RES_NAME[r]}</span><span class="cnt">${p.res[r]}</span></div>`;
    }
    const left = p.res[r] - UI.give[r];
    const rate = tradeRatio(vw, r);
    return `<button class="card pickable c-${r} ${left ? '' : 'zero'} ${bump}" data-act="giveAdd" data-r="${r}" ${left > 0 && !UI.get[r] ? '' : 'disabled'} title="Offer 1 ${RES_NAME[r]}">
      ${icon(r)}<span class="cname">${RES_NAME[r]}</span><span class="cnt">${left}</span><span class="rate ${rate < 4 ? 'port' : ''}">${rate}:1</span></button>`;
  }).join('');
  UI.prevHand = { pid: vw, res: { ...p.res } };
  if (UI.prevDev && UI.prevDev.pid === vw && p.dev.length === UI.prevDev.n + 1 && p.dev[p.dev.length - 1].turn === G.turn && G.cur === vw) {
    toast(`You drew ${DEV_NAME[p.dev[p.dev.length - 1].t]}`);
  }
  UI.prevDev = { pid: vw, n: p.dev.length };
  const groups = {};
  p.dev.forEach(d => {
    const g = groups[d.t] || (groups[d.t] = { n: 0, fresh: 0 });
    g.n++;
    if (d.turn >= G.turn) g.fresh++;
  });
  const devs = Object.keys(DEV_NAME).filter(t => groups[t]).map(t => {
    const g = groups[t];
    const ok = vw === G.cur && myTurn() && canPlayDev(vw, t);
    const wait = g.fresh && t !== 'vp' && g.fresh === g.n ? ' Bought this turn: you can play it from your next turn.' : '';
    return `<button class="dcard d-${t} ${ok ? 'ready' : ''}" data-act="devcard" data-t="${t}" title="${esc(DEV_DESC[t] + wait)}">
      ${icon(t === 'knight' ? 'knight' : t === 'vp' ? 'star' : 'dev')}<span class="dn">${DEV_NAME[t]}</span><span class="cnt">${g.n}</span>${g.fresh ? '<span class="new">New</span>' : ''}</button>`;
  }).join('');
  const label = humans().length > 1 && !online() && !isYou(vw) ? `${esc(p.name)}'s hand` : 'Your hand';
  box.innerHTML = `<div class="handlbl">${label} <span class="muted">${sumRes(p.res)} cards${p.dev.length ? `, ${p.dev.length} development` : ''}</span></div>
    <div class="hand">${cards}${devs ? '<div class="sep"></div>' + devs : ''}</div>`;
}

function renderActions() {
  const can = myTurn() && G.phase === 'main';
  const pid = G.cur;
  const b = (what, label, ic) => {
    const ok = can && canBuild(pid, what);
    const active = UI.mode === what;
    return `<button class="btn bld ${active ? 'active' : ''}" data-act="build" data-m="${what}" ${ok || active ? '' : 'disabled'} title="${label}">
      ${icon(ic)}<span>${label}</span><span class="costs">${costIcons(COST[what])}</span></button>`;
  };
  const mainOk = can && G.stage === 'main';
  const sbOk = can && G.stage === 'special';
  const box = $('#actions');
  box.style.setProperty('--pc', can ? pc(pid).main : '#f4c04e');
  setHTML(box, `${b('road', 'Road', 'road')}${b('settlement', 'Settlement', 'house')}${b('city', 'City', 'city')}${b('dev', 'Dev card', 'dev')}
    <button class="btn wide ${UI.tradeOpen && mainOk ? 'active' : ''}" data-act="trade" ${mainOk ? '' : 'disabled'} title="${sbOk ? 'No trading in the build phase' : 'Trade (T)'}">${icon('trade')}<span>Trade</span>${G.trade && G.trade.from === pid && mainOk ? '<i class="pingdot"></i>' : ''}</button>
    <button class="btn wide primary ${sbOk ? 'ready' : ''}" data-act="end" ${mainOk || sbOk ? '' : 'disabled'} title="${sbOk ? 'Finish building (E)' : 'End turn (E)'}">${icon(sbOk ? 'check' : 'next')}<span>${sbOk ? 'Done' : 'End turn'}</span></button>`);
}

/* ---------- trade panel: build offers, answer offers ---------- */
function tradeEditing() { return UI.tradeOpen && myTurn() && G.stage === 'main' && !(G.trade && G.trade.from === G.cur); }
function miniCards(r, act) {
  return RES.filter(k => r[k] > 0).map(k => `<button class="mcard c-${k}" ${act ? `data-act="${act}" data-r="${k}" title="Remove 1 ${RES_NAME[k]}"` : 'disabled'}>${icon(k)}<b>${r[k]}</b></button>`).join('');
}
function offerView(giveLbl, give, getLbl, get) {
  return `<div class="tp-offer"><div class="tp-side"><div class="tp-lbl">${giveLbl}</div><div class="tp-cards">${miniCards(give)}</div></div>
    <div class="tp-arrow">${icon('trade')}</div><div class="tp-side"><div class="tp-lbl">${getLbl}</div><div class="tp-cards">${miniCards(get)}</div></div></div>`;
}
function tradePanelHTML() {
  if (!G || G.phase === 'over' || UI.preview) return '';
  const me = online() ? NET.seat : actor();
  // 1) A bot asks me for a trade.
  if (G.offer && me !== null && G.offer.to[G.offer.idx] === me && !needsPass()) {
    const o = G.offer, can = hasRes(G.players[me].res, o.get);
    return `<div class="tp-head"><b>${pname(o.from)} wants to trade</b></div>
      ${offerView('You give', o.get, 'You get', o.give)}
      <div class="tp-foot"><span class="tp-hint">${can ? '' : 'You do not have those cards.'}</span>
      <button class="btn" data-act="offerNo">Decline</button><button class="btn primary" data-act="offerYes" ${can ? '' : 'disabled'}>Accept</button></div>`;
  }
  const t = G.trade;
  // 2) Another human offers everyone a trade (online).
  if (t && online() && t.from !== NET.seat && t.resp[NET.seat]) {
    const st = t.resp[NET.seat], can = hasRes(G.players[NET.seat].res, t.get);
    let foot;
    if (st === 'ask') foot = `<span class="tp-hint">${can ? '' : 'You do not have those cards.'}</span><button class="btn" data-act="respond" data-v="0">Decline</button><button class="btn primary" data-act="respond" data-v="1" ${can ? '' : 'disabled'}>Accept</button>`;
    else if (st === 'yes') foot = `<span class="tp-hint"><span class="ok">You accepted.</span> Waiting for ${pname(t.from)} to confirm.</span>`;
    else if (st === 'no') foot = '<span class="tp-hint">You declined.</span>';
    else foot = '<span class="tp-hint">You do not have those cards.</span>';
    return `<div class="tp-head"><b>${pname(t.from)} offers a trade</b></div>${offerView('You give', t.get, 'You get', t.give)}<div class="tp-foot">${foot}</div>`;
  }
  if (!UI.tradeOpen || !myTurn() || G.stage !== 'main') return '';
  const pid = G.cur;
  // 3) My offer is out: show who accepts.
  if (t && t.from === pid) {
    const rows = G.players.filter(o => o.id !== pid).map(o => {
      const st = t.resp[o.id];
      let right;
      if (st === 'yes') right = `<button class="btn primary sm" data-act="ptrade" data-p="${o.id}">Trade with ${esc(o.name)}</button>`;
      else if (st === 'no') right = '<span class="bad">Declines</span>';
      else if (st === 'cant') right = '<span class="bad">Declines</span>';
      else if (online()) right = '<span class="muted">Deciding<span class="dots"><i></i><i></i><i></i></span></span>';
      else right = `<button class="btn sm" data-act="presp" data-p="${o.id}" data-v="0">Decline</button><button class="btn sm" data-act="presp" data-p="${o.id}" data-v="1">Accept</button>`;
      return `<div class="tp-rline" style="--pc:${pc(o.id).main}"><span class="tp-dot"></span>${pname(o.id)}<span class="grow"></span>${right}</div>`;
    }).join('');
    const vals = Object.values(t.resp);
    const allNo = vals.every(v => v === 'no' || v === 'cant');
    const title = allNo ? 'Everyone declined' : vals.includes('yes') ? 'Offer accepted' : 'Offer sent';
    const sub = allNo ? 'Change the offer and try again.' : vals.includes('yes') ? 'Pick who to trade with.' : 'Waiting for answers.';
    return `<div class="tp-head"><b class="${allNo ? 'bad' : ''}">${title}</b><span class="muted xs">${sub}</span><button class="tp-x" data-act="trade" title="Hide (Esc)">${icon('close')}</button></div>
      ${offerView('You give', t.give, 'You get', t.get)}<div class="tp-resp">${rows}</div>
      <div class="tp-foot"><span class="tp-hint"></span><button class="btn ${allNo ? 'primary' : ''}" data-act="editOffer">Edit offer</button><button class="btn" data-act="cancelOffer">${allNo ? 'Start over' : 'Withdraw'}</button></div>`;
  }
  // 4) Build an offer.
  const give = UI.give, get = UI.get;
  const nGive = sumRes(give), nGet = sumRes(get);
  const playersOk = nGive > 0 && nGet > 0;
  const bank = bankTradeCheck(pid, give, get);
  let hint;
  if (!nGive && !nGet) hint = 'Bank rates are shown under each card in your hand.';
  else if (bank.ok) hint = `<span class="ok">The bank accepts this trade.</span>`;
  else if (bank.why) hint = bank.why;
  else hint = 'Pick what you want back.';
  return `<div class="tp-head"><b>Trade</b><span class="muted xs">Pick what you want, then click cards in your hand to give.</span><button class="tp-x" data-act="trade" title="Close (Esc)">${icon('close')}</button></div>
    <div class="tp-row get"><div class="tp-lbl">You get</div><div class="tp-cards">${miniCards(get, 'getRemove') || '<span class="tp-empty">Pick resources on the right</span>'}</div>
      <div class="tp-picker">${RES.map(r => `<button class="pk c-${r}" data-act="getAdd" data-r="${r}" ${give[r] ? 'disabled' : ''} title="Ask for 1 ${RES_NAME[r]}">${icon(r)}</button>`).join('')}</div></div>
    <div class="tp-row give"><div class="tp-lbl">You give</div><div class="tp-cards">${miniCards(give, 'giveRemove') || `<span class="tp-empty">Click cards in your hand below ${icon('down', 'inl')}</span>`}</div></div>
    <div class="tp-foot"><span class="tp-hint">${hint}</span>
      <button class="btn ghost" data-act="tradeClear" ${nGive || nGet ? '' : 'disabled'}>Clear</button>
      <button class="btn" data-act="bankDo" ${bank.ok ? '' : 'disabled'}>${icon('bank')}Trade with bank</button>
      <button class="btn primary" data-act="offerPlayers" ${playersOk ? '' : 'disabled'}>${icon('trade')}Offer to players</button></div>`;
}
// A pop-up for chat from someone else, so nobody has to watch the log.
function chatNews(vw) {
  let top = 0, last = null;
  for (const e of G.log) if (e.chat !== undefined && e.n > top) { top = e.n; last = e; }
  if (UI.chatSeen === undefined || UI.chatSeen > top) { UI.chatSeen = top; return; }
  if (top > UI.chatSeen && last && last.chat !== vw && G.players[last.chat]) toast(`${pname(last.chat)}: ${esc(last.t)}`, 3500);
  UI.chatSeen = top;
}
// The moment someone answers your offer, say so in a pop-up (the panel and their card update too).
function tradeNews(vw) {
  const t = G.trade, prev = UI.prevResp;
  UI.prevResp = t ? { id: t.id, resp: { ...t.resp } } : null;
  if (!t || !prev || prev.id !== t.id || vw !== t.from) return;
  const news = Object.keys(t.resp).filter(id => prev.resp[id] === 'ask' && t.resp[id] !== 'ask');
  if (!news.length) return;
  toast(news.map(id => `${pname(+id)} ${t.resp[id] === 'yes' ? '<b class="ok">accepts</b>' : '<b class="bad">declines</b>'}`).join(' &nbsp; '), 3000);
}
function renderTrade() {
  const box = $('#tradePanel');
  const html = tradePanelHTML();
  box.className = html ? 'show' : '';
  setHTML(box, html);
}

/* ---------- modals ---------- */
function forcedModal() {
  if (!G || UI.preview) return null;
  if (G.phase === 'over') return UI.hideOver ? null : 'over';
  if (online()) {
    const s = NET.seat;
    if (G.stage === 'discard' && G.pendingDiscards[s]) return 'discard';
    if (G.cur === s && G.stage === 'steal') return 'steal';
    return null;
  }
  const a = actor();
  if (a === null) return null;
  if (needsPass()) return 'pass';
  if (G.stage === 'discard' && G.pendingDiscards[a]) return 'discard';
  if (a === G.cur && G.stage === 'steal') return 'steal';
  return null;
}
function currentModal() {
  if (['newgame', 'rules', 'lobby', 'resume', 'peek'].includes(UI.modal)) return UI.modal;
  return forcedModal() || UI.modal;
}
function modalKey(type) {
  switch (type) {
    case 'discard': return 'discard:' + discardSeat() + ':' + G.pendingDiscards[discardSeat()];
    case 'offer': return 'offer:' + JSON.stringify(G.offer);
    case 'steal': return 'steal:' + G.stealFrom.join(',');
    case 'pass': return 'pass:' + actor();
    case 'dev': return 'dev:' + UI.devType;
    default: return type;
  }
}
function onModalOpen(type) {
  if (type === 'discard') UI.discardSel = emptyRes();
  if (type === 'dev') { UI.plentySel = emptyRes(); UI.monoSel = null; }
}
function renderModal(force) {
  const m = $('#modal');
  const type = currentModal();
  if (!type) {
    if (m.className !== 'hidden') { m.className = 'hidden'; m.innerHTML = ''; }
    UI.modalKey = '';
    return;
  }
  const key = modalKey(type);
  if (key === UI.modalKey && !force) return;
  const opening = key !== UI.modalKey;
  if (opening) onModalOpen(type);
  UI.modalKey = key;
  const focused = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.field : null;
  const scroll = m.firstElementChild ? m.firstElementChild.scrollTop : 0;
  m.className = type === 'pass' ? 'opaque' : type === 'peek' ? 'peek' : (UI.preview || type === 'lobby') ? 'deep' : '';
  m.innerHTML = `<div class="mbox m-${type} ${opening ? 'anim' : ''}" role="dialog">${MODALS[type]()}</div>`;
  if (!opening) m.firstElementChild.scrollTop = scroll;
  if (focused) { const f = m.querySelector(`[data-field="${focused}"]`); if (f) { f.focus(); const v = f.value; f.value = ''; f.value = v; } }
}

function stepper(group, r, val, max, sub) {
  return `<div class="stp"><div class="card sm c-${r}">${icon(r)}</div>${sub ? `<div class="muted xs">${sub}</div>` : ''}
    <div class="stp-row"><button class="sbtn" data-act="step" data-g="${group}" data-r="${r}" data-d="-1" ${val <= 0 ? 'disabled' : ''}>-</button>
    <b>${val}</b><button class="sbtn" data-act="step" data-g="${group}" data-r="${r}" data-d="1" ${val >= max ? 'disabled' : ''}>+</button></div></div>`;
}
function seg(act, cur, opts, extra = '') {
  return `<div class="seg">${opts.map(([v, label]) => `<button class="${cur === v ? 'on' : ''}" data-act="${act}" data-v="${v}" ${extra}>${label}</button>`).join('')}</div>`;
}

const MODALS = {
  discard() {
    const a = discardSeat(), p = G.players[a], need = G.pendingDiscards[a], sel = UI.discardSel, n = sumRes(sel);
    return `<h2>${pname(a)}, discard ${need} cards</h2>
      <p class="muted">A 7 was rolled and you hold ${sumRes(p.res)} cards. Choose ${need} to return to the bank.</p>
      <div class="pick">${RES.map(r => stepper('dsc', r, sel[r], Math.min(p.res[r], sel[r] + need - n), `of ${p.res[r]}`)).join('')}</div>
      <div class="mfoot"><span class="grow muted">${n} of ${need} chosen</span><button class="btn primary" data-act="discardOk" ${n === need ? '' : 'disabled'}>Discard</button></div>`;
  },
  steal() {
    return `<h2>Rob a player</h2><p class="muted">You take 1 random card from the player you pick.</p>
      <div class="who">${G.stealFrom.map(pid => `<button class="btn who-btn" data-act="steal" data-p="${pid}" style="--pc:${pc(pid).main}">
        ${pname(pid)}<span class="muted">${cardCount(G.players[pid])} cards</span></button>`).join('')}</div>`;
  },
  pass() {
    const a = actor();
    const why = G.stage === 'discard' ? 'A 7 was rolled and this hand must discard.' : G.offer ? 'A trade offer is waiting for this hand.'
      : G.stage === 'special' ? 'They can build before the next turn.' : 'Their turn is starting.';
    return `<h2>Pass to ${pname(a)}</h2><p class="muted">${why} Other hands stay hidden.</p>
      <div class="mfoot"><button class="btn primary" data-act="reveal">Show ${pname(a)}'s hand</button></div>`;
  },
  dev() {
    const t = UI.devType, vw = viewer();
    const why = devBlockReason(vw, t);
    let extra = '';
    if (t === 'plenty' && !why) {
      const sel = UI.plentySel, n = sumRes(sel);
      extra = `<div class="lbl">Pick 2 resources (${n} of 2)</div><div class="pick">${RES.map(r =>
        stepper('yop', r, sel[r], Math.min(G.bank[r], sel[r] + 2 - n), `${G.bank[r]} in bank`)).join('')}</div>`;
    }
    if (t === 'monopoly' && !why) {
      extra = `<div class="lbl">Pick a resource</div><div class="rrow">${RES.map(r =>
        `<button class="rbtn ${UI.monoSel === r ? 'sel' : ''}" data-act="mono" data-r="${r}">${icon(r)}<span>${RES_NAME[r]}</span></button>`).join('')}</div>`;
    }
    const ready = !why && (t !== 'plenty' || sumRes(UI.plentySel) === 2) && (t !== 'monopoly' || UI.monoSel);
    return `<div class="devhead d-${t}">${icon(t === 'knight' ? 'knight' : t === 'vp' ? 'star' : 'dev')}<h2>${DEV_NAME[t]}</h2></div>
      <p>${DEV_DESC[t]}</p>${extra}${why ? `<p class="warn">${why}</p>` : ''}
      <div class="mfoot"><button class="btn" data-act="closeModal">${why ? 'Close' : 'Cancel'}</button>
      ${why ? '' : `<button class="btn primary" data-act="playDev" ${ready ? '' : 'disabled'}>Play card</button>`}</div>`;
  },
  over() {
    const w = G.winner;
    const count = (pid, t) => Object.values(G.buildings).filter(b => b.p === pid && b.t === t).length;
    const rows = G.players.map(p => `<tr class="${p.id === w ? 'win' : ''}"><td>${pname(p.id)}</td>
      <td>${count(p.id, 's')}</td><td>${count(p.id, 'c')}</td><td>${G.longestRoad === p.id ? 2 : '-'}</td>
      <td>${G.largestArmy === p.id ? 2 : '-'}</td><td>${hiddenVP(p.id) || '-'}</td><td><b>${totalVP(p.id)}</b></td></tr>`).join('');
    const max = Math.max(1, ...G.diceHist.slice(2));
    const rolls = G.diceHist.reduce((a, b) => a + b, 0);
    const hist = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(n =>
      `<div class="hb"><i>${G.diceHist[n]}</i><div class="hbar" style="height:${(G.diceHist[n] / max) * 100}%"></div><span>${n}</span></div>`).join('');
    return `<h2 class="win-title">${pname(w)} ${isYou(w) ? 'win' : 'wins'}!</h2>
      <p class="muted">${Math.ceil(G.turn / G.players.length)} rounds, ${rolls} rolls.</p>
      <table class="score"><tr><th></th><th>Settlements</th><th>Cities</th><th>Road</th><th>Army</th><th>VP cards</th><th>Total</th></tr>${rows}</table>
      <div class="lbl">Dice rolls</div><div class="hist">${hist}</div>
      <div class="mfoot"><button class="btn" data-act="viewBoard">View board</button>${NET.role === 'client' ? '' : '<button class="btn primary" data-act="newgame">New game</button>'}</div>`;
  },
  newgame() {
    const s = UI.setup, tab = UI.menuTab;
    const tabs = `<div class="tabs big">
      <button class="tab ${tab === 'local' ? 'on' : ''}" data-act="menuTab" data-t="local">${icon('house')}This computer</button>
      <button class="tab ${tab === 'host' ? 'on' : ''}" data-act="menuTab" data-t="host">${icon('link')}Host online</button>
      <button class="tab ${tab === 'join' ? 'on' : ''}" data-act="menuTab" data-t="join">${icon('next')}Join online</button></div>`;
    const canCancel = G && !UI.preview;
    const foot = btn => `<div class="mfoot">${canCancel ? '<button class="btn" data-act="closeModal">Back to game</button>' : ''}${btn}</div>`;
    const common = `<div class="opts">
        <label>Players ${seg('setN', s.n, PLAYER_OPTS)}</label>
        <label>Points to win <select data-field="vp">${[8, 9, 10, 11, 12, 13, 14, 15].map(v => `<option ${v === s.vp ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>Bot speed <select data-field="speed">${['fast', 'normal', 'slow'].map(v => `<option value="${v}" ${v === s.speed ? 'selected' : ''}>${SPEED_LABEL[v]}</option>`).join('')}</select></label>
        <label title="1:00 a turn; each build or trade adds 15 seconds">Turn timer ${seg('setTimer', s.timer === false ? 0 : 1, [[1, 'On'], [0, 'Off']])}</label></div>`;
    let body;
    if (tab === 'local') {
      const rows = s.seats.slice(0, s.n).map((seat, i) => `<div class="seat">
        <span class="dot" style="background:${SEAT_COLORS[i].main}"></span>
        <input data-field="seat${i}" value="${esc(seat.name)}" maxlength="16" aria-label="Seat ${i + 1} name">
        ${seg('seatType', seat.bot ? 1 : 0, [[0, 'Human'], [1, 'Bot']], `data-i="${i}"`)}</div>`).join('');
      body = `${common}${boardRow(boardChoice(kindFor(s.n)), true)}<div class="seats">${rows}</div>
        <p class="muted xs">Everyone plays on this screen. With two or more humans, hands stay hidden between turns.</p>
        ${foot('<button class="btn primary" data-act="start">Start game</button>')}`;
    } else if (tab === 'host') {
      body = `<div class="field"><span>Your name</span><input data-field="hostName" value="${esc(s.hostName || '')}" maxlength="16" placeholder="JohnCatan"></div>${common}${boardRow(boardChoice(kindFor(s.n)), true)}
        <p class="muted xs">You get a 5-letter room code to share. Friends open this same file on their own computer, choose <b>Join online</b>, and enter it. Empty seats are played by bots. Your computer runs the game, so keep this tab open.</p>
        ${foot('<button class="btn primary" data-act="host">Create room</button>')}`;
    } else {
      body = `${/join=/.test(location.hash) ? `<p class="invite">You were invited to room <b>${esc(s.code)}</b>. Type your name and join.</p>` : ''}
        <div class="field"><span>Your name</span><input data-field="name" value="${esc(s.name)}" maxlength="16" placeholder="Your name"></div>
        <div class="field"><span>Room code</span><input data-field="code" class="code" value="${esc(s.code || '')}" maxlength="5" placeholder="ABCDE" autocomplete="off"></div>
        ${NET.role === 'client' && NET.error ? `<p class="warn">${esc(NET.error)}</p>` : ''}
        ${NET.role === 'client' && NET.status === 'connecting' ? '<p class="muted">Connecting...</p>' : ''}
        ${foot(`<button class="btn primary" data-act="join" ${/^[A-Z0-9]{5}$/.test(s.code || '') && (s.name || '').trim() ? '' : 'disabled'}>Join room</button>`)}`;
    }
    return `<div class="menuhead"><svg viewBox="0 0 24 24" class="logo"><use href="#logo"/></svg><div><h2>Hexhaven</h2><div class="muted">Build, trade and settle the island.</div></div></div>${tabs}${body}`;
  },
  lobby() {
    const host = NET.role === 'host';
    const L = host ? publicLobby() : NET.lobby;
    if (!L) {
      const retry = NET.error && NET.role === 'client' && (UI.setup.name || '').trim() && /^[A-Z0-9]{5}$/.test(UI.setup.code || '');
      return `<h2>Joining room ${esc(NET.code)}</h2><p class="${NET.error ? 'warn' : 'muted'}">${NET.error ? esc(NET.error) : 'Connecting...'}</p>
        <div class="mfoot"><button class="btn" data-act="leave">Back</button>${retry ? '<button class="btn primary" data-act="join">Try again</button>' : ''}</div>`;
    }
    const lost = !host && NET.status === 'lost';
    const st = host ? (NET.status === 'open' ? '<span class="ok">Room open</span>' : NET.status === 'error' ? `<span class="bad">${esc(NET.error)}</span>` : '<span class="muted">Opening room...</span>')
      : lost ? '<span class="bad">Lost the connection to the host.</span>' : '<span class="muted">Waiting for the host to start</span><span class="dots"><i></i><i></i><i></i></span>';
    const rows = L.seats.slice(0, L.n).map((s, i) => {
      let right;
      if (s.kind === 'host') right = '<span class="tag you">HOST</span>';
      else if (s.kind === 'remote') right = `<span class="ok">Connected</span>${host ? `<button class="btn sm" data-act="kick" data-i="${i}">Remove</button>` : ''}`;
      else if (host) right = seg('lobbySeat', s.kind, [['open', 'Open'], ['bot', 'Bot']], `data-i="${i}"`);
      else right = s.kind === 'bot' ? '<span class="muted">Bot</span>' : '<span class="muted">Open (bot if nobody joins)</span>';
      const name = s.kind === 'host' || s.kind === 'remote' ? esc(s.name) : s.kind === 'bot' ? 'Bot' : '<span class="muted">Waiting for a player</span>';
      return `<div class="seat lob ${!host && i === NET.seat ? 'me' : ''}"><span class="dot" style="background:${SEAT_COLORS[i].main}"></span><span class="grow">${name}${!host && i === NET.seat ? ' <span class="tag you">YOU</span>' : ''}</span>${right}</div>`;
    }).join('');
    return `<h2>Online room</h2>
      <div class="roomcode"><div><div class="lbl">Room code</div><b>${esc(L.code || NET.code)}</b></div>
        ${host ? `<div class="rc-btns">${inviteLink(L.code || NET.code) ? `<button class="btn primary" data-act="copyInvite">${icon('link')}Copy invite link</button>` : ''}<button class="btn" data-act="copyCode">${icon('copy')}Copy code</button></div>` : ''}</div>
      <p class="muted xs">${host ? (inviteLink(L.code || NET.code) ? 'Text the invite link to your friends. It opens the game with this room already filled in.' : 'Share the code. Friends open this file, choose Join online, and type it in. Invite links work once the game is on a website.') : 'You are in. The host picks when to start.'}</p>
      <div class="statusline">${st}</div>
      ${L.board ? boardRow({ kind: kindFor(L.n), ...L.board }, host) : ''}
      ${host ? `<div class="opts"><label>Players ${seg('lobbyN', L.n, PLAYER_OPTS)}</label><label>Points to win <select data-field="lobbyVp">${[8, 9, 10, 11, 12, 13, 14, 15].map(v => `<option ${v === L.vp ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label title="1:00 a turn; each build or trade adds 15 seconds">Turn timer ${seg('lobbyTimer', L.timer === false ? 0 : 1, [[1, 'On'], [0, 'Off']])}</label></div>`
        : `<p class="muted xs">Turn timer: <b>${L.timer === false ? 'off' : 'on'}</b>${L.timer === false ? '' : ' (1:00 a turn, each build or trade adds 15 seconds)'}.</p>`}
      <div class="seats">${rows}</div>
      <div class="mfoot"><button class="btn" data-act="leave">${host ? 'Close room' : 'Leave'}</button>${host ? `<button class="btn primary" data-act="hostStart" ${NET.status === 'open' ? '' : 'disabled'}>Start game</button>` : lost ? '<button class="btn primary" data-act="join">Try again</button>' : ''}</div>`;
  },
  // The board in full, with the menu out of the way. The chooser can keep flipping boards here.
  peek() {
    let b, can;
    if (UI.peekFrom === 'lobby') {
      const L = NET.role === 'host' ? publicLobby() : NET.lobby;
      b = L && L.board ? { kind: kindFor(L.n), ...L.board } : null;
      can = NET.role === 'host';
    } else { b = boardChoice(kindFor(UI.setup.n)); can = true; }
    if (!b) return '<div class="mfoot"><button class="btn primary" data-act="peekBack">Back</button></div>';
    const ctl = can ? `<button class="btn sm" data-act="board" data-how="prev" title="Previous board">&lsaquo;</button>
      <button class="btn sm" data-act="board" data-how="next" title="Next board">&rsaquo;</button>
      <button class="btn sm" data-act="board" data-how="shuffle">${icon('dice')}Shuffle</button>` : '';
    return `<div class="peekbar"><div class="bp-txt"><b>${boardLabel(b)}</b><span class="muted xs">Fairness ${b.score} of 100. Dice odds per resource:</span></div>
      <div class="bank">${pipsLine(b)}</div><span class="grow"></span>${ctl}<button class="btn primary" data-act="peekBack">Back</button></div>`;
  },
  resume() {
    return `<h2>Resume your online game?</h2>
      <p class="muted">This browser was hosting room <b>${esc(G.net.code)}</b>. Reopen it and your friends can rejoin with the same code, or finish the game on this computer with bots in their seats.</p>
      <div class="mfoot"><button class="btn" data-act="resumeBots">Finish with bots</button><button class="btn" data-act="newgame">Menu</button><button class="btn primary" data-act="resumeHost">Reopen room</button></div>`;
  },
  rules() {
    const cost = (k, label) => `<div class="costrow"><b>${label}</b><span class="grow"></span>${costIcons(COST[k])}</div>`;
    const D = BOARDS[boardKind(G)].dev;
    return `<h2>How to play</h2><div class="rules">
      <p>Be the first to reach <b>${G ? G.cfg.vpTarget : 10} victory points</b> on your own turn.</p>
      <h3>Setup</h3><ul><li>In turn order, everyone places a settlement and a road. Then in reverse order, a second settlement and road.</li>
      <li>Your second settlement gives you 1 resource from each hex it touches.</li></ul>
      <h3>Your turn</h3><ul><li><b>Roll.</b> Every hex with that number produces: 1 card per touching settlement, 2 per city. The robber's hex produces nothing.</li>
      <li><b>Trade and build</b> in any order, then end your turn.</li>
      <li>You may play 1 development card per turn, even before rolling, but not one you bought this turn.</li></ul>
      <h3>Rolling a 7</h3><ul><li>Anyone holding more than 7 cards discards half, rounded down.</li>
      <li>The roller moves the robber to a different hex and steals 1 random card from a player with a building there.</li></ul>
      <h3>Building costs</h3>${cost('road', 'Road (0 VP)')}${cost('settlement', 'Settlement (1 VP)')}${cost('city', 'City (2 VP)')}${cost('dev', 'Development card')}
      <h3>Placement</h3><ul><li>Settlements need the 3 neighboring corners empty and must touch one of your roads.</li>
      <li>Roads connect to your own roads or buildings and cannot run through an opponent's settlement.</li>
      <li>You have 15 roads, 5 settlements and 4 cities. A city replaces a settlement, which goes back to your supply.</li></ul>
      <h3>Bonus cards</h3><ul><li><b>Longest Road</b> (2 VP): first unbroken road of 5+ segments. Someone must build a longer one to take it.</li>
      <li><b>Largest Army</b> (2 VP): first to play 3 knights. Someone must play more to take it.</li></ul>
      <h3>Trading</h3><ul><li>Bank: 4 of a kind for 1. Generic harbor: 3 for 1. Special harbor: 2 of its resource for 1.</li>
      <li>Players can trade any mix of cards, but only with the player whose turn it is.</li>
      <li>If the bank cannot pay everyone a resource, nobody gets it that roll (unless only one player is owed).</li></ul>
      <h3>Development cards</h3><ul><li><b>Knight</b> (${D.knight}): move the robber and steal.</li><li><b>Road Building</b> (${D.road}): 2 free roads.</li>
      <li><b>Year of Plenty</b> (${D.plenty}): take any 2 resources.</li><li><b>Monopoly</b> (${D.monopoly}): take all of one resource from everyone.</li>
      <li><b>Victory Point</b> (${D.vp}): 1 hidden point each.</li></ul>
      <h3>5 or 6 players</h3><ul><li>A bigger island: 30 hexes, 11 harbors, 24 of each resource and 34 development cards.</li>
      <li><b>Build phase:</b> after each turn, the other players take turns to build or buy development cards with the cards in their hand. No trading and no playing development cards. Click <b>Done</b> when you are finished.</li>
      <li>You can only win on your own turn. Points you reach in a build phase count when your turn begins.</li></ul>
      <h3>Turn timer</h3><ul><li>If the host turns it on, each turn has 1:00 (a build-phase step has half). Each build or completed trade adds 15 seconds.</li>
      <li>When time runs out, the game rolls, moves the robber or discards for you if needed, then ends your turn. It never spends your cards.</li></ul>
      <h3>Keys</h3><ul><li><b>R</b> roll, <b>E</b> end turn, <b>T</b> trade, <b>F</b> full screen, <b>Esc</b> cancel or close.</li></ul></div>
      <div class="mfoot"><button class="btn primary" data-act="closeModal">Got it</button></div>`;
  },
};

/* ---------- main render ---------- */
function render(forceModal) {
  if (!G) { renderModal(forceModal); return; }
  if (UI.boardSig !== boardSig()) renderStatic();
  if (UI.mode && (!myTurn() || !buildStage() || !canBuild(G.cur, UI.mode))) UI.mode = null;
  if (UI.tradeOpen && !(myTurn() && G.stage === 'main')) UI.tradeOpen = false;
  if (G.players[G.cur]) RES.forEach(r => { UI.give[r] = Math.max(0, Math.min(UI.give[r], G.players[G.cur].res[r])); });
  const vw = viewer();
  document.body.classList.toggle('my-turn', myTurn());
  rollFx();
  renderPieces();
  renderRobber();
  renderSlots(vw);
  renderFeed(vw);
  renderBank();
  renderTop();
  renderDice();
  renderHand(vw);
  renderActions();
  renderTrade();
  renderDiceStats();
  tradeNews(vw);
  chatNews(vw);
  renderModal(forceModal);
  renderHot();
  timerTick();
  renderTimer();
  if (!UI.preview && NET.role !== 'client') store(SAVE_KEY, G);
  broadcastState();
  scheduleBots();
}

/* ---------- bots (run on this computer, or on the host) ---------- */
function paused() { return UI.preview || ['lobby', 'resume'].includes(UI.modal) || (!online() && ['newgame', 'rules'].includes(UI.modal)); }
function scheduleBots() {
  clearTimeout(botTimer);
  if (!G || NET.role === 'client' || G.phase === 'over' || paused() || G.offer) return;
  const discardBot = G.stage === 'discard' && Object.keys(G.pendingDiscards).some(id => G.players[id].bot);
  const turnBot = G.stage !== 'discard' && G.players[G.cur].bot;
  if (!discardBot && !turnBot) return;
  const ms = discardBot ? 300 : (SPEED_MS[G.cfg.speed] || 650) * (G.phase === 'setup' ? 0.8 : 1);
  botTimer = setTimeout(() => {
    const ok = botStep();
    if (ok) UI.fails = 0;
    else if (++UI.fails > 3) { UI.fails = 0; if (G.stage === 'main') endTurn(); }
    render();
  }, ms);
}

/* ---------- input ---------- */
function clickVertex(v) {
  if (G.phase === 'setup') act('setupSettlement', v);
  else if (UI.mode === 'settlement') { UI.mode = null; act('settlement', v); }
  else if (UI.mode === 'city') { UI.mode = null; act('city', v); }
}
function clickEdge(e) {
  if (G.phase === 'setup') act('setupRoad', e);
  else act('road', e);
}

function defaultSetup() {
  return {
    n: 4, vp: 10, speed: 'normal', name: 'You', code: '', hostName: 'JohnCatan', timer: false,
    seats: [{ name: 'You', bot: false }, ...BOT_NAMES.slice(0, MAX_PLAYERS - 1).map(name => ({ name, bot: true }))],
  };
}
// Older saved setups had 4 seats: keep their names and fill the rest from the defaults.
function loadSetup() {
  const d = defaultSetup(), s = load(SETUP_KEY);
  if (!s || !Array.isArray(s.seats) || s.seats.length < 4) return d;
  const out = { ...d, ...s, n: Math.min(MAX_PLAYERS, Math.max(3, +s.n || 4)), seats: d.seats.map((x, i) => s.seats[i] || x) };
  if (!s.timerChosen) out.timer = false; // the timer stays off until someone switches it on
  return out;
}
/* ---------- board picker: the 50 fairest boards per size, or a shuffle ---------- */
function kindFor(n) { return n >= 5 ? 'big' : 'std'; }
function presetEntry(kind, i) { return { kind, ...presets(kind)[i] }; }
function boardChoice(kind) {
  UI.board = UI.board || {};
  if (!UI.board[kind]) UI.board[kind] = presetEntry(kind, randInt(10)); // start on one of the ten fairest
  return UI.board[kind];
}
function stepBoard(kind, how) {
  const n = presets(kind).length, cur = boardChoice(kind).i;
  let j = how === 'next' ? (cur + 1) % n : how === 'prev' ? (cur - 1 + n) % n : cur;
  if (how === 'shuffle') do j = randInt(n); while (j === cur && n > 1);
  UI.board[kind] = presetEntry(kind, j);
  return UI.board[kind];
}
function boardLabel(b) { return `Top board #${b.i + 1} of ${presets(b.kind).length}`; }
function pipsLine(b) { return RES.map(r => `<span class="chip" title="${RES_NAME[r]}: total dice odds">${icon(r)}<b>${b.pips[r]}</b></span>`).join(''); }
// The picker row. Whoever chooses (you on this computer, or the host online) gets the buttons.
function boardRow(b, canChange) {
  const ctl = canChange ? `<button class="btn sm" data-act="board" data-how="prev" title="Previous board">&lsaquo;</button>
    <button class="btn sm" data-act="board" data-how="next" title="Next board">&rsaquo;</button>
    <button class="btn sm" data-act="board" data-how="shuffle">${icon('dice')}Shuffle</button>` : '';
  return `<div class="boardpick"><div class="bp-txt"><b>${boardLabel(b)}</b><span class="muted xs">Fairness ${b.score} of 100</span></div>
    <span class="grow"></span>${ctl}<button class="btn sm primary" data-act="boardPeek">Look at it</button></div>`;
}
// Show a chosen board behind the menu (preview mode only, so a game in progress is never replaced).
function previewBoard() { if (UI.preview) { newGame(cfgFromSetup(UI.setup)); renderStatic(); } }
// Online lobby: everyone sees the board the host has picked, behind the lobby and in Look at it.
function lobbyPreview(L, layout) {
  if (!UI.preview) return;
  newGame({ vpTarget: L.vp, players: Array.from({ length: L.n }, (_, i) => ({ name: (L.seats[i] && L.seats[i].name) || 'Open seat', bot: true, color: i })), layout });
  renderStatic();
}

function cfgFromSetup(s) {
  return {
    vpTarget: s.vp, speed: s.speed, layout: boardChoice(kindFor(s.n)).L, timer: s.timer !== false,
    players: s.seats.slice(0, s.n).map((x, i) => ({ name: (x.name || '').trim() || (x.bot ? 'Bot ' + (i + 1) : 'Player ' + (i + 1)), bot: x.bot, color: i })),
  };
}
function resetUI() {
  Object.assign(UI, {
    mode: null, modal: null, modalKey: '', viewer: null, revealed: null, hideOver: false, preview: false,
    tradeOpen: false, give: emptyRes(), get: emptyRes(),
    known: null, lastRollSeq: null, prevHand: null, prevDev: null, fails: 0, chatSeen: undefined, prevResp: null,
  });
}
function saveSetup() { store(SETUP_KEY, UI.setup); }

const ACTS = {
  roll() { if (myTurn() && G.stage === 'preroll') act('roll'); },
  end() { if (myTurn() && buildStage()) { UI.mode = null; act('end'); } },
  build(t) {
    if (!myTurn()) return;
    const m = t.dataset.m;
    if (m === 'dev') { UI.mode = null; act('dev'); return; }
    UI.mode = UI.mode === m ? null : m;
    render();
  },
  trade() {
    if (!(myTurn() && G.stage === 'main')) return;
    UI.mode = null;
    UI.tradeOpen = !UI.tradeOpen;
    render();
  },
  devcard(t) { UI.devType = t.dataset.t; UI.modal = 'dev'; UI.mode = null; render(true); },
  closeModal() { UI.modal = null; render(true); },
  rules() { UI.modal = 'rules'; render(true); },
  newgame() { UI.modal = 'newgame'; if (NET.role === 'client' && NET.started) UI.menuTab = 'join'; render(true); },
  viewBoard() { UI.hideOver = true; render(true); },
  speed() { G.cfg.speed = SPEED_NEXT[G.cfg.speed] || 'normal'; UI.setup.speed = G.cfg.speed; saveSetup(); render(); },
  fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => toast('Full screen is blocked here. Try F11.'));
  },
  reveal() { UI.revealed = actor(); render(true); },
  step(t) {
    const r = t.dataset.r, d = +t.dataset.d, g = t.dataset.g;
    const sel = UI[{ dsc: 'discardSel', yop: 'plentySel' }[g]];
    sel[r] = Math.max(0, sel[r] + d);
    render(true);
  },
  giveAdd(t) { const r = t.dataset.r; if (UI.give[r] < G.players[G.cur].res[r] && !UI.get[r]) UI.give[r]++; render(); },
  giveRemove(t) { const r = t.dataset.r; if (UI.give[r] > 0) UI.give[r]--; render(); },
  getAdd(t) { const r = t.dataset.r; if (!UI.give[r] && sumRes(UI.get) < 19) UI.get[r]++; render(); },
  getRemove(t) { const r = t.dataset.r; if (UI.get[r] > 0) UI.get[r]--; render(); },
  tradeClear() { UI.give = emptyRes(); UI.get = emptyRes(); render(); },
  offerPlayers() { const g = { ...UI.give }, w = { ...UI.get }; UI.give = emptyRes(); UI.get = emptyRes(); act('propose', g, w); },
  bankDo() {
    const g = { ...UI.give }, w = { ...UI.get };
    if (!bankTradeCheck(G.cur, g, w).ok) return;
    UI.give = emptyRes(); UI.get = emptyRes();
    act('bankMulti', g, w);
    toast(`Bank trade done: ${fmt(resText(w))}`, 1600);
  },
  editOffer() { if (G.trade) { UI.give = { ...G.trade.give }; UI.get = { ...G.trade.get }; } act('cancelTrade'); },
  cancelOffer() { act('cancelTrade'); },
  presp(t) { act('respond', +t.dataset.p, t.dataset.v === '1'); },
  respond(t) {
    const yes = t.dataset.v === '1';
    // Show your answer at once; the host's update follows a moment later and confirms it.
    if (NET.role === 'client' && G.trade && G.trade.resp[NET.seat] === 'ask') { G.trade.resp[NET.seat] = yes ? 'yes' : 'no'; render(); }
    act('respond', NET.seat, yes);
  },
  ptrade(t) { act('execTrade', +t.dataset.p); toast('Trade done', 1400); },
  mono(t) { UI.monoSel = t.dataset.r; render(true); },
  playDev() {
    const t = UI.devType;
    UI.modal = null; UI.mode = null;
    if (t === 'knight') act('knight');
    else if (t === 'road') act('roadBuilding');
    else if (t === 'plenty') {
      const list = [];
      RES.forEach(r => { for (let i = 0; i < UI.plentySel[r]; i++) list.push(r); });
      act('plenty', list[0], list[1]);
    } else if (t === 'monopoly') act('monopoly', UI.monoSel);
  },
  discardOk() { act('discard', { ...UI.discardSel }); UI.discardSel = emptyRes(); },
  steal(t) { act('steal', +t.dataset.p); },
  offerYes() { act('answerOffer', true); },
  offerNo() { act('answerOffer', false); },
  cover(t) { const p = G.players[+t.dataset.p]; if (p && p.away) { p.bot = true; p.botCover = true; log(`A bot is playing for {p${p.id}} until they return.`); render(true); } },
  // board picker
  board(t) {
    const how = t.dataset.how;
    if (NET.role === 'host' && NET.lobby && !NET.started) {
      NET.lobby.board = stepBoard(kindFor(NET.lobby.n), how);
      lobbyPreview(NET.lobby, NET.lobby.board.L);
      broadcastLobby();
    } else {
      stepBoard(kindFor(UI.setup.n), how);
      previewBoard();
    }
    render(true);
  },
  boardPeek() { UI.peekFrom = UI.modal; UI.modal = 'peek'; render(true); },
  diceStats() { UI.diceOpen = !UI.diceOpen; render(); },
  diceMode(t) { // host or local game only
    if (NET.role === 'client' || !G) return;
    const balanced = t.dataset.v === '1';
    if ((G.cfg.dice === 'balanced') === balanced) return;
    G.cfg.dice = balanced ? 'balanced' : 'random';
    G.diceDeck = null;
    log(balanced ? 'Dice switched to balanced: every combination once each before a reshuffle.' : 'Dice switched to real random: every roll independent.');
    render(true);
  },
  // turn timer switches: in the menu, in the lobby, and for the host during the game
  setTimer(t) { UI.setup.timer = t.dataset.v === '1'; UI.setup.timerChosen = true; saveSetup(); render(true); },
  lobbyTimer(t) { NET.lobby.timer = t.dataset.v === '1'; UI.setup.timer = NET.lobby.timer; UI.setup.timerChosen = true; saveSetup(); broadcastLobby(); render(true); },
  timerToggle() {
    if (NET.role === 'client' || !G) return;
    G.timer = G.timer || {};
    G.timer.on = !G.timer.on;
    G.timer.sig = null; // a full minute from now when it comes on
    UI.setup.timer = G.timer.on; UI.setup.timerChosen = true; saveSetup();
    log(G.timer.on ? 'Turn timer on: 1:00 a turn, each build or trade adds 15 seconds.' : 'Turn timer off.');
    render(true);
  },
  peekBack() { UI.modal = UI.peekFrom || 'newgame'; render(true); },
  // menu
  menuTab(t) { UI.menuTab = t.dataset.t; render(true); },
  setN(t) {
    UI.setup.n = +t.dataset.v;
    if (UI.preview) newGame(cfgFromSetup(UI.setup)); // show the chosen island behind the menu
    render(true);
  },
  seatType(t) { UI.setup.seats[+t.dataset.i].bot = t.dataset.v === '1'; render(true); },
  start() {
    saveSetup();
    netStop();
    newGame(cfgFromSetup(UI.setup));
    resetUI();
    renderStatic();
    render(true);
  },
  host() {
    saveSetup();
    hostCreate((UI.setup.hostName || '').trim() || 'JohnCatan', UI.setup.n, UI.setup.vp, UI.setup.speed);
    UI.modal = 'lobby';
    render(true);
  },
  join() {
    saveSetup();
    clientJoin(UI.setup.name, UI.setup.code);
    UI.modal = 'lobby';
    render(true);
  },
  rejoin() {
    const lj = load('hexhaven.lastjoin') || { name: UI.setup.name, code: NET.code };
    const started = NET.started, keep = G;
    clientJoin(lj.name, lj.code);
    NET.started = started; G = keep;
    toast('Reconnecting...');
    render(true);
  },
  leave() {
    netStop();
    UI.modal = 'newgame';
    if (!G || G.net) { newGame(cfgFromSetup(UI.setup)); UI.preview = true; renderStatic(); }
    render(true);
  },
  lobbySeat(t) { NET.lobby.seats[+t.dataset.i] = { kind: t.dataset.v }; broadcastLobby(); render(true); },
  lobbyN(t) {
    const L = NET.lobby;
    L.n = +t.dataset.v;
    // A size change can switch between the standard and the big island.
    if (!L.board || L.board.kind !== kindFor(L.n)) { L.board = boardChoice(kindFor(L.n)); lobbyPreview(L, L.board.L); }
    // Anyone sitting in a seat that no longer exists is told why and let go.
    for (let i = L.n; i < L.seats.length; i++) {
      if (L.seats[i].kind !== 'remote') continue;
      const c = NET.conns.find(x => x.seat === i);
      if (c) { c.send({ t: 'reject', why: `The host changed the room to ${L.n} players.` }); setTimeout(() => c.close(), 300); }
      NET.conns = NET.conns.filter(x => x !== c);
      L.seats[i] = { kind: 'open' };
    }
    broadcastLobby(); render(true);
  },
  kick(t) {
    const i = +t.dataset.i, c = NET.conns.find(x => x.seat === i);
    if (c) { c.send({ t: 'reject', why: 'The host removed you from the room.' }); setTimeout(() => c.close(), 300); }
    NET.conns = NET.conns.filter(x => x !== c);
    NET.lobby.seats[i] = { kind: 'open' };
    broadcastLobby(); render(true);
  },
  hostStart() {
    hostStart();
    resetUI();
    renderStatic();
    render(true);
  },
  copyCode() { copyText(NET.code, `Copied room code ${NET.code}`); },
  copyInvite() { copyText(inviteLink(NET.code), 'Invite link copied. Paste it in your group text.'); },
  resumeHost() { UI.modal = null; hostResume(); render(true); },
  resumeBots() {
    G.players.forEach(p => { if (p.remote) { p.bot = true; p.remote = false; p.away = false; } });
    delete G.net;
    UI.modal = null;
    render(true);
  },
};

function bindEvents() {
  document.addEventListener('click', ev => {
    const t = ev.target.closest('[data-act]');
    if (t && !t.disabled && ACTS[t.dataset.act]) { ACTS[t.dataset.act](t); return; }
    if (ev.target.id === 'modal' && ['dev', 'rules'].includes(UI.modal) && !forcedModal()) { UI.modal = null; render(true); }
  });
  $('#board').addEventListener('click', ev => {
    const t = ev.target.closest('[data-hv],[data-he],[data-hh]');
    if (!t || !myTurn() || currentModal()) return;
    if (t.dataset.hv !== undefined) clickVertex(+t.dataset.hv);
    else if (t.dataset.he !== undefined) clickEdge(+t.dataset.he);
    else act('robber', +t.dataset.hh);
  });
  const field = ev => {
    const f = ev.target.dataset.field;
    if (!f) return;
    const v = ev.target.value, s = UI.setup;
    if (f.startsWith('seat')) s.seats[+f.slice(4)].name = v;
    else if (f === 'name') {
      s.name = v;
      const j = $('[data-act=join]');
      if (j) j.disabled = !/^[A-Z0-9]{5}$/.test(s.code || '') || !v.trim();
    }
    else if (f === 'code') {
      s.code = v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
      if (ev.target.value !== s.code) ev.target.value = s.code;
      const j = $('[data-act=join]');
      if (j) j.disabled = !/^[A-Z0-9]{5}$/.test(s.code) || !(s.name || '').trim();
    } else if (f === 'hostName') s.hostName = v;
    else if (f === 'vp') s.vp = +v;
    else if (f === 'speed') s.speed = v;
    else if (f === 'lobbyVp' && NET.lobby) { NET.lobby.vp = +v; broadcastLobby(); }
  };
  $('#chatIn').addEventListener('keydown', ev => {
    if (ev.key !== 'Enter') return;
    const v = ev.target.value.trim();
    if (!v || !G || UI.preview) return;
    act('chat', v);
    ev.target.value = '';
  });
  $('#modal').addEventListener('input', field);
  $('#modal').addEventListener('change', field);
  document.addEventListener('fullscreenchange', () => { if (G) renderTop(); });
  document.addEventListener('keydown', ev => {
    if (ev.target.matches('input, select, textarea')) {
      if (ev.key === 'Enter' && UI.modal === 'newgame') { const b = $(`[data-act=${UI.menuTab === 'local' ? 'start' : UI.menuTab}]`); if (b && !b.disabled) b.click(); }
      return;
    }
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const k = ev.key.toLowerCase();
    if (k === 'escape') {
      if (UI.diceOpen) { UI.diceOpen = false; render(); }
      else if (UI.mode) { UI.mode = null; render(); }
      else if (UI.tradeOpen && !currentModal()) { UI.tradeOpen = false; render(); }
      else if (UI.modal === 'peek') ACTS.peekBack();
      else if (['dev', 'rules'].includes(UI.modal) || (UI.modal === 'newgame' && G && !UI.preview)) { UI.modal = null; render(true); }
    } else if (k === 'f') ACTS.fullscreen();
    else if (currentModal()) return;
    else if (k === 'r') ACTS.roll();
    else if (k === 'e') ACTS.end();
    else if (k === 't') ACTS.trade();
  });
}

function init() {
  UI.setup = loadSetup();
  bindEvents();
  const inv = /[#&]join=([A-Za-z0-9]{5})/.exec(location.hash);
  if (inv) {
    UI.setup.code = inv[1].toUpperCase();
    if (/^you$/i.test(UI.setup.name || '')) UI.setup.name = '';
    UI.menuTab = 'join';
    newGame(cfgFromSetup(UI.setup));
    UI.preview = true;
    UI.modal = 'newgame';
    renderStatic();
    render(true);
    const f = $('[data-field=name]');
    if (f) f.focus();
    return;
  }
  const saved = load(SAVE_KEY);
  if (saved && saved.version === 1 && Array.isArray(saved.players) && saved.hexes && saved.hexes.length === TOPOS[boardKind(saved)].hexes.length) {
    G = saved;
    syncBoard();
    if (G.timer) G.timer.sig = null; // a saved deadline is stale after a reload: start the turn clock fresh
    if (G.net && G.phase !== 'over') UI.modal = 'resume';
    else delete G.net;
  } else {
    newGame(cfgFromSetup(UI.setup));
    UI.preview = true;
    UI.modal = 'newgame';
  }
  renderStatic();
  render(true);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}
