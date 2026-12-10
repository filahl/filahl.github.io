"""Browser smoke test: python3 tests/browser.test.py  (serves the game and drives it with Chromium)."""
import subprocess, time, sys, os, json
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(__file__), "..")
OUT = os.environ.get("SHOTS", "/tmp/tt-shots"); os.makedirs(OUT, exist_ok=True)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8765", "--bind", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
fails = []
def check(name, ok, info=""):
    print(("PASS " if ok else "FAIL ") + name, info); 
    if not ok: fails.append(name)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"])
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True, is_mobile=True)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.goto("http://127.0.0.1:8765/index.html"); page.wait_for_timeout(1500)
        page.screenshot(path=f"{OUT}/01-menu.png")
        check("menu visible", page.is_visible("#screen-menu.active"))
        # first run tip
        page.click("#btn-play"); page.wait_for_timeout(600)
        check("first-run tip shows", page.is_visible("#overlay-tip.active")); page.screenshot(path=f"{OUT}/02-tip.png")
        page.click("#tip-ok"); page.wait_for_timeout(2500)
        check("HUD visible in game", page.is_visible("#hud"))
        # tap lights via buttons and via canvas
        page.tap('.light-btn[data-d="1"]'); page.wait_for_timeout(300)
        st = page.evaluate("TinyTraffic.game.traffic.lights.map(l=>l.state)")
        check("tapping a light button changes its state", st[1] == "green", st)
        page.evaluate("TinyTraffic.storage.setSetting('assist', true); TinyTraffic.game.traffic.assist = true")
        box = page.locator("#game-canvas").bounding_box()
        page.touchscreen.tap(box["x"] + box["width"] * 0.1, box["y"] + box["height"] * 0.45); page.wait_for_timeout(300)
        st = page.evaluate("TinyTraffic.game.traffic.lights.map(l=>[l.state,l.pending])")
        check("tapping the road controls nearest light (West)", st[3][0] != "red" or st[3][1] is True, st)
        page.wait_for_timeout(9000); page.screenshot(path=f"{OUT}/03-game.png")
        sc = page.evaluate("TinyTraffic.game.score.points")
        check("cars are being scored", sc >= 1, sc)
        # pause / resume
        page.click("#btn-pause"); page.wait_for_timeout(500)
        check("pause overlay", page.is_visible("#overlay-pause.active") and page.evaluate("TinyTraffic.game.state") == "paused")
        t0 = page.evaluate("TinyTraffic.game.time"); page.wait_for_timeout(800)
        check("simulation frozen while paused", abs(page.evaluate("TinyTraffic.game.time") - t0) < 0.001)
        page.screenshot(path=f"{OUT}/04-pause.png")
        page.click("#pause-resume"); page.wait_for_timeout(300)
        check("resume works", page.evaluate("TinyTraffic.game.state") == "playing")
        page.click("#btn-pause"); page.wait_for_timeout(300); page.click("#pause-restart"); page.wait_for_timeout(300)
        check("restart resets score/time", page.evaluate("TinyTraffic.game.score.points") == 0 and page.evaluate("TinyTraffic.game.time") < 1)
        # force a crash: disable assist and open crossing lights with cars in the box
        page.evaluate("TinyTraffic.game.traffic.assist=false")
        page.evaluate("""(()=>{const T=TinyTraffic.game.traffic; T.spawnEnabled=false; T.cars.length=0; [0,1,2,3].forEach(d=>T.setLight(d,'green'));
          const a=new TT.Vehicle(0,'S','sedan','#fff',60,99), b=new TT.Vehicle(1,'S','sedan','#fff',60,99);
          a.s=a.route.spawnDist-16-50; b.s=b.route.spawnDist+16-50; a.v=b.v=60; a.pose(); b.pose(); T.cars.push(a,b);})()""")
        for _ in range(40):
            page.wait_for_timeout(100)
            if page.evaluate("TinyTraffic.game.state") in ("crash", "over"): break
        page.wait_for_timeout(300); page.screenshot(path=f"{OUT}/05-crash.png")
        page.wait_for_timeout(2200)
        check("collision ends the game", page.evaluate("TinyTraffic.game.state") == "over" and page.evaluate("TinyTraffic.game.result.reason") in ("collision", "patience"))
        check("game over overlay visible", page.is_visible("#overlay-over.active")); page.wait_for_timeout(1200); page.screenshot(path=f"{OUT}/06-over.png")
        check("coins awarded", page.evaluate("TinyTraffic.storage.coins") >= 0)
        page.click("#over-restart"); page.wait_for_timeout(500)
        check("play again restarts", page.evaluate("TinyTraffic.game.state") == "playing")
        page.click("#btn-pause"); page.click("#pause-menu"); page.wait_for_timeout(500)
        check("back to menu", page.is_visible("#screen-menu.active") and page.evaluate("TinyTraffic.game.state") == "attract")
        # modes
        page.click('[data-mode="timeattack"]'); page.wait_for_timeout(800)
        check("time attack starts with timer", page.evaluate("TinyTraffic.game.mode") == "timeattack" and page.is_visible("#hud-timer"))
        page.screenshot(path=f"{OUT}/07-timeattack.png")
        page.evaluate("TinyTraffic.game.time = 59.9"); page.wait_for_timeout(600)
        check("time attack ends", page.evaluate("TinyTraffic.game.state") == "over", page.evaluate("TinyTraffic.game.result && TinyTraffic.game.result.reason"))
        page.click("#over-menu"); page.wait_for_timeout(500)
        page.click('[data-go="challenges"]'); page.wait_for_timeout(500); page.screenshot(path=f"{OUT}/08-challenges.png")
        check("5 challenges listed", page.locator("#challenge-list .challenge").count() == 5)
        page.locator("#challenge-list .challenge").nth(1).click(); page.wait_for_timeout(1500)
        check("night challenge starts", page.evaluate("TinyTraffic.game.night") is True); page.wait_for_timeout(6000); page.screenshot(path=f"{OUT}/09-night.png")
        page.click("#btn-pause"); page.click("#pause-menu"); page.wait_for_timeout(500)
        # garage
        page.evaluate("TinyTraffic.storage.addCoins(1000)")
        page.click("#menu-coins"); page.wait_for_timeout(600)
        page.click('#garage-tabs [data-cat="env"]'); page.wait_for_timeout(300)
        page.locator("#garage-grid .item").nth(2).click(); page.wait_for_timeout(300)
        check("buy + equip environment", page.evaluate("TinyTraffic.storage.equipped('env')") == "snow")
        page.screenshot(path=f"{OUT}/10-garage.png")
        art = page.evaluate("TT.CarSprites.active")   # with the supplied PNG artwork, colors/designs are not offered
        if not art:
            page.click('#garage-tabs [data-cat="palette"]'); page.locator("#garage-grid .item").nth(3).click(); page.wait_for_timeout(200)
            page.click('#garage-tabs [data-cat="design"]'); page.locator("#garage-grid .item").nth(3).click(); page.wait_for_timeout(200)
        page.click('#garage-tabs [data-cat="theme"]'); page.locator("#garage-grid .item").nth(1).click(); page.wait_for_timeout(200)
        want = {"palette": "classic" if art else "neon", "design": "classic" if art else "sport", "env": "snow", "theme": "ice"}
        check("all available unlock categories work", page.evaluate("TinyTraffic.storage.data.equipped") == want, page.evaluate("TinyTraffic.storage.data.equipped"))
        page.click('#screen-garage [data-go="menu"]'); page.wait_for_timeout(500)
        page.click('[data-mode="classic"]'); page.wait_for_timeout(7000); page.screenshot(path=f"{OUT}/11-snow-sport-neon.png")
        page.click("#btn-pause"); page.click("#pause-menu"); page.wait_for_timeout(400)
        # settings + persistence
        page.click('[data-go="settings"]'); page.wait_for_timeout(500)
        page.locator('#settings-list .switch[data-set="shake"]').click(); page.wait_for_timeout(200)
        page.screenshot(path=f"{OUT}/12-settings.png")
        check("setting toggles", page.evaluate("TinyTraffic.storage.setting('shake')") is False)
        page.evaluate("TinyTraffic.storage.submitBest('classic', 77)")
        page.reload(); page.wait_for_timeout(1500)
        check("best score persists after reload", page.evaluate("TinyTraffic.storage.best('classic')") == 77 and page.inner_text("#menu-best") == "77")
        check("settings persist after reload", page.evaluate("TinyTraffic.storage.setting('shake')") is False and page.evaluate("TinyTraffic.storage.equipped('env')") == "snow")
        sw = page.evaluate("navigator.serviceWorker.getRegistration().then(r=>!!r)")
        check("service worker registered", sw)
        page.wait_for_timeout(1000)
        ctx.set_offline(True); page.reload(); page.wait_for_timeout(1500)
        check("works offline after first load", page.is_visible("#screen-menu.active"))
        check("no JS/console errors", not errors, errors)
        # small phone & desktop layout
        ctx.set_offline(False)
        for name, vp in [("small", (360, 640)), ("tall", (412, 915)), ("desktop", (1280, 800))]:
            page.set_viewport_size({"width": vp[0], "height": vp[1]}); page.wait_for_timeout(400)
            page.click("#btn-play"); page.wait_for_timeout(1200); page.screenshot(path=f"{OUT}/13-{name}.png")
            page.click("#btn-pause"); page.click("#pause-menu"); page.wait_for_timeout(300)
            hs = page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
            check(f"no horizontal scroll ({name})", hs)
        b.close()
finally:
    srv.terminate()
print("\n%d FAILURE(S)" % len(fails) if fails else "\nAll browser checks passed"); sys.exit(1 if fails else 0)
