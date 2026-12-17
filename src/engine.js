/* Hexhaven rules engine: base game for 3 or 4 players, and the larger game for 5 or 6
   (bigger island, more cards, and a build phase between turns).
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
// The standard island for 3 or 4 players, and the larger one for 5 or 6.
const BOARDS = {
  std: {
    tiles: { wood: 4, brick: 3, sheep: 4, wheat: 4, ore: 3, desert: 1 },
    nums: [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12],
    harbors: ['any', 'any', 'any', 'any', 'wood', 'brick', 'sheep', 'wheat', 'ore'],
    harborGaps: [3, 3, 4, 3, 3, 4, 3, 3, 4],
    cards: 19,
    dev: { knight: 14, vp: 5, road: 2, plenty: 2, monopoly: 2 },
  },
  big: {
    tiles: { wood: 6, brick: 5, sheep: 6, wheat: 6, ore: 5, desert: 2 },
    nums: [2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12],
    harbors: ['any', 'any', 'any', 'any', 'any', 'wood', 'brick', 'sheep', 'sheep', 'wheat', 'ore'],
    harborGaps: [3, 4, 3, 4, 3, 4, 3, 4, 3, 4, 3],
    cards: 24,
    dev: { knight: 20, vp: 5, road: 3, plenty: 3, monopoly: 3 },
  },
};
const MAX_PLAYERS = 6;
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
  { name: 'Purple', main: '#9a5ce6', dark: '#3d1d6b', text: '#c7a3ff' },
  { name: 'Pearl', main: '#e9edf2', dark: '#56606c', text: '#f4f6f9', ink: '#1c2631', hot: '#7c8794' },
];
const HEX_SIZE = 60;
const SQ3 = Math.sqrt(3);
const PIPS = n => (n ? 6 - Math.abs(7 - n) : 0);

/* ---------- Fair randomness ----------
   Dice, shuffles, steals and who goes first use the browser's cryptographic random generator
   (crypto.getRandomValues), like a well-made casino die: every outcome equally likely and every
   roll independent. randInt uses rejection sampling, so there is no modulo bias at all.
   Math.random is only a fallback for very old browsers. Bots' own tie-breaks still use Math.random. */
const CRYPTO = typeof crypto !== 'undefined' && crypto && crypto.getRandomValues ? crypto : null;
const RBUF = new Uint32Array(256);
let rbi = RBUF.length;
function rand32() {
  if (rbi >= RBUF.length) { CRYPTO.getRandomValues(RBUF); rbi = 0; }
  return RBUF[rbi++];
}
function randInt(n) { // uniform integer from 0 to n - 1
  if (!CRYPTO) return Math.floor(Math.random() * n);
  const limit = Math.floor(0x100000000 / n) * n; // largest multiple of n below 2^32
  let x;
  do x = rand32(); while (x >= limit);
  return x % n;
}
function rollDie() { return 1 + randInt(6); }

// Optional balanced dice: like a deck of dice cards, all 36 combinations come up once each, in
// random order, before a fresh shuffle (reshuffled with 6 left, so the end of a deck stays a surprise).
// Short games then track the true odds closely. Off by default: every roll independent, like real dice.
function drawBalanced() {
  if (!Array.isArray(G.diceDeck) || G.diceDeck.length <= 6) {
    const d = [];
    for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) d.push([a, b]);
    G.diceDeck = shuffle(d);
  }
  return G.diceDeck.pop();
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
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
  if (r && typeof r === 'object') RES.forEach(k => { const n = Math.floor(+r[k] || 0); o[k] = Math.max(0, Math.min(BOARDS.big.cards, n)); });
  return o;
}
function resText(r) { return RES.filter(k => r[k] > 0).map(k => `${r[k]} {r:${k}}`).join(' '); }

/* ---------- Board topology (one fixed layout per board size) ---------- */
// cells: [q, r] axial coordinates in build order. shift moves every hex sideways by that many
// hex widths so the island is centered (the big board's widest row has an even number of hexes).
function buildTopo(cells, shift) {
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
  for (const [q, r] of cells) {
    const x = HEX_SIZE * SQ3 * (q + r / 2 + shift), y = HEX_SIZE * 1.5 * r;
    const h = { id: hexes.length, q, r, x, y, v: [], e: [], nb: [] };
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI / 180) * (60 * k - 90);
      h.v.push(vid(x + HEX_SIZE * Math.cos(a), y + HEX_SIZE * Math.sin(a)));
    }
    for (let k = 0; k < 6; k++) h.e.push(eid(h.v[k], h.v[(k + 1) % 6]));
    hexes.push(h);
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
  // SVG viewBox with room for the harbors around the coast.
  const xs = vertices.map(v => v.x), ys = vertices.map(v => v.y);
  const minX = Math.min(...xs) - 72, minY = Math.min(...ys) - 62;
  const view = [minX, minY, Math.max(...xs) + 72 - minX, Math.max(...ys) + 62 - minY].map(n => Math.round(n));
  return { hexes, vertices, edges, coast, view };
}

// Harbors spaced around the coast. The gaps add up to the number of coastal edges.
function harborSlots(topo, gaps) {
  const out = [];
  let i = 1;
  for (const g of gaps) { out.push(topo.coast[i % topo.coast.length]); i += g; }
  return out;
}

const TOPOS = (() => {
  const std = [], big = [];
  // 19 hexes in rows of 3, 4, 5, 4, 3.
  for (let r = -2; r <= 2; r++) for (let q = -2; q <= 2; q++) if (Math.abs(q + r) <= 2) std.push([q, r]);
  // 30 hexes in rows of 3, 4, 5, 6, 5, 4, 3.
  for (let r = -3; r <= 3; r++) for (let q = -2; q <= 3; q++) if (q + r >= -2 && q + r <= 3) big.push([q, r]);
  return { std: buildTopo(std, 0), big: buildTopo(big, -0.5) };
})();
const HARBORS = { std: harborSlots(TOPOS.std, BOARDS.std.harborGaps), big: harborSlots(TOPOS.big, BOARDS.big.harborGaps) };

// The current board. Every rule and drawing function reads TOPO, so switch it with the game.
let TOPO = TOPOS.std;
function boardKind(g) { return g && g.board === 'big' ? 'big' : 'std'; }
function syncBoard() { TOPO = TOPOS[boardKind(G)]; }

let G = null;

function log(text, priv, who) {
  G.log.push(priv ? { t: text, p: priv, w: who } : { t: text });
  if (G.log.length > 400) G.log.splice(0, G.log.length - 400);
}

// Table talk, kept in the log so it shows in order with the game. Shown exactly as typed (no word
// filter; the page escapes it); only control characters are removed and length is capped.
function addChat(pid, text) {
  const t = String(text == null ? '' : text).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 300);
  if (!t) return false;
  G.chatSeq = (G.chatSeq || 0) + 1;
  G.log.push({ chat: pid, t, n: G.chatSeq });
  if (G.log.length > 400) G.log.splice(0, G.log.length - 400);
  return true;
}

function logTurn() {
  log(`Turn ${Math.ceil(G.turn / G.players.length)}: {p${G.cur}}`);
  G.log[G.log.length - 1].turn = 1;
}

/* ---------- New game ---------- */
/* ---------- Balanced boards ----------
   Every board follows tournament-style rules: no 6 or 8 next to another 6 or 8, no 2 or 12 next to
   another 2 or 12, no two neighbors with the same number, and no identical terrain sharing an edge.
   A randomized search places terrain, then numbers, and backs up when a hex has no legal choice. */
const isRed = n => n === 6 || n === 8, isLow = n => n === 2 || n === 12;
function numbersClash(a, b) { return a === b || (isRed(a) && isRed(b)) || (isLow(a) && isLow(b)); }

function placeTerrain(B, topo) {
  const left = { ...B.tiles }, tiles = Array(topo.hexes.length).fill(null);
  let steps = 0;
  const go = i => {
    if (i === tiles.length) return true;
    if (++steps > 20000) return false;
    const nb = topo.hexes[i].nb;
    for (const t of shuffle(Object.keys(left).filter(k => left[k] > 0 && !nb.some(x => tiles[x] === k)))) {
      tiles[i] = t; left[t]--;
      if (go(i + 1)) return true;
      left[t]++; tiles[i] = null;
    }
    return false;
  };
  return go(0) ? tiles : null;
}

function placeNumbers(B, topo, tiles) {
  const left = {};
  B.nums.forEach(n => (left[n] = (left[n] || 0) + 1));
  const nums = tiles.map(() => 0), order = tiles.map((t, i) => i).filter(i => tiles[i] !== 'desert');
  let steps = 0;
  const go = k => {
    if (k === order.length) return true;
    if (++steps > 20000) return false;
    const i = order[k], nb = topo.hexes[i].nb;
    for (const n of shuffle(Object.keys(left).map(Number).filter(n => left[n] > 0 && !nb.some(x => nums[x] && numbersClash(n, nums[x]))))) {
      nums[i] = n; left[n]--;
      if (go(k + 1)) return true;
      left[n]++; nums[i] = 0;
    }
    return false;
  };
  return go(0) ? nums : null;
}

// Fairness from 0 to 100. Three things matter most for a fair start:
//  - the dice odds (pips) are spread evenly across the five resources,
//  - the best corners are close to each other, so picking first is not a big edge,
//  - no single corner is far stronger than the rest.
function boardScore(topo, tiles, nums) {
  const P = {}, C = {};
  tiles.forEach((t, i) => { if (t !== 'desert') { P[t] = (P[t] || 0) + PIPS(nums[i]); C[t] = (C[t] || 0) + 1; } });
  const all = RES.reduce((s, r) => s + P[r], 0) / RES.reduce((s, r) => s + C[r], 0);
  const spread = Math.sqrt(RES.reduce((s, r) => s + ((P[r] / C[r] - all) / all) ** 2, 0) / RES.length);
  const corners = topo.vertices.map(v => v.hexes.reduce((s, h) => s + (tiles[h] === 'desert' ? 0 : PIPS(nums[h])), 0)).sort((a, b) => b - a);
  const top = corners[0], eighth = corners[7];
  const raw = 100 - 160 * spread - 60 * Math.max(0, (top - eighth) / top - 0.1) - 5 * Math.max(0, top - 12);
  return { score: Math.max(0, Math.min(100, Math.round(raw))), pips: P, top, eighth };
}

// Layouts travel as short strings: tiles | numbers (base 13) | harbor types, in board order.
const LCODE = { wood: 'w', brick: 'b', sheep: 's', wheat: 'h', ore: 'o', desert: 'd', any: 'a' };
const LDECODE = Object.fromEntries(Object.entries(LCODE).map(([k, v]) => [v, k]));
function encodeLayout(L) { return L.tiles.map(t => LCODE[t]).join('') + '|' + L.nums.map(n => n.toString(13)).join('') + '|' + L.harbors.map(t => LCODE[t]).join(''); }
function decodeLayout(s) {
  const [t, n, h] = String(s || '').split('|');
  return { tiles: [...(t || '')].map(c => LDECODE[c]), nums: [...(n || '')].map(c => parseInt(c, 13)), harbors: [...(h || '')].map(c => LDECODE[c]) };
}
// A layout is usable on a board if it has exactly that board's tiles, numbers and harbors.
function layoutOk(kind, L) {
  const B = BOARDS[kind], same = (a, b) => a.length === b.length && a.slice().sort().join() === b.slice().sort().join();
  if (!L || !Array.isArray(L.tiles) || !Array.isArray(L.nums) || !Array.isArray(L.harbors)) return false;
  const tiles = []; for (const t in B.tiles) for (let i = 0; i < B.tiles[t]; i++) tiles.push(t);
  return same(L.tiles, tiles) && same(L.harbors, B.harbors) && same(L.nums.filter(n => n), B.nums) &&
    L.tiles.every((t, i) => (t === 'desert') === !L.nums[i]);
}
// A fresh balanced layout for a board size, with its fairness score.
function randomLayout(kind) {
  const B = BOARDS[kind], topo = TOPOS[kind];
  let tiles, nums;
  do { tiles = placeTerrain(B, topo); nums = tiles && placeNumbers(B, topo, tiles); } while (!nums);
  return { tiles, nums, harbors: shuffle(B.harbors.slice()) };
}

// The 50 fairest boards of each size: the top scorers among 20,000 balanced boards generated with
// the rules above (regenerate with tests/presets.js). Players pick one or shuffle in the menu and lobby.
const BOARD_PRESETS = {
  std: [
    'ohswbodhowbsbshwhws|c435b9026a6b395a848|hbasoaawa',
    'dbwwshsbhowhsbsohow|0ca263b9a9564843b58|bohaaaasw',
    'bsdohbhsbwswohohwsw|5c023935b8a46946a8b|aaoashbwa',
    'wsoobwhhwdossbhbhws|cb6585b930246a9348a|saaoaahwb',
    'sodobhbswsowhbwhwhs|320563c94b6b5a4a898|sabwahaao',
    'bhohswhdwbswoshobws|9845ba3038c695ba246|hasaawboa',
    'wboshdhwowbwsboshsh|8a5ab02c59839b34646|aaoabhsaw',
    'dbhhowoswbhsoswbwhs|0b96c3839b254658a4a|aabsaohwa',
    'bdwsobsobhwhwsoshwh|a059429b6383ca5b648|abaaoshaw',
    'hdowsbwhbhobsowswsh|20b593c4b8965a4a836|baawoaash',
    'osbshosobwbhwshwhwd|8535a24a89bc3b64690|hawaaaobs',
    'odbswhwwbsoshwbhohs|b036598934b24c8a6a5|sbaahwoaa',
    'ohbbwdhsosowwbhshsw|4b36204c9ab9835856a|bashaaowa',
    'wdohbsbswohwbhsoswh|c0ab9b246a639345858|aaoahbwas',
    'wowodshwbowshsbhbhs|65c30a94248a935b6b8|swaahaboa',
    'sosbwhbwsbdhhwhwoso|23438c6b94095a6b85a|aoahaawbs',
    'obhhdwobwshshobwsws|2639046ba85c49b85a3|asaowaabh',
    'dwhwbosbohwbswoshsh|0a6a45462b9b538c893|wbaoaasah',
    'hbdwsowobhbswsohhws|930abc5563b8496284a|ahsbaoaaw',
    'bwodshsohobwbwshshw|859024ca6ab3456983b|hsawaboaa',
    'ohwwsbdhboswohbhsws|29348b0ca5458396b6a|aahaosawb',
    'dsbshwowbshwowbshoh|0288454a5b6336c9b9a|aaaoswhba',
    'sbohwhssodbowhswbwh|46ab296c403589a83b5|oahsawbaa',
    'dswobohwswsbhobhshw|062394b6b85a39a845c|aaoabwhsa',
    'bshdwowhbhboswoshsw|325083b5a48969ab46c|oaaaswabh',
    'bdwwosohbwhsohsbswh|60c5b982a8a434b3596|haawoabas',
    'sbswhwohsbhwbhwsodo|36a5c5348b92a98460b|abhaoasaw',
    'hsowbhsshsdbwbhwowo|28c9345b8b04a56a639|sbhawaaao',
    'bwbdsoshwhbhsosowhw|38502a63b95448acb96|hbwaaasoa',
    'owbhdhswsbwbhohosws|cab5035298948a46b63|baaasowah',
    'bswdobohwhwssbshhow|6250a4c948a6539bb83|sbaaoahaw',
    'wsdsbwhwohboswohbhs|320969ca34b58a56b84|haaawasbo',
    'osdhwohsoswsbwhbhbw|3a02656893b5bc494a8|oaasbwhaa',
    'whwodbhhshosbobwsws|a5ab028c835b9464693|swbaahoaa',
    'ohdwbshhowbosbhswsw|490a63283a49cb5658b|aaahbswao',
    'dhsswbohbhwsswboohw|0ac456a323b58946b89|hbwasaaoa',
    'bdwsobhwbhowsowshsh|90883cb294a3b6545a6|boahaawas',
    'bshwdosbhbwhwohsswo|24830c96b58b46a3a95|ahaaoabsw',
    'shbdoshwsbowhwhsbow|9340898cb235a54b6a6|oaaawhasb',
    'owdwhobobshsswbwhsh|bc0656a3b329458a849|aawsaboah',
    'whdhbsosohwbwsbohws|a305bca38489295b646|owsabaaha',
    'sbwhwdbbsoshwhwosoh|8c4b90648329a5ba365|soahawaba',
    'odwshbsbwowhsbsohwh|c06a63b82943ba85594|awsaohaba',
    'bwdshsobobhwwswshoh|820b9bac35358a96464|wasbaaaoh',
    'obhsdwbhwshwsbwsoho|58c3053629a894b4b6a|oawaashab',
    'shbwdwhsbsbwowhohos|a9a503c248589b3b646|sabahwoaa',
    'wsbhohdwbwswohohsbs|b9593b05c6426a3848a|waabahsao',
    'swhwobdshshswowobhb|23485905b4396cb6a8a|haaaaobsw',
    'hodbwbswohwhswosbsh|c80453a5b983a2b9646|obawahsaa',
    'sbsdowoohsbhwbhwhws|a4609239b3856c5ba84|aaaawshob',
  ],
  big: [
    'hohobswhsodhdbwhbswsoswhbwbwos|cb6959b632040a946acb83534a2858|baswaoaasah',
    'dhohobwowhdhwbswbssohsohsbwbws|0ba5453c8a06b5b32ac82849439696|oawasaahabs',
    'wsosobwwdshssowdobhbhbhwswohbh|9b46369a054b26a084393ba285c5c8|aaswosbhaaa',
    'dsoobdsshsbwowohshshwobwbhwhwb|0a6890ca2a84c89b56943246b5353b|saabwshaaao',
    'oswdbhohodswbswbhbohswswbhohws|829095ac6064b9ab382b3543a6c845|wahaaosbasa',
    'wdwdhohhsbsbsohwoswbsbhohoswbw|90b069342b28934a3a5a8cb6548c65|hsaoaawsbaa',
    'bdhohwsbsbhwohdsbhsbwoswhswowo|90223b465c65530ac8b83b4a96984a|sasahaobawa',
    'bowhwshodboswhwhdwbsowshbsbsho|2384a43606b2b9a5055c4b6398c8a9|sabaoaaswah',
    'sohhbwswoshdosdwbswbshohwbwboh|c4cba8932b40b902398a64653a5658|sshoawaaaba',
    'wdososdhwbwbobsohswohwbhwbhshs|4099350546a89cb43b636ac2a5882b|oabaaaaswsh',
    'dodowsbbsohoshbwshwsobwhwshbhw|060494623cb58948c825b3ba69a5a3|awaahasoasb',
    'dhohodwbswhbwobsohswowshbsbswh|026940b82594b94a3ba6c8553a38c6|asaaohasabw',
    'odbbhwsdoshoosbwbsbwhowhswhwhs|9038b2b04894b5236a39645acac658|aasasaabhwo',
    'dswowbodhoshwbwboshshwbwbohshs|09c6b8303ac4a8b5ab494826235596|aaswsabaoha',
    'wsbsbdsdowhwwhbobobshshhowowhs|92bab0a08a69b45c485369345326c8|washbsoaaaa',
    'owbshdhhbsodwswhbhohbsowsowbws|9824208658904cbc6a36a9b545a3b3|aahawbsaosa',
    'wbshdhwsowosdwshwoobwobhsbhbhs|6239089cac480839352546ab65bab4|hswoaaaabsa',
    'obdwshbshbwsdosobhbhwsowsowhwh|ab0c4584693405362392b9b65c8a8a|sbhaoaaaaws',
    'wsobohsodwbhdbshsowhbowswshbhw|28ca5a4b028509693a5bc6936b4438|aasbawosaha',
    'ohwwbdhdshosohoshwbsboswhswbwb|c3c890a04b58b894394ab56362a256|saoaasahwab',
    'bosswdwdbsosbshwbhhbohwohwswoh|6a5c90a0a2b646b3429c98343b5858|sswaohaaaab',
    'hswdwosshbdbbwosohsbwhshobowhw|6930ba94a90c656cbab43583542828|aaabawsoash',
    'ohbbdsdhsbwobwhshsobwowhshswow|c9640409b2693a84cab5a536b28583|abaahsaaosw',
    'wohbhbwhdwohdsosbshwbhwsowsbso|9a925b680235056a8a3cbc3496484b|absawhsaaao',
    'swsbhbdosdowswhbhboswowhbshohw|b8289b05a0cb9c9853a4a465362643|hawaosasaba',
    'bhbdwodhohswswsbosohohbwbswswh|c39096045a3c5839b8b2b6458a2a46|aobasawahsa',
    'whsbsbwwowhbdbsoshsdhbohsowowh|258a4a28b8460acb5b40939635c963|abawshsaoaa',
    'owdsdowhwbshwsowowhbshbohbsbsh|2609093353a984845cca526b64bab8|aaaaasswbho',
    'sdbobwohdshbobowswshsbhwohwhws|b0562a94045bc9c9488ab6a3823536|hsaaaswaaob',
    'hsddohshwsbhobohsbwswowobhbwsw|6500ba28c453a4526a8c84b93b9693|ahsaawaabos',
    'hsddboshshwbwobohobwhswsowbwhs|5400c6b8b4c4a29a5a5636239b9838|ohaawsaaabs',
    'bswwhdhdobswhbshboohboswohwsws|a6a940b08ac8232393859b64b6c545|waaaahsoabs',
    'hdbsbwdbohswosbohbwowswhsohwhs|50ca95095c6b6234a8ba8b46932384|ahaabosasaw',
    'bhbodshwhwbwbdosohswbhsohswswo|8c930abba82980393b5426a65454c6|haasobaaswa',
    'hdbsowodhbsbwbohohshwswwobhsws|20248a6053c436b5a65ca4b9b89893|saaoahsbaaw',
    'swhwdodoswbwbwbshbsohwohbohshs|29c3050c89a593436a6a6b54b4882b|aahsaowasab',
    'hbddshbbowosowbshohswowwhshswb|3800a9c24cbaa589269b34365b6485|basaaowaahs',
    'wdooswbhbdsoswswhwhohobwbshshb|603a9c492059456aca8b584382bb36|baawhasaaos',
    'dhwsobsohwhwhdosbhsbhwswsbobow|08aca9838cb49045ab252966b54363|aaswaasobah',
    'dshwbodbowbowhbowhswsbshowhshs|0a652b029a838a69bcb536349c4548|ohwaasbaaas',
    'swsdohohsbswswdobhosbhwhwobbhw|324065c5ab436306945c9b8b82aa98|bsahaawoasa',
    'hwddohwwsbsosowhbhbhboswswhobs|4c0058369b2ac4838592a43b69a5b6|aoabhaaassw',
    'wdhhbsdosohosbhsbswowhwhbobwsw|a0b69605acb6c84323b35a89495284|aobasaasahw',
    'hodbdsowsobwhbhwobowsbhshwswsh|350b03c38b6a829258564bc4a6994a|sbohasaaaaw',
    'odoswhswodwohshshbowbwsbshbhbw|808c93543082c9b34652ab9b46a6a5|awbasshaaoa',
    'bwhdhboobswbhsdhowbhswswohosws|a96023498523b30a9b65c6c4b548a8|assabhaaowa',
    'dhwsboswhsbwodbososwhbhhswowbh|03a285689b3ca0298b36b4954a5c64|aoabwaaashs',
    'wodhbsowodwbhshsowbwbhsshwobsh|390564c340596239a8b4b2b85a6a8c|bsaosawaaha',
    'shbdbodwswsbhbhbwswsoshohwowoh|5ac03809c945a5b6b883a92b636424|aaoswasahba',
    'sbohdhwdoboswshwhbbobowswhshsw|a4c609409c5b326a285348a65b3b98|bassaaawoah',
  ],
};
const PRESET_CACHE = {};
function presets(kind) {
  if (!PRESET_CACHE[kind]) PRESET_CACHE[kind] = BOARD_PRESETS[kind].map((code, i) => {
    const L = decodeLayout(code);
    return { i, L, ...boardScore(TOPOS[kind], L.tiles, L.nums) };
  });
  return PRESET_CACHE[kind];
}

function newGame(cfg) {
  const n = cfg.players.length;
  const kind = n >= 5 ? 'big' : 'std';
  const B = BOARDS[kind];
  TOPO = TOPOS[kind];
  // The board the players picked (a top board or a shuffle), or else a fresh balanced one.
  const board = cfg.layout && layoutOk(kind, cfg.layout) ? cfg.layout : randomLayout(kind);
  const types = board.harbors;
  const first = randInt(n);
  const order = [];
  for (let i = 0; i < n; i++) order.push((first + i) % n);
  const deck = [];
  for (const t in B.dev) for (let i = 0; i < B.dev[t]; i++) deck.push(t);
  G = {
    version: 1,
    board: kind,
    cfg: { vpTarget: cfg.vpTarget || 10, speed: cfg.speed || 'normal' },
    timer: { on: !!cfg.timer }, // turn timer; the page that runs the game keeps the clock (see ui.js)
    hexes: board.tiles.map((res, i) => ({ res, num: board.nums[i] })),
    harbors: HARBORS[kind].map((e, i) => ({ e, type: types[i] })),
    robber: board.tiles.indexOf('desert'),
    buildings: {},
    roads: {},
    players: cfg.players.map((p, i) => ({
      id: i, name: p.name, color: p.color ?? i, bot: !!p.bot,
      res: emptyRes(), dev: [], knights: 0,
      roadsLeft: 15, settlementsLeft: 5, citiesLeft: 4, lrLen: 0,
    })),
    bank: { wood: B.cards, brick: B.cards, sheep: B.cards, wheat: B.cards, ore: B.cards },
    devDeck: shuffle(deck),
    phase: 'setup',
    setupOrder: order.concat(order.slice().reverse()),
    setupIdx: 0,
    setupStep: 'settlement',
    lastSetupV: -1,
    first, cur: first, turn: 0, stage: 'setup', sbFrom: -1,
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

// 'special' is the build phase between turns in 5 and 6 player games.
function buildStage() { return G.stage === 'main' || G.stage === 'special'; }
function canBuild(pid, what) {
  if (G.phase !== 'main' || !buildStage() || pid !== G.cur) return false;
  return buildable(pid, what);
}
// Could this player afford and place it right now, ignoring whose turn it is?
function buildable(pid, what) {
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
  // You can only win on your own turn, never in the build phase between turns.
  if (G.phase !== 'main' || G.stage === 'special') return false;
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
  if (!d1 && !d2 && G.cfg.dice === 'balanced') [d1, d2] = drawBalanced();
  d1 = d1 || rollDie();
  d2 = d2 || rollDie();
  const s = d1 + d2;
  G.dice = [d1, d2];
  G.rolled = true;
  G.rollSeq++;
  G.diceHist[s]++;
  (G.rolls = G.rolls || []).push(s); // recent totals for the dice tracker
  if (G.rolls.length > 40) G.rolls.shift();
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
  if (G.phase !== 'main' || G.stage !== 'robber' || h === G.robber || !(h >= 0 && h < G.hexes.length)) return false;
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
    const r = pool[randInt(pool.length)];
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
  if (G.phase !== 'main' || (!free && !buildStage())) return false;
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
  if (G.phase !== 'main' || !buildStage() || p.settlementsLeft <= 0) return false;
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
  if (G.phase !== 'main' || !buildStage() || p.citiesLeft <= 0) return false;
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
  if (G.phase !== 'main' || !buildStage() || !G.devDeck.length || !canAfford(pid, COST.dev)) return false;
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
  if (G.phase !== 'main' || pid !== G.cur || G.stage === 'special') return 'You can only play cards on your own turn.';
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
// With 5 or 6 players a build phase follows every turn: each other player, in turn order, may
// build or buy development cards (no trading, no playing development cards), then the next turn
// starts. G.cur is the builder during it and G.sbFrom is the player whose turn just ended.
// Ending your build phase also goes through endTurn, so the End turn button and bots need nothing new.
function endTurn() {
  if (G.phase !== 'main') return false;
  if (G.stage === 'special') return nextBuilder();
  if (G.stage !== 'main') return false;
  G.offer = null;
  G.trade = null;
  if (G.players.length >= 5) { G.sbFrom = G.cur; return nextBuilder(); }
  return startTurn((G.cur + 1) % G.players.length);
}

// Players who cannot build anything, or who are disconnected, are skipped.
function canSpecialBuild(pid) {
  return !G.players[pid].away && ['city', 'settlement', 'road', 'dev'].some(w => buildable(pid, w));
}

function nextBuilder() {
  const n = G.players.length;
  for (let p = (G.cur + 1) % n; p !== G.sbFrom; p = (p + 1) % n) {
    if (canSpecialBuild(p)) {
      G.cur = p;
      G.stage = 'special';
      G.botActs = 0;
      return true;
    }
  }
  return startTurn((G.sbFrom + 1) % n);
}

function startTurn(pid) {
  G.cur = pid;
  G.sbFrom = -1;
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
