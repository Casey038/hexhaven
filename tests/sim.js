// Plays bot-only games with no browser and checks rule invariants after every action.
// Cycles through 3, 4, 5 and 6 players, so both boards and the build phase get covered.
// Usage: node tests/sim.js [games]
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const SRC = path.join(__dirname, '..', 'src');
const src = fs.readFileSync(path.join(SRC, 'engine.js'), 'utf8') + '\n' + fs.readFileSync(path.join(SRC, 'ai.js'), 'utf8') +
  '\n;globalThis.__api = { newGame, botStep, get G() { return G; }, get TOPO() { return TOPO; }, TOPOS, HARBORS, BOARDS, RES, sumRes, totalVP, longestFor, vertexFree };';
const ctx = { console, Math, Set, Map, JSON, Array, Object, Uint32Array, crypto: require('crypto').webcrypto };
vm.createContext(ctx);
vm.runInContext(src, ctx);
const A = ctx.__api;
const sum = o => Object.values(o).reduce((a, b) => a + b, 0);

// Board layouts: sizes, harbor spacing, and tile and number counts that match.
for (const k of ['std', 'big']) {
  const T = A.TOPOS[k], B = A.BOARDS[k], H = A.HARBORS[k];
  if (sum(B.tiles) !== T.hexes.length) throw new Error(k + ': tile count does not match the board');
  if (B.nums.length !== T.hexes.length - B.tiles.desert) throw new Error(k + ': number tokens do not match the board');
  if (sum(B.harborGaps) !== T.coast.length) throw new Error(k + ': harbor gaps do not go around the coast');
  if (H.length !== B.harbors.length || new Set(H).size !== H.length) throw new Error(k + ': harbor slots');
  const used = new Set();
  for (const e of H) for (const v of T.edges[e].v) { if (used.has(v)) throw new Error(k + ': two harbors share a corner'); used.add(v); }
}

function check(G) {
  const B = A.BOARDS[G.board];
  if (A.TOPO !== A.TOPOS[G.board]) throw new Error('board and TOPO out of sync');
  for (const r of A.RES) {
    const tot = G.bank[r] + G.players.reduce((s, p) => s + p.res[r], 0);
    if (tot !== B.cards) throw new Error('resource leak ' + r + ' ' + tot);
    if (G.bank[r] < 0) throw new Error('bank negative');
    G.players.forEach(p => { if (p.res[r] < 0) throw new Error('player negative'); });
  }
  const devTotal = G.devDeck.length + G.players.reduce((s, p) => s + p.dev.length + p.knights, 0);
  if (devTotal > sum(B.dev)) throw new Error('dev cards duplicated');
  for (const k in G.buildings) {
    for (const a of A.TOPO.vertices[k].adj) if (G.buildings[a]) throw new Error('distance rule broken');
  }
  G.players.forEach(p => {
    const s = Object.values(G.buildings).filter(b => b.p === p.id && b.t === 's').length;
    const c = Object.values(G.buildings).filter(b => b.p === p.id && b.t === 'c').length;
    const r = Object.values(G.roads).filter(o => o === p.id).length;
    if (s + p.settlementsLeft !== 5 || c + p.citiesLeft !== 4 || r + p.roadsLeft !== 15) throw new Error('piece count off');
  });
  if (G.stage === 'special') {
    if (G.players.length < 5) throw new Error('build phase in a 3 or 4 player game');
    if (G.sbFrom < 0 || G.cur === G.sbFrom) throw new Error('build phase for the wrong player');
    if (G.trade || G.offer) throw new Error('trade open during the build phase');
  }
}

const snap = G => ({
  res: G.players.map(p => ({ ...p.res })),
  knights: G.players.map(p => p.knights),
  pieces: G.players.reduce((s, p) => s + p.roadsLeft + p.settlementsLeft + p.citiesLeft, 0),
  devs: G.players.reduce((s, p) => s + p.dev.length, 0),
});

const N = +(process.argv[2] || 200);
const by = {};
let stuck = 0;
const t0 = Date.now();
for (let g = 0; g < N; g++) {
  const n = 3 + (g % 4);
  const st = by[n] || (by[n] = { games: 0, turns: [], wins: Array(n).fill(0), sevens: 0, lr: 0, la: 0, buildSteps: 0, buildsBetweenTurns: 0, devPlays: 0 });
  const players = [];
  for (let i = 0; i < n; i++) players.push({ name: 'B' + i, bot: true });
  A.newGame({ players, vpTarget: 10 });
  if (A.G.board !== (n >= 5 ? 'big' : 'std')) throw new Error('wrong board for ' + n + ' players');
  let steps = 0;
  while (A.G.phase !== 'over') {
    const stage = A.G.stage, turn = A.G.turn, cur = A.G.cur, before = snap(A.G);
    const devBefore = A.G.players.map(p => p.dev.map(d => d.t + '@' + d.turn));
    const ok = A.botStep();
    if (!ok) { stuck++; console.log('STUCK', n, A.G.phase, A.G.stage, A.G.cur); break; }
    check(A.G);
    // A development card may only be played on its owner's turn, from the turn after it was bought,
    // and Victory Point cards are never played at all (they count by themselves).
    A.G.players.forEach((p, i) => {
      const gone = devBefore[i].slice();
      p.dev.forEach(d => { const k = gone.indexOf(d.t + '@' + d.turn); if (k >= 0) gone.splice(k, 1); });
      gone.forEach(x => {
        const [t, bought] = x.split('@');
        if (t === 'vp') throw new Error('a Victory Point card was played');
        if (i !== cur) throw new Error('development card played outside its owner\'s turn');
        if (+bought >= turn) throw new Error('development card played on the turn it was bought');
        st.devPlays++;
      });
    });
    if (stage === 'special') {
      const after = snap(A.G);
      st.buildSteps++;
      // A game can end here only when the build phase finished and the winner's own turn began.
      if (A.G.phase === 'over' && (A.G.turn !== turn + 1 || A.G.winner !== A.G.cur)) throw new Error('someone won during the build phase');
      if (after.knights.some((k, i) => k !== before.knights[i])) throw new Error('development card played in the build phase');
      if (after.res.some((r, i) => A.RES.some(k => r[k] > before.res[i][k]))) throw new Error('cards gained in the build phase');
      if (after.pieces < before.pieces || after.devs > before.devs) st.buildsBetweenTurns++;
    }
    if (++steps > 40000) { console.log('TOO LONG', n, A.G.turn); stuck++; break; }
  }
  if (A.G.phase === 'over') {
    st.games++;
    st.turns.push(A.G.turn); st.wins[A.G.winner]++;
    st.sevens += A.G.diceHist[7];
    if (A.G.longestRoad >= 0) st.lr++;
    if (A.G.largestArmy >= 0) st.la++;
    if (A.totalVP(A.G.winner) < 10) throw new Error('bad winner');
    if (A.G.winner !== A.G.cur) throw new Error('won outside their own turn');
  }
}
for (const n in by) {
  const s = by[n];
  s.turns.sort((a, b) => a - b);
  console.log(`${n} players:`, { games: s.games, medianTurns: s.turns[s.turns.length >> 1], minTurns: s.turns[0], maxTurns: s.turns[s.turns.length - 1], wins: s.wins, lrGames: s.lr, laGames: s.la, buildPhaseSteps: s.buildSteps, buildsBetweenTurns: s.buildsBetweenTurns, devCardsPlayed: s.devPlays });
}
for (const k of ['std', 'big']) {
  const T = A.TOPOS[k];
  console.log(`${k} board: hexes ${T.hexes.length}, vertices ${T.vertices.length}, edges ${T.edges.length}, coast edges ${T.coast.length}, harbors ${A.HARBORS[k].length}, viewBox ${T.view.join(' ')}`);
}
console.log({ games: N, stuck, ms: Date.now() - t0 });
