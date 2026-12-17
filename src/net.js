/* Hexhaven online play: one host runs the game, other players join with a room code.
   Uses PeerJS (WebRTC data channels) with the free PeerJS cloud broker for matchmaking. */
'use strict';

const NET_PREFIX = 'hexhaven2-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BOT_NAMES = ['Mara', 'Otto', 'Juno', 'Ivo', 'Sela', 'Bram'];
const NET = { role: null, code: '', peer: null, conns: [], conn: null, seat: 0, name: '', status: '', error: '', lobby: null, started: false, joinTimer: null };

// How browsers find each other. STUN is enough on most home networks. Some networks (certain ISPs,
// phone hotspots, VPNs, work or school wifi) block direct connections, and then only a TURN relay
// works. The relay servers built into PeerJS no longer exist, so a relay has to be added here
// (or passed in the page address: ?turn=turn:HOST:PORT&turnuser=NAME&turnpass=SECRET).
const STUN_SERVERS = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
const TURN_SERVERS = [];
const CANT_REACH = 'Could not reach the host. Check that their game tab is still open. If it is, your network may be blocking the connection: try another wifi or a phone hotspot, or turn off your VPN.';

function peerOptions() {
  const q = new URLSearchParams(location.search);
  const ice = STUN_SERVERS.concat(TURN_SERVERS);
  if (q.get('turn')) ice.push({ urls: q.get('turn'), username: q.get('turnuser') || '', credential: q.get('turnpass') || '' });
  const config = { iceServers: ice };
  if (q.get('relay') === '1') config.iceTransportPolicy = 'relay'; // testing: force every connection through the relay
  if (q.get('peerhost')) {
    return { host: q.get('peerhost'), port: +(q.get('peerport') || 9000), path: q.get('peerpath') || '/', secure: q.get('peersecure') === '1', debug: 0, config };
  }
  return { host: '0.peerjs.com', port: 443, path: '/', secure: true, debug: 0, config };
}
// How long a friend waits for the host before being told what to try. ?jointimeout=MS shortens it for tests.
function joinWait() { return +new URLSearchParams(location.search).get('jointimeout') || 20000; }
function newCode() { let s = ''; for (let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return s; }
function myToken() {
  let t = load('hexhaven.token');
  if (!t) { t = Math.random().toString(36).slice(2) + Date.now().toString(36); store('hexhaven.token', t); }
  return t;
}
function cleanName(s) { return String(s || '').replace(/[^\p{L}\p{N} ._'-]/gu, '').trim().slice(0, 16) || 'Player'; }
function netStop() {
  try { if (NET.peer) NET.peer.destroy(); } catch (e) { /* already closed */ }
  clearTimeout(NET.joinTimer);
  Object.assign(NET, { role: null, code: '', peer: null, conns: [], conn: null, seat: 0, status: '', error: '', lobby: null, started: false, joinTimer: null });
}
function online() { return !!NET.role && NET.started; }

/* ---------- host ---------- */
function hostCreate(name, n, vp, speed) {
  netStop();
  NET.role = 'host'; NET.seat = 0; NET.name = cleanName(name); NET.status = 'connecting';
  NET.lobby = { n, vp, speed, seats: [{ kind: 'host', name: NET.name, token: myToken() }] };
  while (NET.lobby.seats.length < MAX_PLAYERS) NET.lobby.seats.push({ kind: 'open' });
  NET.lobby.board = boardChoice(kindFor(n)); // the board picked in the menu; the host can change it in the lobby
  NET.lobby.timer = UI.setup.timer !== false;
  openHostPeer(newCode());
}

function openHostPeer(code, tries = 0) {
  NET.code = code;
  const peer = new Peer(NET_PREFIX + code, peerOptions());
  NET.peer = peer;
  peer.on('open', () => { NET.status = 'open'; NET.error = ''; refresh(); });
  peer.on('connection', conn => {
    conn.lastSeen = Date.now();
    conn.on('data', d => { conn.lastSeen = Date.now(); hostOnData(conn, d); });
    conn.on('close', () => hostOnClose(conn));
    conn.on('error', () => hostOnClose(conn));
  });
  peer.on('disconnected', () => { setTimeout(() => { try { if (!peer.destroyed) peer.reconnect(); } catch (e) { /* retry later */ } }, 1500); });
  peer.on('error', err => {
    if (err.type === 'unavailable-id' && tries < 5) {
      peer.destroy();
      // A reopened room keeps its code; the broker may need a moment to release it.
      setTimeout(() => openHostPeer(NET.started ? code : newCode(), tries + 1), NET.started ? 3000 : 0);
      return;
    }
    if (err.type === 'peer-unavailable') return;
    NET.status = 'error';
    NET.error = netErrorText(err);
    refresh();
  });
}

function netErrorText(err) {
  const t = err && err.type;
  if (t === 'network' || t === 'server-error' || t === 'socket-error') return 'Could not reach the matchmaking server. Check your internet connection.';
  if (t === 'browser-incompatible') return 'This browser does not support online play.';
  if (t === 'unavailable-id') return 'That room code is still in use. Try again in a minute.';
  return 'Connection problem (' + (t || err) + ').';
}

function hostOnData(conn, d) {
  if (!d || typeof d !== 'object') return;
  if (d.t === 'bye') { hostOnClose(conn); try { conn.close(); } catch (e) { /* closed */ } return; }
  if (d.t === 'hello') {
    const tok = String(d.token || ''), name = cleanName(d.name);
    if (NET.started && G) {
      const p = G.players.find(x => x.token && x.token === tok);
      if (!p) { conn.send({ t: 'reject', why: 'That game has already started.' }); return; }
      NET.conns = NET.conns.filter(c => c.seat !== p.id || c === conn);
      conn.seat = p.id;
      if (!NET.conns.includes(conn)) NET.conns.push(conn);
      p.away = false;
      if (p.botCover) { p.bot = false; p.botCover = false; }
      log(`{p${p.id}} is back.`);
      conn.send({ t: 'welcome', seat: p.id, code: NET.code });
      render();
      return;
    }
    const L = NET.lobby;
    let i = L.seats.findIndex((s, k) => k < L.n && s.token === tok && s.kind === 'remote');
    if (i < 0) i = L.seats.findIndex((s, k) => k < L.n && s.kind === 'open');
    if (i < 0) { conn.send({ t: 'reject', why: 'The room is full.' }); return; }
    L.seats[i] = { kind: 'remote', name, token: tok };
    NET.conns = NET.conns.filter(c => c.seat !== i);
    conn.seat = i;
    NET.conns.push(conn);
    conn.send({ t: 'welcome', seat: i, code: NET.code });
    broadcastLobby();
    refresh();
  } else if (d.t === 'act' && conn.seat != null && NET.started) {
    applyAct(conn.seat, String(d.name), Array.isArray(d.args) ? d.args : []);
    render();
  }
}

function hostOnClose(conn) {
  if (!NET.conns.includes(conn)) return;
  NET.conns = NET.conns.filter(c => c !== conn);
  if (conn.seat == null || NET.role !== 'host') return;
  if (NET.started && G) {
    const p = G.players[conn.seat];
    if (p && !NET.conns.some(c => c.seat === conn.seat)) { p.away = true; log(`{p${p.id}} disconnected.`); render(); }
  } else if (NET.lobby) {
    NET.lobby.seats[conn.seat] = { kind: 'open' };
    broadcastLobby();
    refresh();
  }
}

function publicLobby() {
  const L = NET.lobby;
  const board = L.board ? { i: L.board.i, score: L.board.score, pips: L.board.pips, code: encodeLayout(L.board.L) } : null;
  return { n: L.n, vp: L.vp, code: NET.code, seats: L.seats.map(s => ({ kind: s.kind, name: s.name || '' })), board, timer: L.timer !== false };
}
function broadcastLobby() { NET.conns.forEach(c => { if (c.open) c.send({ t: 'lobby', lobby: publicLobby(), seat: c.seat }); }); }

function hostStart() {
  const L = NET.lobby;
  const used = new Set(L.seats.map(s => s.name));
  const bots = BOT_NAMES.filter(b => !used.has(b));
  const players = L.seats.slice(0, L.n).map((s, i) => {
    if (s.kind === 'host' || s.kind === 'remote') return { name: s.name, bot: false, color: i };
    return { name: bots.shift() || 'Bot ' + (i + 1), bot: true, color: i };
  });
  newGame({ vpTarget: L.vp, speed: L.speed, players, layout: L.board && L.board.L, timer: L.timer !== false });
  L.seats.slice(0, L.n).forEach((s, i) => { if (s.token) { G.players[i].token = s.token; G.players[i].remote = s.kind === 'remote'; } });
  G.net = { code: NET.code };
  NET.started = true;
}

// What one remote player is allowed to see.
function redact(state, seat) {
  const c = JSON.parse(JSON.stringify(state));
  c.log = c.log.slice(-160).map(e => ({ t: e.p && e.w && e.w.includes(seat) ? e.p : e.t, turn: e.turn, chat: e.chat, n: e.n }));
  c.devDeck = c.devDeck.map(() => '?');
  delete c.diceDeck; // balanced dice: the order of upcoming rolls never leaves the host
  if (c.trade) delete c.trade.lack; // older games stored why someone declined; never send it
  if (c.timer && c.timer.deadline) c.timer.left = c.timer.deadline - Date.now(); // clocks differ between computers: send time left
  if (c.phase !== 'over') {
    c.players.forEach(p => {
      delete p.token;
      if (p.id === seat) return;
      p.nCards = sumRes(p.res);
      p.res = emptyRes();
      p.dev = p.dev.map(d => ({ t: '?', turn: d.turn }));
    });
  } else c.players.forEach(p => delete p.token);
  return c;
}
function broadcastState() {
  if (NET.role !== 'host' || !NET.started || !G) return;
  NET.conns.forEach(c => { if (c.open && c.seat != null) { try { c.send({ t: 'state', G: redact(G, c.seat) }); } catch (e) { /* channel closing */ } } });
}

function hostResume() {
  // Reopen the saved room with the same code so players can rejoin.
  netStop();
  NET.role = 'host'; NET.seat = 0; NET.started = true; NET.status = 'connecting';
  NET.name = G.players[0].name;
  G.players.forEach(p => { if (p.remote) p.away = true; });
  openHostPeer(G.net.code);
}

/* ---------- client ---------- */
function clientJoin(name, code) {
  netStop();
  NET.role = 'client'; NET.name = cleanName(name); NET.code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  NET.status = 'connecting';
  store('hexhaven.lastjoin', { name: NET.name, code: NET.code });
  const peer = new Peer(undefined, peerOptions());
  NET.peer = peer;
  peer.on('open', connectToHost);
  peer.on('disconnected', () => { setTimeout(() => { try { if (!peer.destroyed) peer.reconnect(); } catch (e) { /* ignore */ } }, 1500); });
  peer.on('error', err => {
    NET.status = 'error';
    NET.error = err.type === 'peer-unavailable' ? `No open room with code ${NET.code}. Check the code with your host.` : netErrorText(err);
    refresh();
  });
  // Without this, a connection that can never form (a blocked network) leaves "Connecting..." up forever.
  clearTimeout(NET.joinTimer);
  NET.joinTimer = setTimeout(() => { if (!NET.lobby && !NET.started) joinFailed(); }, joinWait());
}

// The connection to the host never formed or broke before the host answered.
// Says which step failed, so a friend can tell the host what is going on.
function joinFailed(msg) {
  if (NET.role !== 'client' || NET.status === 'error') return;
  NET.status = 'error';
  if (msg) NET.error = msg;
  else if (!NET.peer || !NET.peer.open) NET.error = 'Could not reach the matchmaking server, so your network may be blocking it. Try another wifi or a phone hotspot, or turn off your VPN. (Step that failed: matchmaking.)';
  else {
    const pc = NET.conn && NET.conn.peerConnection;
    const ice = pc ? pc.iceConnectionState : 'none';
    NET.error = CANT_REACH + ` (Step that failed: direct connection, state ${ice}. Relay: ${TURN_SERVERS.length || new URLSearchParams(location.search).get('turn') ? 'on' : 'not set up'}.)`;
  }
  refresh();
}

function connectToHost() {
  const conn = NET.peer.connect(NET_PREFIX + NET.code, { reliable: true });
  NET.conn = conn;
  conn.on('open', () => { NET.status = 'joined'; NET.error = ''; conn.send({ t: 'hello', name: NET.name, token: myToken() }); refresh(); });
  conn.on('data', d => { NET.lastHost = Date.now(); clientOnData(d); });
  NET.lastHost = Date.now();
  conn.on('close', () => {
    if (NET.role !== 'client' || NET.conn !== conn) return;
    if (!NET.lobby && !NET.started) joinFailed();
    else if (NET.status !== 'error') { NET.status = 'lost'; refresh(); }
  });
  conn.on('error', () => { if (NET.conn === conn && !NET.lobby && !NET.started) joinFailed(); });
}

function clientOnData(d) {
  if (!d || typeof d !== 'object') return;
  if (d.t === 'ping') { netSend({ t: 'pong' }); return; }
  if (d.t === 'welcome') { NET.seat = d.seat; NET.status = 'joined'; NET.error = ''; clearTimeout(NET.joinTimer); }
  else if (d.t === 'reject') {
    NET.status = 'error'; NET.error = String(d.why || 'The host turned the request down.'); clearTimeout(NET.joinTimer);
    if (!NET.started) NET.lobby = null; // show the reason instead of a lobby you are no longer in
  }
  else if (d.t === 'lobby') {
    NET.lobby = d.lobby; NET.seat = d.seat;
    if (!NET.started) {
      if (UI.modal !== 'peek') UI.modal = 'lobby';
      const b = d.lobby && d.lobby.board;
      if (b && b.code !== UI.lobbyCode) { UI.lobbyCode = b.code; lobbyPreview(d.lobby, decodeLayout(b.code)); } // show the host's pick
    }
  }
  else if (d.t === 'state') {
    if (!NET.started) { UI.lastRollSeq = null; UI.prevHand = null; UI.prevDev = null; UI.known = null; }
    NET.started = true;
    G = d.G;
    syncBoard();
    UI.clientDeadline = G.timer && G.timer.on && G.timer.left != null ? Date.now() + G.timer.left : null;
    if (UI.modal === 'lobby' || UI.modal === 'newgame') UI.modal = null;
    UI.preview = false;
  }
  refresh();
}

function netSend(msg) {
  if (NET.conn && NET.conn.open) { NET.conn.send(msg); return true; }
  toast('Not connected to the host');
  return false;
}

// Heartbeat: a closed laptop lid or a lost connection is noticed within about 10 seconds.
setInterval(() => {
  const now = Date.now();
  if (NET.role === 'host') {
    NET.conns.slice().forEach(c => {
      if (now - (c.lastSeen || now) > 10000) { hostOnClose(c); try { c.close(); } catch (e) { /* closed */ } }
      else if (c.open) { try { c.send({ t: 'ping' }); } catch (e) { /* closing */ } }
    });
  } else if (NET.role === 'client' && NET.status === 'joined' && NET.lastHost && now - NET.lastHost > 10000) {
    NET.status = 'lost';
    try { NET.conn.close(); } catch (e) { /* closed */ }
    refresh();
  }
}, 2500);
window.addEventListener('pagehide', () => {
  if (NET.role === 'client' && NET.conn && NET.conn.open) { try { NET.conn.send({ t: 'bye' }); } catch (e) { /* closing */ } }
});
