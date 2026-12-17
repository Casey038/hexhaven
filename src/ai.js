/* Hexhaven bots: heuristic players that use the same rule functions as humans. */
'use strict';

const RES_W = { wood: 1.05, brick: 1.05, sheep: 0.85, wheat: 1.0, ore: 0.95 };

function hexPips(h) { const p = PIPS(G.hexes[h].num); return h === G.robber ? p * 0.5 : p; }

function incomeOf(pid) {
  const inc = emptyRes();
  for (const k in G.buildings) {
    const b = G.buildings[k];
    if (b.p !== pid) continue;
    const m = b.t === 'c' ? 2 : 1;
    TOPO.vertices[k].hexes.forEach(h => {
      const r = G.hexes[h].res;
      if (r !== 'desert') inc[r] += PIPS(G.hexes[h].num) * m;
    });
  }
  return inc;
}

function vertexProd(v) {
  return TOPO.vertices[v].hexes.reduce((s, h) => s + (G.hexes[h].res === 'desert' ? 0 : hexPips(h)), 0);
}

function vertexValue(v, pid, inc) {
  inc = inc || incomeOf(pid);
  let val = 0;
  const seen = new Set();
  TOPO.vertices[v].hexes.forEach(h => {
    const r = G.hexes[h].res;
    if (r === 'desert') return;
    let w = RES_W[r];
    if (inc[r] === 0 && !seen.has(r)) w *= 1.3;
    seen.add(r);
    val += hexPips(h) * w;
  });
  const port = portAt(v);
  if (port === 'any') val += 1.2;
  else if (port) {
    const near = TOPO.vertices[v].hexes.filter(h => G.hexes[h].res === port).reduce((s, h) => s + hexPips(h), 0);
    val += 0.6 + (inc[port] + near) * 0.3;
  }
  return val;
}

function missing(res, cost) {
  let m = 0;
  for (const k in cost) m += Math.max(0, cost[k] - (res[k] || 0));
  return m;
}

function argmax(list, f) {
  let best = null, bs = -Infinity;
  for (const x of list) { const s = f(x); if (s > bs) { bs = s; best = x; } }
  return best;
}

/* ---------- Setup ---------- */
function bestSetupVertex(pid) {
  const inc = incomeOf(pid);
  return argmax(legalSettlementSpots(pid, true), v => vertexValue(v, pid, inc) + Math.random() * 0.4);
}

function bestSetupRoad(pid) {
  const from = G.lastSetupV;
  const inc = incomeOf(pid);
  return argmax(legalRoadSpots(pid, from), e => {
    const w = otherEnd(e, from);
    let s = 0;
    TOPO.vertices[w].adj.forEach(x => { if (x !== from && vertexFree(x)) s = Math.max(s, vertexValue(x, pid, inc)); });
    return s + Math.random() * 0.2;
  });
}

/* ---------- Planning ---------- */
// Shortest path (in new roads) from the bot's network to a good open settlement spot.
function roadTarget(pid) {
  const dist = new Map(), first = new Map();
  const q = [];
  for (const v of TOPO.vertices) {
    const b = G.buildings[v.id];
    if (b && b.p !== pid) continue;
    if ((b && b.p === pid) || v.edges.some(e => roadAt(e) === pid)) {
      dist.set(v.id, 0); first.set(v.id, null); q.push(v.id);
    }
  }
  const inc = incomeOf(pid);
  let best = null, bs = -1;
  while (q.length) {
    const u = q.shift();
    const d = dist.get(u);
    if (d >= 4) continue;
    for (const e of TOPO.vertices[u].edges) {
      if (roadAt(e) !== -1) continue;
      const w = otherEnd(e, u);
      if (dist.has(w)) continue;
      dist.set(w, d + 1);
      first.set(w, first.get(u) ?? e);
      if (G.buildings[w]) continue;
      if (vertexFree(w)) {
        const s = vertexValue(w, pid, inc) / Math.pow(d + 1, 0.9);
        if (s > bs) { bs = s; best = { e: first.get(w), dist: d + 1, v: w }; }
      }
      q.push(w);
    }
  }
  return best;
}

function bestLongestRoadEdge(pid) {
  let best = null, bs = -1;
  for (const e of legalRoadSpots(pid)) {
    G.roads[e] = pid;
    const l = longestFor(pid);
    delete G.roads[e];
    const s = l + Math.random() * 0.1;
    if (s > bs) { bs = s; best = e; }
  }
  return best;
}

function botGoals(pid) {
  const p = G.players[pid];
  const goals = [];
  const inc = incomeOf(pid);
  const cs = p.citiesLeft > 0 ? legalCitySpots(pid) : [];
  if (cs.length) {
    const v = argmax(cs, vertexProd);
    goals.push({ type: 'city', v, cost: COST.city, value: 3.0 + vertexProd(v) * 0.05 });
  }
  const ss = p.settlementsLeft > 0 ? legalSettlementSpots(pid, false) : [];
  if (ss.length) {
    const v = argmax(ss, x => vertexValue(x, pid, inc));
    goals.push({ type: 'settlement', v, cost: COST.settlement, value: 3.4 + vertexValue(v, pid, inc) * 0.04 });
  }
  let hasRoadGoal = false;
  if (p.settlementsLeft > 0 && p.roadsLeft > 0) {
    const t = roadTarget(pid);
    if (t) {
      goals.push({ type: 'road', e: t.e, cost: COST.road, value: ss.length ? 1.0 : 2.6 - 0.35 * t.dist });
      hasRoadGoal = true;
    }
  }
  if (!hasRoadGoal && p.roadsLeft > 0) {
    const others = Math.max(0, ...G.players.filter(o => o.id !== pid).map(o => o.lrLen));
    if (G.longestRoad !== pid && p.lrLen >= 3 && others - p.lrLen <= 2) {
      const e = bestLongestRoadEdge(pid);
      if (e !== null) goals.push({ type: 'lroad', e, cost: COST.road, value: 1.4 });
    }
  }
  if (G.devDeck.length) goals.push({ type: 'dev', cost: COST.dev, value: 1.5 });
  return goals;
}

function scoreGoals(goals, res) {
  goals.forEach(g => (g.score = g.value / (1 + 1.3 * missing(res, g.cost))));
  goals.sort((a, b) => b.score - a.score);
  return goals;
}

function handScore(pid, res, goals) {
  let best = 0, second = 0;
  goals.forEach(g => {
    const s = g.value / (1 + 1.3 * missing(res, g.cost));
    if (s > best) { second = best; best = s; } else if (s > second) second = s;
  });
  const n = sumRes(res);
  return best + second * 0.25 + 0.03 * n - (n > 7 ? (n - 7) * 0.06 : 0);
}

// Would bot `bid` give `give` and receive `get` from `fromPid`?
function botAccepts(bid, give, get, fromPid) {
  const b = G.players[bid];
  if (!hasRes(b.res, give)) return false;
  if (totalVPKnown(fromPid) >= G.cfg.vpTarget - 2) return false;
  const goals = botGoals(bid);
  const before = handScore(bid, b.res, goals);
  const after = handScore(bid, addRes(subRes(b.res, give), get), goals);
  return after > before + 0.03;
}
function totalVPKnown(pid) { return publicVP(pid); }

/* ---------- Robber, discards, stealing ---------- */
function botRobberHex(pid) {
  let best = -1, bs = -Infinity;
  G.hexes.forEach((h, i) => {
    if (i === G.robber) return;
    const pips = PIPS(h.num);
    let s = 0;
    TOPO.hexes[i].v.forEach(v => {
      const b = G.buildings[v];
      if (!b) return;
      const m = b.t === 'c' ? 2 : 1;
      if (b.p === pid) s -= pips * m * 3 + 2;
      else s += pips * m * (1 + 0.3 * publicVP(b.p)) + (sumRes(G.players[b.p].res) > 0 ? 1 : 0);
    });
    s += Math.random() * 0.5;
    if (s > bs) { bs = s; best = i; }
  });
  return best;
}

function botStealTarget(pid) {
  return argmax(G.stealFrom, o => publicVP(o) * 2 + sumRes(G.players[o].res) + Math.random());
}

function botDiscardChoice(pid, n) {
  const res = { ...G.players[pid].res };
  const goals = scoreGoals(botGoals(pid), res);
  const keep = goals.length ? goals[0].cost : {};
  const drop = emptyRes();
  for (let i = 0; i < n; i++) {
    const r = argmax(RES.filter(k => res[k] > 0), k => res[k] - (keep[k] || 0) * 1.5 + Math.random() * 0.1);
    res[r]--; drop[r]++;
  }
  return drop;
}

function robberHurts(pid) {
  if (PIPS(G.hexes[G.robber].num) < 3) return false;
  return TOPO.hexes[G.robber].v.some(v => G.buildings[v] && G.buildings[v].p === pid);
}

/* ---------- Development cards ---------- */
function botMaybePlayDev(pid) {
  if (G.devPlayed) return false;
  const p = G.players[pid];
  const ready = t => canPlayDev(pid, t);
  if (ready('knight')) {
    const lead = G.largestArmy < 0 ? 2 : G.players[G.largestArmy].knights;
    const armyGain = G.largestArmy !== pid && p.knights + 1 >= 3 && p.knights + 1 > lead;
    if (robberHurts(pid) || armyGain) return playKnight();
  }
  if (G.stage !== 'main') return false;
  if (ready('road') && p.roadsLeft > 0 && (roadTarget(pid) || p.lrLen >= 3)) return playRoadBuilding();
  if (ready('plenty')) {
    const goals = scoreGoals(botGoals(pid), p.res);
    const want = [];
    if (goals.length) {
      const need = subRes(goals[0].cost, p.res);
      RES.forEach(r => { for (let i = 0; i < need[r] && want.length < 2; i++) want.push(r); });
    }
    while (want.length < 2) want.push(argmax(RES, r => G.bank[r] - p.res[r] * 2));
    const w = emptyRes(); want.forEach(r => w[r]++);
    if (hasRes(G.bank, w)) return playYearOfPlenty(want[0], want[1]);
  }
  if (ready('monopoly')) {
    const goals = scoreGoals(botGoals(pid), p.res);
    const need = goals.length ? goals[0].cost : {};
    const r = argmax(RES, k => G.players.reduce((s, o) => s + (o.id === pid ? 0 : o.res[k]), 0) * ((need[k] || 0) > p.res[k] ? 1.4 : 1));
    const take = G.players.reduce((s, o) => s + (o.id === pid ? 0 : o.res[r]), 0);
    if (take >= 3) return playMonopoly(r);
  }
  return false;
}

/* ---------- Trades ---------- */
function botBankTrade(pid, goal) {
  if (G.botBankTrades >= 4) return false;
  const p = G.players[pid];
  const sim = { ...p.res };
  const plan = [];
  for (let guard = 0; guard < 5 && missing(sim, goal.cost) > 0; guard++) {
    const need = RES.find(r => (goal.cost[r] || 0) > sim[r] && G.bank[r] > 0);
    if (!need) break;
    let give = null, bestKey = -Infinity;
    RES.forEach(r => {
      if (r === need) return;
      const ratio = tradeRatio(pid, r);
      const surplus = sim[r] - (goal.cost[r] || 0);
      if (surplus >= ratio) { const key = surplus - ratio * 2; if (key > bestKey) { bestKey = key; give = r; } }
    });
    if (!give) break;
    sim[give] -= tradeRatio(pid, give);
    sim[need] += 1;
    plan.push([give, need]);
  }
  if (plan.length && missing(sim, goal.cost) === 0) {
    G.botBankTrades++;
    return bankTrade(plan[0][0], plan[0][1]);
  }
  return false;
}

// Returns true if it acted (trade done or offer posted to a human).
function botDomesticTrade(pid, goal) {
  if (G.botOffers >= 2) return false;
  const p = G.players[pid];
  const miss = missing(p.res, goal.cost);
  if (miss < 1 || miss > 2) return false;
  const need = RES.find(r => (goal.cost[r] || 0) > p.res[r]);
  const spare = RES.filter(r => r !== need && p.res[r] - (goal.cost[r] || 0) >= 1)
    .sort((a, b) => (p.res[b] - (goal.cost[b] || 0)) - (p.res[a] - (goal.cost[a] || 0)));
  G.botOffers++;
  if (!spare.length) return false;
  const give = emptyRes(), get = emptyRes();
  give[spare[0]] = (G.botOffers === 2 && p.res[spare[0]] - (goal.cost[spare[0]] || 0) >= 2) ? 2 : 1;
  get[need] = 1;
  const targets = G.players.filter(o => o.id !== pid && o.res[need] >= 1 && publicVP(o.id) < G.cfg.vpTarget - 2);
  const yes = targets.filter(o => o.bot && botAccepts(o.id, get, give, pid));
  if (yes.length) {
    const o = argmax(yes, x => -publicVP(x.id));
    return domesticTrade(pid, o.id, give, get);
  }
  const humans = targets.filter(o => !o.bot);
  G.humanOfferAt = G.humanOfferAt || {};
  const last = G.humanOfferAt[pid] ?? -99;
  if (humans.length && miss === 1 && G.turn - last >= G.players.length * 2) {
    G.humanOfferAt[pid] = G.turn;
    G.offer = { from: pid, to: humans.map(h => h.id), idx: 0, give, get };
    log(`{p${pid}} offers ${resText(give)} for ${resText(get)}`);
    return true;
  }
  return false;
}

// Human answer to a bot's offer.
function answerOffer(accept) {
  const o = G.offer;
  if (!o) return false;
  const who = o.to[o.idx];
  if (accept && domesticTrade(o.from, who, o.give, o.get)) { G.offer = null; return true; }
  log(`{p${who}} declined.`);
  o.idx++;
  if (o.idx >= o.to.length) G.offer = null;
  return true;
}

/* ---------- Main turn ---------- */
function doGoal(g) {
  switch (g.type) {
    case 'city': return buildCity(g.v);
    case 'settlement': return buildSettlement(g.v);
    case 'road': case 'lroad': return buildRoad(g.e);
    case 'dev': return buyDev();
  }
  return false;
}

function botMain(pid) {
  const p = G.players[pid];
  G.botActs++;
  if (G.botActs > 60) return endTurn();
  if (botMaybePlayDev(pid)) return true;
  const goals = scoreGoals(botGoals(pid), p.res);
  if (!goals.length) return endTurn();
  const primary = goals[0];
  if (canAfford(pid, primary.cost) && doGoal(primary)) return true;
  const total = sumRes(p.res);
  const baseMiss = missing(p.res, primary.cost);
  for (const g of goals.slice(1)) {
    if (!canAfford(pid, g.cost)) continue;
    const after = subRes(p.res, g.cost);
    if ((missing(after, primary.cost) <= baseMiss || total > 7) && doGoal(g)) return true;
  }
  if (botBankTrade(pid, primary)) return true;
  if (goals[1] && missing(p.res, goals[1].cost) <= 1 && botBankTrade(pid, goals[1])) return true;
  if (botDomesticTrade(pid, primary)) return true;
  return endTurn();
}

// Build phase between turns (5 and 6 players): build what helps, no trades, no development cards.
function botSpecial(pid) {
  const p = G.players[pid];
  if (++G.botActs > 20) return endTurn();
  const goals = scoreGoals(botGoals(pid), p.res);
  const primary = goals[0];
  if (primary && canAfford(pid, primary.cost) && doGoal(primary)) return true;
  const total = sumRes(p.res);
  const baseMiss = primary ? missing(p.res, primary.cost) : 0;
  for (const g of goals.slice(1)) {
    if (!canAfford(pid, g.cost)) continue;
    const after = subRes(p.res, g.cost);
    // Same test as on its own turn, plus: spend down a big hand before someone rolls a 7.
    if ((missing(after, primary.cost) <= baseMiss || total > 7) && doGoal(g)) return true;
  }
  return endTurn();
}

// One bot action. Returns true if something happened.
function botStep() {
  if (!G || G.phase === 'over' || G.offer) return false;
  if (G.stage === 'discard') {
    const bp = Object.keys(G.pendingDiscards).map(Number).find(id => G.players[id].bot);
    if (bp === undefined) return false;
    return discard(bp, botDiscardChoice(bp, G.pendingDiscards[bp]));
  }
  const pid = G.cur;
  if (!G.players[pid].bot) return false;
  if (G.phase === 'setup') {
    if (G.setupStep === 'settlement') return setupPlaceSettlement(bestSetupVertex(pid));
    return setupPlaceRoad(bestSetupRoad(pid));
  }
  switch (G.stage) {
    case 'preroll':
      if (robberHurts(pid) && canPlayDev(pid, 'knight')) return playKnight();
      return rollDice();
    case 'robber': return moveRobber(botRobberHex(pid));
    case 'steal': return steal(botStealTarget(pid));
    case 'roadbuild': {
      const t = roadTarget(pid);
      const e = t ? t.e : bestLongestRoadEdge(pid);
      if (e !== null && buildRoad(e)) return true;
      G.freeRoads = 0; G.stage = G.rbReturn;
      return true;
    }
    case 'main': return botMain(pid);
    case 'special': return botSpecial(pid);
  }
  return false;
}

/* ---------- Player-to-player offers from the player whose turn it is ---------- */
function proposeTrade(give, get) {
  give = cleanRes(give); get = cleanRes(get);
  const pid = G.cur;
  if (G.phase !== 'main' || G.stage !== 'main') return false;
  if (sumRes(give) < 1 || sumRes(get) < 1 || RES.some(r => give[r] && get[r]) || !hasRes(G.players[pid].res, give)) return false;
  const resp = {}, lack = {};
  G.players.forEach(o => {
    if (o.id === pid) return;
    const short = RES.filter(r => get[r] > o.res[r]);
    if (short.length) { resp[o.id] = 'cant'; lack[o.id] = short; }
    else if (o.bot) resp[o.id] = botAccepts(o.id, get, give, pid) ? 'yes' : 'no';
    else resp[o.id] = 'ask';
  });
  G.tradeSeq = (G.tradeSeq || 0) + 1;
  G.trade = { id: G.tradeSeq, from: pid, give, get, resp, lack };
  log(`{p${pid}} offered ${resText(give)} for ${resText(get)}`);
  if (Object.values(resp).every(v => v === 'cant')) log('Nobody has those cards, so the offer is declined.');
  return true;
}
function respondTrade(pid, yes) {
  const t = G.trade;
  if (!t || t.from === pid || t.resp[pid] !== 'ask' || G.players[pid].bot) return false;
  const short = RES.filter(r => t.get[r] > G.players[pid].res[r]);
  if (yes && short.length) { t.resp[pid] = 'cant'; t.lack = t.lack || {}; t.lack[pid] = short; }
  else t.resp[pid] = yes ? 'yes' : 'no';
  return true;
}
function executeTrade(pid) {
  const t = G.trade;
  if (!t || t.resp[pid] !== 'yes') return false;
  if (domesticTrade(t.from, pid, t.give, t.get)) { G.trade = null; return true; }
  t.resp[pid] = 'cant';
  t.lack = t.lack || {};
  t.lack[pid] = RES.filter(r => t.get[r] > G.players[pid].res[r]);
  return false;
}
