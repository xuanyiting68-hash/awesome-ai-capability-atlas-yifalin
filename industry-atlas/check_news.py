#!/usr/bin/env python3
"""News page, 1440/390: pick a sector, filter, open sources, survive bad data; no outside requests."""
from datetime import date, timedelta
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import json, os
from playwright.sync_api import expect, sync_playwright

ROOT=Path(os.environ.get("ATLAS_ROOT") or Path(__file__).resolve().parents[1]).resolve()
SHOTS=os.environ.get("ATLAS_SHOTS")
DATA=json.loads((ROOT/"industry-atlas/news_data.json").read_text(encoding="utf-8"))
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
server=ThreadingHTTPServer(("127.0.0.1",0),partial(Quiet,directory=str(ROOT)))
Thread(target=server.serve_forever,daemon=True).start()
origin=f"http://127.0.0.1:{server.server_address[1]}"; url=origin+"/industry-atlas/news.html"
def count(sector="",topic=""): return sum((not sector or sector in i["sectors"]) and (not topic or i["topic"]==topic) for i in DATA["items"])
busy=max(DATA["sectors"][:9],key=lambda s:count(s["id"]))["id"]

try:
    with sync_playwright() as p:
        options={"headless":True}
        if Path("/usr/bin/chromium").exists(): options.update(executable_path="/usr/bin/chromium",args=["--no-sandbox"])
        browser=p.chromium.launch(**options)
        for width,height in ((1440,900),(390,844)):
            context=browser.new_context(viewport={"width":width,"height":height},locale="zh-CN",device_scale_factor=2 if SHOTS else 1)
            outside=[]; errors=[]
            def gate(route): route.continue_() if route.request.url.startswith(origin) else (outside.append(route.request.url),route.abort())
            context.route("**/*",gate); page=context.new_page(); page.on("pageerror",lambda e:errors.append(str(e)))
            page.goto(origin+"/industry-atlas/start.html"); page.locator("#openNews").click(); expect(page).to_have_url(url)
            expect(page.locator("#updated")).to_contain_text("更新于")
            expect(page.locator("#count")).to_contain_text(f"共 {count()} 条")
            assert page.locator("#topList > li").count()==3
            assert page.locator("#list > li").count()==min(20,count())
            if SHOTS: page.screenshot(path=f"{SHOTS}/news-all-{width}.png")
            # Every one of the 32 sectors can be picked and its count matches the data.
            page.locator("#moreSectors").click(); assert page.locator("#sectors button:visible").count()==33
            for s in DATA["sectors"]:
                page.locator(f'#sectors [data-id="{s["id"]}"]').click(); n=count(s["id"])
                expect(page.locator("#count")).to_contain_text(f"共 {n} 条" if n else "没有收集到")
                assert page.locator("#wide").is_visible()==(n<5)
            page.locator("#moreSectors").click()
            page.locator(f'#sectors [data-id="{busy}"]').click()
            for topic in ("policy","ai","news",""):
                page.locator(f'#topics [data-topic="{topic}"]').click(); n=count(busy,topic)
                expect(page.locator("#count")).to_contain_text(f"共 {n} 条" if n else "没有收集到")
            for a in page.locator(".news h3 a").all():
                assert a.get_attribute("href").startswith("http") and a.get_attribute("rel")=="noopener noreferrer"
            assert page.locator(".reading").count()==page.get_by_text("自动归纳，未经人工核对").count()>0
            page.reload(); expect(page.locator(f'#sectors [data-id="{busy}"]')).to_have_attribute("aria-pressed","true")
            assert page.url==url and page.evaluate("Object.keys(localStorage)")==["atlas_news_sector"]
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
            if SHOTS: page.screenshot(path=f"{SHOTS}/news-sector-{width}.png",full_page=False)
            # Hostile or old data: text stays text, script links are dead, age is shown.
            bad=json.loads(json.dumps(DATA)); bad["as_of"]=(date.fromisoformat(DATA["as_of"])-timedelta(days=9)).isoformat()
            bad["items"]=[{**DATA["items"][0],"title":"<img src=x onerror=alert(1)>坏数据","url":"javascript:alert(1)","sectors":[busy]}]
            page.route("**/news_data.json",lambda r:r.fulfill(json=bad)); page.reload()
            expect(page.locator("#stale")).to_be_visible(); assert page.locator("#list img, #list h3 a[href]").count()==0
            page.unroute("**/news_data.json"); page.route("**/news_data.json",lambda r:r.abort()); page.reload()
            expect(page.locator("#updated")).to_contain_text("加载失败")
            assert not outside and not errors,(outside,errors); context.close()
        browser.close()
finally: server.shutdown()
print(f"PASS news 1440/390: 32 sectors, topic filters, source links, labelled readings, stale/failed/hostile data, {len(DATA['items'])} items, 0 outside requests")
