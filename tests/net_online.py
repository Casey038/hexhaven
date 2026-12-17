"""Online play: host + 2 friends + 1 bot, with one friend dropping and rejoining.
Needs the local matchmaking server: npm install && node tests/peersrv.js (in another terminal).
Usage: python3 build.py && python3 tests/net_online.py
"""
import random, time
from playwright.sync_api import sync_playwright
from common import GAME, SHOTS, launch
URL = GAME + '?peerhost=127.0.0.1&peerport=9000'
F = "agent-proxy accounts.google"
def act_page(pg, tag):
    """Do one sensible thing on this page if it is this player's move. Returns True if acted."""
    st = pg.evaluate("G ? ({phase:G.phase, stage:G.stage, my:myTurn(), modal:currentModal(), step:G.setupStep, inc: !!document.querySelector('#tradePanel.show [data-act=respond]:not([disabled])')}) : null")
    if not st or st['phase'] == 'over': return False
    m = st['modal']
    if m == 'discard':
        while pg.evaluate("currentModal()==='discard'"):
            b = pg.query_selector('[data-act=step][data-d="1"]:not([disabled])')
            if b: b.click()
            ok = pg.query_selector('[data-act=discardOk]:not([disabled])')
            if ok: ok.click(); pg.wait_for_timeout(150); break
            if not b: break
        return True
    if m == 'steal': pg.click('[data-act=steal]'); return True
    if pg.query_selector('#tradePanel.show [data-act=offerNo]'):
        y = pg.query_selector('#tradePanel [data-act=offerYes]:not([disabled])')
        (y or pg.query_selector('#tradePanel [data-act=offerNo]')).click(); return True
    if m in ('dev', 'rules'): pg.click('[data-act=closeModal]'); return True
    if st['inc']:
        pg.click('#tradePanel [data-act=respond][data-v="%d"]' % random.choice([0, 1])); return True
    if not st['my']: return False
    if pg.evaluate("G.trade && G.trade.from === NET.seat"):
        tb = pg.query_selector('#tradePanel [data-act=ptrade], .pc-trade [data-act=ptrade]')
        if tb: tb.click(); return True
        if pg.evaluate("Object.values(G.trade.resp).every(v => v !== 'ask')"):
            pg.click('#tradePanel [data-act=cancelOffer]') if pg.query_selector('#tradePanel [data-act=cancelOffer]') else pg.evaluate("act('cancelTrade')")
            return True
        return False
    if st['phase'] == 'setup':
        spots = pg.query_selector_all('#lyHot .spot, #lyHot .hit-e')
        if spots: random.choice(spots).click(force=True); return True
        return False
    s = st['stage']
    if s == 'preroll': pg.keyboard.press('r'); return True
    if s == 'robber':
        sp = pg.query_selector_all('#lyHot .spot-h')
        if sp: random.choice(sp).click(force=True); return True
        return False
    if s == 'roadbuild':
        sp = pg.query_selector_all('#lyHot .hit-e')
        if sp: sp[0].click(force=True); return True
        return False
    if s == 'main':
        for what, sel in (('city', '#lyHot .spot.ring'), ('settlement', '#lyHot .spot'), ('road', '#lyHot .hit-e')):
            b = pg.query_selector(f'[data-act=build][data-m={what}]:not([disabled])')
            if b and (what != 'road' or random.random() < .5):
                b.click(); pg.wait_for_timeout(60)
                sp = pg.query_selector_all(sel)
                if sp: random.choice(sp).click(force=True); return True
        b = pg.query_selector('[data-act=build][data-m=dev]:not([disabled])')
        if b: b.click(); return True
        if random.random() < .35 and pg.evaluate("RES.filter(r=>G.players[G.cur].res[r]>0).length") > 0:
            if not pg.evaluate("UI.tradeOpen"): pg.keyboard.press('t')
            have = pg.evaluate("RES.filter(r=>G.players[G.cur].res[r]>0)")
            want = [r for r in ['wood','brick','sheep','wheat','ore'] if r not in have] or [r for r in ['wood','brick','sheep','wheat','ore'] if r != have[0]]
            pg.click(f'#handArea [data-act=giveAdd][data-r={have[0]}]')
            pg.click(f'[data-act=getAdd][data-r={want[0]}]')
            pg.click('[data-act=offerPlayers]')
            pg.wait_for_timeout(150)
            return True
        pg.keyboard.press('e'); return True
    return False

with sync_playwright() as p:
    b = launch(p)
    errs = []
    pages = []
    for i, name in enumerate(['Casey', 'Ana', 'Ben']):
        ctx = b.new_context(viewport={'width': 1440, 'height': 900})
        pg = ctx.new_page()
        pg.on('pageerror', lambda e, n=name: errs.append(n + ' PAGEERROR ' + str(e)))
        pg.on('console', lambda m, n=name: errs.append(n + ' ' + m.text) if m.type == 'error' else None)
        pg.goto(URL)
        pages.append(pg)
    host, a, bb = pages
    host.click('[data-act=menuTab][data-t=host]')
    host.fill('[data-field=name]', 'Casey')
    host.select_option('[data-field=speed]', 'fast')
    host.click('[data-act=host]')
    host.wait_for_function("NET.status === 'open'", timeout=15000)
    code = host.evaluate("NET.code")
    print('room', code)
    for pg, nm in ((a, 'Ana'), (bb, 'Ben')):
        pg.click('[data-act=menuTab][data-t=join]')
        pg.fill('[data-field=name]', nm)
        pg.fill('[data-field=code]', code.lower())
        pg.click('[data-act=join]')
        pg.wait_for_function("NET.lobby && NET.status === 'joined'", timeout=20000)
    host.wait_for_function("NET.lobby.seats.filter(s => s.kind === 'remote').length === 2", timeout=10000)
    host.wait_for_timeout(400)
    host.screenshot(path=str(SHOTS / 'n1_host_lobby.png'))
    a.screenshot(path=str(SHOTS / 'n2_client_lobby.png'))
    host.click('[data-act=hostStart]')
    host.evaluate("SPEED_MS.fast = 20")
    for pg in (a, bb): pg.wait_for_function("NET.started && G && G.net", timeout=10000)
    print('seats', [pg.evaluate("NET.seat") for pg in pages], host.evaluate("G.players.map(p => p.name + (p.bot ? '(bot)' : ''))"))
    t0 = time.time(); shots = set(); dropped = False; idle = 0
    while time.time() - t0 < 240:
        if host.evaluate("G.phase") == 'over': break
        acted = False
        for i, pg in enumerate(pages):
            try:
                acted = act_page(pg, i) or acted
            except Exception as e:
                errs.append('driver %d %s' % (i, str(e)[:120]))
        turn = host.evaluate("G.turn")
        if turn >= 6 and 'mid' not in shots:
            shots.add('mid'); pg = pages[1]; pg.wait_for_timeout(300); pg.screenshot(path=str(SHOTS / 'n3_client_mid.png')); host.screenshot(path=str(SHOTS / 'n4_host_mid.png'))
        if pages[1].evaluate("!!document.querySelector('#tradePanel.show [data-act=respond]')") and 'inc' not in shots:
            shots.add('inc'); pages[1].screenshot(path=str(SHOTS / 'n5_incoming.png'))
        # drop and rejoin Ben once
        if turn >= 12 and not dropped and host.evaluate("G.stage") in ('main', 'preroll'):
            dropped = True
            ctx = bb.context
            bb.close()
            host.wait_for_function("G.players[2].away === true", timeout=10000)
            print('Ben dropped; host sees away:', host.evaluate("G.players[2].away"))
            host.screenshot(path=str(SHOTS / 'n6_away.png'))
            bb = ctx.new_page(); bb.on('pageerror', lambda e: errs.append('Ben2 PAGEERROR ' + str(e)))
            bb.goto(URL)
            bb.click('[data-act=menuTab][data-t=join]')  # name/code remembered
            bb.click('[data-act=join]')
            bb.wait_for_function("NET.started && G && NET.seat === 2", timeout=20000)
            print('Ben rejoined seat', bb.evaluate("NET.seat"), 'away now', host.evaluate("G.players[2].away"))
            pages[2] = bb
        if not acted:
            idle += 1
            host.wait_for_timeout(40)
            if idle % 150 == 0:
                print('IDLE', host.evaluate("JSON.stringify({ph:G.phase, st:G.stage, cur:G.cur, turn:G.turn, offer:G.offer, trade:G.trade, pend:G.pendingDiscards})"),
                      [pg.evaluate("JSON.stringify([NET.seat, myTurn(), currentModal(), G.stage, G.cur, NET.status, UI.modal])") for pg in pages])
                if idle > 600: break
        else: idle = 0
    res = [pg.evaluate("[G.phase, G.winner, G.turn]") for pg in pages]
    print('final', res)
    # privacy: a client must not see others' cards
    print('client view of host cards:', a.evaluate("JSON.stringify(G.players[0].res)"), 'nCards', a.evaluate("G.players[0].nCards"), 'deck sample', a.evaluate("G.devDeck[0]"))
    pages[1].screenshot(path=str(SHOTS / 'n7_client_over.png'))
    print('\n'.join(e for e in errs if not any(x in e for x in ['ERR_', 'stun', 'turn'])) or 'no errors')
    b.close()
