"""Shared helpers for the browser tests (Playwright for Python)."""
import os
import pathlib
import random

ROOT = pathlib.Path(__file__).resolve().parent.parent
GAME = (ROOT / 'docs' / 'index.html').as_uri()
SHOTS = ROOT / 'tests' / 'shots'
SHOTS.mkdir(exist_ok=True)
QUIET = ('agent-proxy', 'accounts.google')


def launch(p, extra_args=()):
    """Launch Chromium. Set CHROME_PATH to use an installed Chrome instead of Playwright's."""
    args = ['--no-sandbox', '--disable-features=WebRtcHideLocalIpsWithMdns', *extra_args]
    path = os.environ.get('CHROME_PATH')
    return p.chromium.launch(executable_path=path, args=args) if path else p.chromium.launch(args=args)


def shot(page, name):
    page.screenshot(path=str(SHOTS / f'{name}.png'))


def act_page(pg, tag=None):
    """Online tests: do one sensible thing on this player's page if it is their move. Returns True if it acted."""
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
    if s == 'special':  # build phase between turns (5 and 6 players): maybe build, then Done
        for what, sel in (('city', '#lyHot .spot.ring'), ('settlement', '#lyHot .spot'), ('road', '#lyHot .hit-e')):
            b = pg.query_selector(f'[data-act=build][data-m={what}]:not([disabled])')
            if b and random.random() < .5:
                b.click(); pg.wait_for_timeout(60)
                sp = pg.query_selector_all(sel)
                if sp: random.choice(sp).click(force=True); return True
        pg.keyboard.press('e'); return True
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
