"""Online play: host + 2 friends + 1 bot, with one friend dropping and rejoining.
Needs the local matchmaking server: npm install && node tests/peersrv.js (in another terminal).
Usage: python3 build.py && python3 tests/net_online.py
"""
import random, time
from playwright.sync_api import sync_playwright
from common import GAME, SHOTS, launch, act_page
URL = GAME + '?peerhost=127.0.0.1&peerport=9000'
F = "agent-proxy accounts.google"
with sync_playwright() as p:
    b = launch(p)
    errs = []
    pages = []
    for i, name in enumerate(['Casey', 'Ana', 'Ben']):
        ctx = b.new_context(viewport={'width': 1440, 'height': 900})
        ctx.set_default_timeout(2500)  # a click on a just-replaced element should fail fast, not stall the loop for 30s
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
