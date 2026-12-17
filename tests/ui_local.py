"""Plays one full game against bots through the real UI, clicking like a person would.
Usage: python3 build.py && python3 tests/ui_local.py [players]   (3 to 6, default 4)
With 5 or 6 players it also plays the build phase between turns.
"""
import random, sys, time
from playwright.sync_api import sync_playwright
from common import GAME, SHOTS, launch
url = GAME
N = int(sys.argv[1]) if len(sys.argv) > 1 else 4
TAKEN = {}
def snap(pg, name):
    name = f'p{N}_{name}'
    if name not in TAKEN:
        TAKEN[name] = 1
        pg.wait_for_timeout(250)
        pg.screenshot(path=str(SHOTS / f'{name}.png'))

with sync_playwright() as p:
    b = launch(p)
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    errs = []
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.on('console', lambda m: errs.append(m.type + ': ' + m.text) if m.type == 'error' else None)
    pg.goto(url)
    pg.evaluate("localStorage.clear()")
    pg.reload()
    pg.select_option('[data-field=speed]', 'fast')
    pg.click(f'[data-act=setN][data-v="{N}"]')
    snap(pg, '00_menu')
    pg.click('[data-act=start]')
    pg.evaluate("SPEED_MS.fast = 15")
    board = pg.evaluate("({kind: G.board, hexes: G.hexes.length, cards: G.bank.wood, dev: G.devDeck.length, slots: [...document.querySelectorAll('.slot')].filter(s => s.innerHTML).map(s => s.id)})")
    print('board', board)
    t0 = time.time(); acts = 0; humanTurns = 0; buildSteps = 0; buildsBetweenTurns = 0
    while time.time() - t0 < 240:
        st = pg.evaluate("({phase:G.phase, stage:G.stage, my:myTurn(), modal:currentModal(), step:G.setupStep, turn:G.turn})")
        m = st['modal']
        if st['phase'] == 'over':
            snap(pg, '90_over'); break
        if m == 'discard':
            snap(pg, '40_discard')
            while pg.evaluate("currentModal()==='discard'"):
                btns = pg.query_selector_all('[data-act=step][data-d="1"]:not([disabled])')
                if btns: btns[0].click()
                else: break
                if pg.evaluate("!document.querySelector('[data-act=discardOk]').disabled"):
                    pg.click('[data-act=discardOk]'); break
            continue
        if m == 'steal':
            snap(pg, '41_steal'); pg.click('[data-act=steal]'); continue
        if pg.query_selector('#tradePanel.show [data-act=offerNo]'):
            snap(pg, '42_offer')
            y = pg.query_selector('#tradePanel [data-act=offerYes]:not([disabled])')
            (y or pg.query_selector('#tradePanel [data-act=offerNo]')).click()
            continue
        if m in ('dev',):
            pg.click('[data-act=closeModal]'); continue
        if not st['my']:
            pg.wait_for_timeout(20); continue
        acts += 1
        if st['phase'] == 'setup':
            if st['step'] == 'settlement':
                spots = pg.query_selector_all('#lyHot .spot'); random.choice(spots).click(force=True)
            else:
                snap(pg, '05_setup_road')
                spots = pg.query_selector_all('#lyHot .hit-e'); random.choice(spots).click(force=True)
            continue
        stage = st['stage']
        if stage == 'preroll':
            humanTurns += 1
            if humanTurns == 3: snap(pg, '10_preroll')
            pg.keyboard.press('r'); continue
        if stage == 'robber':
            snap(pg, '30_robber')
            spots = pg.query_selector_all('#lyHot .spot-h'); random.choice(spots).click(force=True); continue
        if stage == 'roadbuild':
            snap(pg, '31_roadbuild')
            pg.query_selector_all('#lyHot .hit-e')[0].click(force=True); continue
        if stage == 'special':
            buildSteps += 1
            snap(pg, '25_build_phase')
            assert pg.evaluate("document.querySelector('[data-act=trade]').disabled"), 'trade must be off in the build phase'
            assert 'Done' in pg.inner_text('[data-act=end]'), 'the end button should say Done'
            done = False
            for what, sel in (('city', '#lyHot .spot.ring'), ('settlement', '#lyHot .spot'), ('road', '#lyHot .hit-e'), ('dev', None)):
                btn = pg.query_selector(f'[data-act=build][data-m={what}]:not([disabled])')
                if btn and random.random() < 0.6:
                    btn.click()
                    if sel:
                        spots = pg.query_selector_all(sel)
                        if spots: random.choice(spots).click(force=True)
                    buildsBetweenTurns += 1; done = True; break
            if not done: pg.keyboard.press('e')
            continue
        if stage == 'main':
            if humanTurns == 3: snap(pg, '11_main')
            # play ready dev cards
            rd = pg.query_selector('.dcard.ready')
            if rd and random.random() < 0.7:
                rd.click()
                t = pg.evaluate("UI.devType")
                snap(pg, '50_dev_' + t)
                if t == 'plenty':
                    for _ in range(2): pg.click('[data-act=step][data-g=yop][data-d="1"]:not([disabled])')
                if t == 'monopoly':
                    pg.click('[data-act=mono]')
                if pg.evaluate("!!document.querySelector('[data-act=playDev]:not([disabled])')"):
                    pg.click('[data-act=playDev]')
                else:
                    pg.click('[data-act=closeModal]')
                continue
            done = False
            for what, sel in (('city', '#lyHot .spot.ring'), ('settlement', '#lyHot .spot'), ('road', '#lyHot .hit-e')):
                btn = pg.query_selector(f'[data-act=build][data-m={what}]:not([disabled])')
                if btn and (what != 'road' or random.random() < 0.6):
                    btn.click()
                    snap(pg, '20_mode_' + what)
                    spots = pg.query_selector_all(sel)
                    if spots: random.choice(spots).click(force=True); done = True; break
            if done: continue
            btn = pg.query_selector('[data-act=build][data-m=dev]:not([disabled])')
            if btn: btn.click(); continue
            # trade through the panel sometimes
            if pg.evaluate("G.trade && G.trade.from === G.cur"):
                tb = pg.query_selector('[data-act=ptrade]')
                if tb: tb.click()
                else: pg.click('[data-act=cancelOffer]')
                continue
            if random.random() < 0.5 and pg.evaluate("RES.some(r => G.players[G.cur].res[r] > 0)"):
                pg.keyboard.press('t')
                have = pg.evaluate("RES.filter(r=>G.players[G.cur].res[r]>0)")
                r0 = max(have, key=lambda r: pg.evaluate(f"G.players[G.cur].res['{r}']"))
                k = pg.evaluate(f"Math.min(G.players[G.cur].res['{r0}'], tradeRatio(G.cur,'{r0}'))")
                for _ in range(k): pg.click(f'#handArea [data-act=giveAdd][data-r={r0}]')
                want = [r for r in ['wood','brick','sheep','wheat','ore'] if r != r0][random.randrange(4)]
                pg.click(f'[data-act=getAdd][data-r={want}]')
                if not pg.evaluate("document.querySelector('[data-act=bankDo]').disabled"):
                    snap(pg, '60_bank_trade'); pg.click('[data-act=bankDo]')
                else:
                    snap(pg, '61_player_trade'); pg.click('[data-act=offerPlayers]')
                    tb = pg.query_selector('[data-act=ptrade]')
                    if tb: tb.click()
                    elif pg.query_selector('[data-act=cancelOffer]'): pg.click('[data-act=cancelOffer]')
                if pg.evaluate("UI.tradeOpen"): pg.keyboard.press('Escape')
                continue
            pg.click('[data-act=end]')
            continue
    st = pg.evaluate("({phase:G.phase, turn:G.turn, winner:G.winner, vp:G.players.map(p=>totalVP(p.id)), log:G.log.length})")
    print(st, 'acts', acts, 'humanTurns', humanTurns, 'buildPhaseSteps', buildSteps, 'buildsBetweenTurns', buildsBetweenTurns, 'secs', round(time.time()-t0))
    print('\n'.join(errs[:20]) or 'no errors')
    print(sorted(TAKEN))
    b.close()
