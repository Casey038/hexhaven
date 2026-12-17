"""Trade panel privacy: when players lack the cards you ask for, you only ever see "Declines".
Nothing on screen or in the game data says who is missing what.
Usage: python3 build.py && python3 tests/ui_trade_declines.py
"""
LEAKS = ('Declined: no', 'Nobody has', 'nobody has', 'not enough cards')
def no_leak(pg):
    text = pg.inner_text('body')
    bad = [w for w in LEAKS if w in text]
    assert not bad, 'hand information leaked: ' + ', '.join(bad)
    assert pg.evaluate("!G.trade || !('lack' in G.trade)"), 'reasons stored in the game data'
from playwright.sync_api import sync_playwright
from common import GAME, SHOTS, launch
url = GAME
with sync_playwright() as p:
    b = launch(p)
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    errs = []
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.goto(url); pg.evaluate("localStorage.clear()"); pg.reload()
    pg.click('[data-act=start]'); pg.evaluate("SPEED_MS.normal = 10")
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
    me = pg.evaluate("G.cur")
    # Nobody has ore
    pg.evaluate("G.stage='main'; G.rolled=true; G.players[G.cur].res={wood:3,brick:1,sheep:2,wheat:0,ore:0}; G.players.forEach(o=>{ if(o.id!==G.cur) o.res={wood:1,brick:2,sheep:1,wheat:2,ore:0}; }); render(true)")
    print('state', pg.evaluate("JSON.stringify([G.phase, G.stage, G.cur, myTurn(), currentModal(), UI.tradeOpen, G.offer])"))
    pg.keyboard.press('t'); pg.wait_for_selector('#tradePanel.show [data-act=getAdd]')
    print('open?', pg.evaluate("UI.tradeOpen"), pg.evaluate("document.querySelector('#tradePanel').className"))
    pg.screenshot(path=str(SHOTS / 'u1_empty.png'))
    pg.click('[data-act=getAdd][data-r=ore]')
    pg.click('#handArea [data-act=giveAdd][data-r=wood]'); pg.wait_for_timeout(200)
    pg.screenshot(path=str(SHOTS / 'u2_build.png'))
    pg.click('[data-act=offerPlayers]'); pg.wait_for_timeout(300)
    pg.screenshot(path=str(SHOTS / 'u3_nobody.png'))
    print('nobody:', pg.inner_text('.tp-head b'), '|', pg.inner_text('.tp-head .xs'), '|', [e.inner_text() for e in pg.query_selector_all('.pc-trade .tpill')])
    assert pg.inner_text('.tp-head b') == 'Everyone declined'
    no_leak(pg)
    pg.click('[data-act=editOffer]')
    print('edit restored:', pg.evaluate("JSON.stringify([UI.give, UI.get])"))
    # One player lacks wheat, others have it
    pg.click('[data-act=tradeClear]')
    others = pg.evaluate("G.players.filter(o=>o.id!==G.cur).map(o=>o.id)")
    pg.evaluate(f"G.players[{others[0]}].res.wheat=0; G.players[{others[1]}].res.wheat=3; G.players[{others[2]}].res.wheat=3; render(true)")
    pg.click('[data-act=getAdd][data-r=wheat]')
    for _ in range(2): pg.click('#handArea [data-act=giveAdd][data-r=sheep]')
    pg.click('[data-act=offerPlayers]'); pg.wait_for_timeout(300)
    pg.screenshot(path=str(SHOTS / 'u4_mixed.png'))
    print('mixed:', pg.inner_text('.tp-head b'), pg.evaluate("JSON.stringify(G.trade.resp)"), [e.inner_text() for e in pg.query_selector_all('.tp-rline')])
    assert pg.evaluate(f"G.trade.resp[{others[0]}]") == 'no', 'the player without wheat should simply decline'
    no_leak(pg)
    print('privacy: no reasons shown or stored')
    print('\n'.join(errs) or 'no errors')
    b.close()
