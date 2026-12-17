// Plays bot-only games with no browser and checks rule invariants after every action.
// Usage: node tests/sim.js [games]
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const SRC = path.join(__dirname, '..', 'src');
const src = fs.readFileSync(path.join(SRC, 'engine.js'), 'utf8') + '\n' + fs.readFileSync(path.join(SRC, 'ai.js'), 'utf8') +
  '\n;globalThis.__api = { newGame, botStep, get G() { return G; }, TOPO, RES, sumRes, totalVP, longestFor, vertexFree, HARBOR_SLOTS };';
const ctx = { console, Math, Set, Map, JSON, Array, Object };
vm.createContext(ctx);
vm.runInContext(src, ctx);
const A = ctx.__api;

function check(G) {
  for (const r of A.RES) {
    const tot = G.bank[r] + G.players.reduce((s, p) => s + p.res[r], 0);
    if (tot !== 19) throw new Error('resource leak ' + r + ' ' + tot);
    if (G.bank[r] < 0) throw new Error('bank negative');
    G.players.forEach(p => { if (p.res[r] < 0) throw new Error('player negative'); });
  }
  const devTotal = G.devDeck.length + G.players.reduce((s, p) => s + p.dev.length + p.knights, 0);
  if (devTotal > 25) throw new Error('dev cards duplicated');
  for (const k in G.buildings) {
    for (const a of A.TOPO.vertices[k].adj) if (G.buildings[a]) throw new Error('distance rule broken');
  }
  G.players.forEach(p => {
    const s = Object.values(G.buildings).filter(b => b.p === p.id && b.t === 's').length;
    const c = Object.values(G.buildings).filter(b => b.p === p.id && b.t === 'c').length;
    const r = Object.values(G.roads).filter(o => o === p.id).length;
    if (s + p.settlementsLeft !== 5 || c + p.citiesLeft !== 4 || r + p.roadsLeft !== 15) throw new Error('piece count off');
  });
}

const N = +(process.argv[2] || 200);
let turns = [], wins = [0, 0, 0, 0], sevens = 0, lr = 0, la = 0, stuck = 0;
const t0 = Date.now();
for (let g = 0; g < N; g++) {
  const n = g % 3 === 0 ? 3 : 4;
  const players = [];
  for (let i = 0; i < n; i++) players.push({ name: 'B' + i, bot: true });
  A.newGame({ players, vpTarget: 10 });
  let steps = 0;
  while (A.G.phase !== 'over') {
    const ok = A.botStep();
    if (!ok) { stuck++; console.log('STUCK', A.G.phase, A.G.stage, A.G.cur); break; }
    check(A.G);
    if (++steps > 20000) { console.log('TOO LONG', A.G.turn); stuck++; break; }
  }
  if (A.G.phase === 'over') {
    turns.push(A.G.turn); wins[A.G.winner]++;
    sevens += A.G.diceHist[7];
    if (A.G.longestRoad >= 0) lr++;
    if (A.G.largestArmy >= 0) la++;
    if (A.totalVP(A.G.winner) < 10) throw new Error('bad winner');
  }
}
turns.sort((a, b) => a - b);
console.log({ games: N, stuck, medianTurns: turns[turns.length >> 1], minTurns: turns[0], maxTurns: turns[turns.length - 1], wins, lrGames: lr, laGames: la, ms: Date.now() - t0 });
console.log('coast edges', A.TOPO.coast.length, 'vertices', A.TOPO.vertices.length, 'edges', A.TOPO.edges.length, 'harbors', A.HARBOR_SLOTS);
