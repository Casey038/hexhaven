"""Invite links: host from a web address, 3 friends join by opening the link.
Needs: node tests/peersrv.js and a web server: python3 -m http.server 8000 --bind 127.0.0.1 --directory docs
Usage: python3 build.py && python3 tests/net_invite.py
"""
from playwright.sync_api import sync_playwright
from common import GAME, SHOTS, launch
BASE = 'http://127.0.0.1:8000/index.html?peerhost=127.0.0.1&peerport=9000'
with sync_playwright() as p:
    b = launch(p)
    errs = []
    def page():
        ctx = b.new_context(viewport={'width': 1440, 'height': 900}); pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e))); return pg
    host = page(); host.goto(BASE)
    host.click('[data-act=menuTab][data-t=host]'); host.fill('[data-field=name]', 'Casey'); host.click('[data-act=host]')
    host.wait_for_function("NET.status === 'open'", timeout=15000)
    link = host.evaluate("inviteLink(NET.code)")
    print('invite link:', link)
    host.screenshot(path=str(SHOTS / 'v1_lobby.png'))
    friends = []
    for nm in ['Ana', 'Ben', 'Cam']:
        f = page(); f.goto(link); f.wait_for_timeout(300)
        if nm == 'Ana': f.screenshot(path=str(SHOTS / 'v2_invited.png'))
        print(nm, 'join tab:', f.evaluate("UI.menuTab"), 'code:', f.input_value('[data-field=code]'), 'join disabled before name:', f.evaluate("document.querySelector('[data-act=join]').disabled"))
        f.fill('[data-field=name]', nm); f.click('[data-act=join]')
        f.wait_for_function("NET.lobby && NET.status === 'joined'", timeout=20000)
        friends.append(f)
    host.wait_for_function("NET.lobby.seats.filter(s => s.kind === 'remote').length === 3", timeout=10000)
    host.wait_for_timeout(300); host.screenshot(path=str(SHOTS / 'v3_full_lobby.png'))
    host.click('[data-act=hostStart]')
    for f in friends: f.wait_for_function("NET.started && G && G.net", timeout=10000)
    print('players:', host.evaluate("G.players.map(p => p.name + (p.bot ? '(bot)' : ''))"), 'seats:', [f.evaluate('NET.seat') for f in friends])
    print('\n'.join(errs) or 'no errors')
    b.close()
