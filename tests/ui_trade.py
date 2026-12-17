"""Trade panel: bank trades, player offers, edit, bot offers.
Usage: python3 build.py && python3 tests/ui_trade.py
"""
from playwright.sync_api import sync_playwright
from common import GAME, SHOTS, launch
url = GAME
with sync_playwright() as p:
    b = launch(p)
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    errs = []
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(url); pg.evaluate("localStorage.clear()"); pg.reload()
    pg.click('[data-act=start]')
    pg.evaluate("SPEED_MS.normal = 10")
    import time
    t_end = time.time() + 90
    while time.time() < t_end:
        if pg.evaluate("G.phase==='main' && myTurn() && !currentModal()"): break
        if pg.query_selector('#tradePanel.show [data-act=offerNo]'): pg.click('#tradePanel [data-act=offerNo]')  # a bot asked us to trade
        if pg.evaluate("currentModal() === 'discard'"): pg.evaluate("act('discard', botDiscardChoice(actor(), G.pendingDiscards[actor()]))")
        if pg.evaluate("myTurn()"):
            spots = pg.query_selector_all('#lyHot .spot, #lyHot .hit-e')
            if spots: spots[0].click(force=True)
        pg.wait_for_timeout(20)
    # give the human a known hand and a 2:1 port-less setup, then roll to main
    pg.evaluate("G.stage='main'; G.rolled=true; G.players[G.cur].res={wood:5,brick:1,sheep:2,wheat:0,ore:1}; G.players.forEach(o=>{ if(o.id!==G.cur) o.res={wood:1,brick:2,sheep:1,wheat:2,ore:2}; }); render(true)")
    pg.keyboard.press('t'); pg.wait_for_selector('#tradePanel.show [data-act=getAdd]')
    pg.screenshot(path=str(SHOTS / 't1_open.png'))
    rate = pg.evaluate("tradeRatio(G.cur, 'wood')")  # 4, or 3/2 if our start is on a harbor
    for _ in range(rate): pg.click('#handArea [data-act=giveAdd][data-r=wood]')
    pg.wait_for_timeout(150); pg.screenshot(path=str(SHOTS / 't2_give4.png'))
    print(f'hint after {rate} wood:', pg.inner_text('.tp-hint'))
    pg.click('[data-act=getAdd][data-r=wheat]'); pg.wait_for_timeout(250)
    pg.screenshot(path=str(SHOTS / 't3_bank_ready.png'))
    print('bank enabled:', pg.evaluate("!document.querySelector('[data-act=bankDo]').disabled"), 'offer enabled:', pg.evaluate("!document.querySelector('[data-act=offerPlayers]').disabled"))
    pg.click('[data-act=bankDo]'); pg.wait_for_timeout(200)
    print('after bank:', pg.evaluate("JSON.stringify(G.players[G.cur].res)"), pg.evaluate("G.log[G.log.length-1].t"))
    # player offer: 1 wood for 1 ore
    pg.click('#handArea [data-act=giveAdd][data-r=wood]')
    pg.click('[data-act=getAdd][data-r=ore]')
    pg.click('[data-act=getAdd][data-r=ore]'); pg.click('.tp-row.get [data-act=getRemove][data-r=ore]')
    pg.wait_for_timeout(150); pg.screenshot(path=str(SHOTS / 't4_player_offer.png'))
    pg.click('[data-act=offerPlayers]'); pg.wait_for_timeout(300)
    pg.screenshot(path=str(SHOTS / 't5_sent.png'))
    resp = pg.evaluate("JSON.stringify(G.trade && G.trade.resp)")
    print('responses:', resp)
    btn = pg.query_selector('.pc-trade [data-act=ptrade]') or pg.query_selector('#tradePanel [data-act=ptrade]')
    if btn:
        btn.click(); pg.wait_for_timeout(200)
        print('traded:', pg.evaluate("G.log[G.log.length-1].t"), 'trade now', pg.evaluate("G.trade"))
    else:
        pg.click('[data-act=editOffer]'); print('edit restored give:', pg.evaluate("JSON.stringify(UI.give)"))
    pg.keyboard.press('Escape'); print('panel open after esc:', pg.evaluate("UI.tradeOpen"))
    # bot offer to human shown in panel
    pg.evaluate("G.offer={from:1,to:[0],idx:0,give:{wood:0,brick:1,sheep:0,wheat:0,ore:0},get:{wood:1,brick:0,sheep:0,wheat:0,ore:0}}; UI.revealed=0; render(true)")
    pg.wait_for_timeout(300); pg.screenshot(path=str(SHOTS / 't6_bot_offer.png'))
    print('modal during bot offer:', pg.evaluate("currentModal()"), 'panel shown:', pg.evaluate("document.querySelector('#tradePanel').className"))
    pg.click('#tradePanel [data-act=offerYes]'); pg.wait_for_timeout(200)
    print('after accept:', pg.evaluate("G.offer"), pg.evaluate("G.log[G.log.length-1].t"))
    print('\n'.join(errs) or 'no errors')
    b.close()
