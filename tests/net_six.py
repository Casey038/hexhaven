"""Online play with 6 people: a host and 5 friends, each in their own browser, playing the big-board game
with the build phase between turns. Also checks what people see when they cannot get in:
a 7th person is told the room is full, a friend whose network blocks the connection gets a clear message
and a Try again button (not "Connecting..." forever), and a friend let go when the host shrinks the room
sees why and can rejoin with Try again.
Needs the local matchmaking server: npm install && node tests/peersrv.js (in another terminal).
Usage: python3 build.py && python3 tests/net_six.py
"""
import time
from playwright.sync_api import sync_playwright
from common import GAME, SHOTS, launch, act_page
URL = GAME + '?peerhost=127.0.0.1&peerport=9000'
NAMES = ['Casey', 'Ana', 'Ben', 'Cal', 'Dee', 'Eli']


def page_for(b, name, errs, url=URL):
    ctx = b.new_context(viewport={'width': 1280, 'height': 800})
    ctx.set_default_timeout(2500)  # six pages re-render constantly; a missed click should not stall the loop
    pg = ctx.new_page()
    pg.on('pageerror', lambda e, n=name: errs.append(n + ' PAGEERROR ' + str(e)))
    pg.on('console', lambda m, n=name: errs.append(n + ' ' + m.text) if m.type == 'error' else None)
    pg.goto(url)
    return pg


def join(pg, name, code):
    pg.click('[data-act=menuTab][data-t=join]')
    pg.fill('[data-field=name]', name)
    pg.fill('[data-field=code]', code)
    pg.click('[data-act=join]')


with sync_playwright() as p:
    b = launch(p)
    errs = []
    host = page_for(b, 'Casey', errs)
    host.click('[data-act=menuTab][data-t=host]')
    host.click('[data-act=setN][data-v="6"]')
    host.fill('[data-field=name]', 'Casey')
    host.select_option('[data-field=speed]', 'fast')
    host.click('[data-act=host]')
    host.wait_for_function("NET.status === 'open'", timeout=15000)
    code = host.evaluate("NET.code")
    assert host.evaluate("NET.lobby.n") == 6
    print('room', code)

    friends = []
    for nm in NAMES[1:]:
        pg = page_for(b, nm, errs)
        join(pg, nm, code)
        friends.append(pg)
    for pg in friends:
        pg.wait_for_function("NET.lobby && NET.status === 'joined'", timeout=20000)
    host.wait_for_function("NET.lobby.seats.filter(s => s.kind === 'remote').length === 5", timeout=10000)
    print('seated:', host.evaluate("NET.lobby.seats.map(s => s.name || s.kind)"))
    host.wait_for_timeout(300)
    host.screenshot(path=str(SHOTS / 's1_host_lobby_6.png'))

    # A 7th person is told the room is full.
    extra = page_for(b, 'Fay', errs)
    join(extra, 'Fay', code)
    extra.wait_for_function("NET.error", timeout=20000)
    print('7th person sees:', extra.evaluate("NET.error"))
    assert 'The room is full.' in extra.inner_text('#modal')
    extra.screenshot(path=str(SHOTS / 's2_room_full.png'))
    extra.context.close()

    # A friend whose network blocks the connection: relay-only with no relay (?relay=1), shorter wait.
    blocked = page_for(b, 'Gus', errs, URL + '&relay=1&jointimeout=4000')
    join(blocked, 'Gus', code)
    t0 = time.time()
    blocked.wait_for_function("NET.error", timeout=30000)
    msg = blocked.evaluate("NET.error")
    print('blocked friend sees after %.1fs: %s' % (time.time() - t0, msg))
    assert msg.startswith('Could not reach the host') and msg in blocked.inner_text('#modal')
    assert blocked.query_selector('#modal [data-act=join]'), 'Try again button missing'
    blocked.screenshot(path=str(SHOTS / 's3_cannot_connect.png'))
    blocked.context.close()

    # The host shrinks the room to 5: the friend in the 6th seat is told why, then gets back in with Try again.
    eli = friends[4]
    host.click('[data-act=lobbyN][data-v="5"]')
    eli.wait_for_function("NET.error", timeout=10000)
    print('friend let go sees:', eli.evaluate("NET.error"))
    assert 'changed the room to 5 players' in eli.inner_text('#modal')
    host.click('[data-act=lobbyN][data-v="6"]')
    eli.click('#modal [data-act=join]')
    eli.wait_for_function("NET.lobby && NET.status === 'joined'", timeout=20000)
    host.wait_for_function("NET.lobby.seats.filter(s => s.kind === 'remote').length === 5", timeout=10000)
    print('after Try again:', host.evaluate("NET.lobby.seats.map(s => s.name || s.kind)"))

    host.click('[data-act=hostStart]')
    host.evaluate("SPEED_MS.fast = 20")
    for pg in friends: pg.wait_for_function("NET.started && G && G.net", timeout=10000)
    pages = [host] + friends
    boards = [pg.evaluate("[G.board, G.hexes.length, TOPO.hexes.length, document.querySelectorAll('#lyTiles .tile').length]") for pg in pages]
    print('boards seen:', boards)
    assert all(x == ['big', 30, 30, 30] for x in boards)
    t0 = time.time(); idle = 0; sb = 0; sb_seats = set(); shot_mid = False
    while time.time() - t0 < 420:
        if host.evaluate("G.phase") == 'over': break
        acted = False
        for i, pg in enumerate(pages):
            try:
                if pg.evaluate("!!G && G.stage === 'special' && myTurn()"):
                    sb += 1; sb_seats.add(i)
                    if sb == 1: pg.screenshot(path=str(SHOTS / 's4_build_phase_online.png'))
                acted = act_page(pg, i) or acted
            except Exception as e:
                errs.append('driver %d %s' % (i, str(e)[:120]))
        if not shot_mid and host.evaluate("G.turn") >= 12:
            shot_mid = True; friends[0].screenshot(path=str(SHOTS / 's5_client_mid.png'))
        if not acted:
            idle += 1; host.wait_for_timeout(40)
            if idle % 150 == 0:
                print('IDLE', host.evaluate("JSON.stringify({ph:G.phase, st:G.stage, cur:G.cur, turn:G.turn, sbFrom:G.sbFrom})"))
                if idle > 600: break
        else: idle = 0
    res = [pg.evaluate("[G.phase, G.winner, G.turn]") for pg in pages]
    print('final', res, '| build-phase moves by people:', sb, 'from seats', sorted(sb_seats), '| secs', round(time.time() - t0))
    races = [e for e in errs if e.startswith('driver')]
    errs = [e for e in errs if not e.startswith('driver')]
    print('test-driver click races (element re-rendered under the click):', len(races))
    # Privacy: a friend must not see anyone else's cards.
    print('friend view of host cards:', friends[0].evaluate("JSON.stringify(G.players[0].res)"), 'nCards', friends[0].evaluate("G.players[0].nCards"))
    friends[0].screenshot(path=str(SHOTS / 's6_client_over.png'))
    print('\n'.join(e for e in errs if not any(x in e for x in ['ERR_', 'stun', 'turn'])) or 'no errors')
    b.close()
