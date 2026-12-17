// Regenerates the top boards embedded in src/engine.js (BOARD_PRESETS): builds COUNT balanced boards
// per size with the engine's own rules, scores them, and prints the 50 fairest of each as JSON.
// Usage: node tests/presets.js src/engine.js 20000 > presets.json
const fs = require('fs'), vm = require('vm');
const [engine, count] = [process.argv[2], +process.argv[3]];
const c = { Math, Set, Map, JSON, Array, Object, Uint32Array, console, crypto: require('crypto').webcrypto }; vm.createContext(c);
vm.runInContext(fs.readFileSync(engine, 'utf8') + ';globalThis.api = { randomLayout, boardScore, encodeLayout, TOPOS, layoutOk };', c);
const A = c.api, out = {};
for (const kind of ['std', 'big']) {
  const t0 = Date.now(), seen = new Set(), all = [];
  for (let i = 0; i < count; i++) {
    const L = A.randomLayout(kind), code = A.encodeLayout(L);
    if (seen.has(code)) continue; seen.add(code);
    if (!A.layoutOk(kind, L)) throw new Error('bad layout');
    all.push({ code, ...A.boardScore(A.TOPOS[kind], L.tiles, L.nums) });
  }
  all.sort((a, b) => b.score - a.score || (b.eighth / b.top) - (a.eighth / a.top));
  const q = p => all[Math.floor(all.length * p)].score;
  console.error(`${kind}: ${all.length} boards in ${Date.now() - t0} ms | score best ${all[0].score}, top-50 cutoff ${all[49].score}, 90th pct ${q(0.1)}, median ${q(0.5)}, 10th pct ${q(0.9)}, worst ${all[all.length - 1].score}`);
  console.error('   best board pips per resource:', JSON.stringify(all[0].pips), 'best corner', all[0].top, '8th corner', all[0].eighth);
  out[kind] = all.slice(0, 50).map(b => b.code);
}
process.stdout.write(JSON.stringify(out));
