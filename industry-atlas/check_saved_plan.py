#!/usr/bin/env python3
"""Keep-on-this-device, 1440/390: off by default, restores progress, clears in one click, never leaves the origin."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import json
import os
from playwright.sync_api import expect, sync_playwright

ROOT=Path(os.environ.get("ATLAS_ROOT") or Path(__file__).resolve().parents[1]).resolve()
SHOTS=os.environ.get("ATLAS_SHOTS")
KEY="atlas_saved_plan_v1"
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
server=ThreadingHTTPServer(("127.0.0.1",0),partial(Quiet,directory=str(ROOT)))
Thread(target=server.serve_forever,daemon=True).start()
origin=f"http://127.0.0.1:{server.server_address[1]}"
base=origin+"/industry-atlas/"
try:
    with sync_playwright() as p:
        options={"headless":True}
        if Path("/usr/bin/chromium").exists():
            options.update(executable_path="/usr/bin/chromium",args=["--no-sandbox"])
        browser=p.chromium.launch(**options)
        for width,height in ((1440,900),(390,844)):
            context=browser.new_context(viewport={"width":width,"height":height},locale="zh-CN",device_scale_factor=2 if SHOTS else 1)
            page=context.new_page(); errors=[]; requests=[]
            page.on("pageerror",lambda e:errors.append(str(e)))
            context.on("request",lambda r:requests.append((r.url,r.post_data)))
            stored=lambda:page.evaluate("k=>localStorage.getItem(k)",KEY)
            def shot(name):
                if SHOTS: page.wait_for_timeout(300); page.screenshot(path=f"{SHOTS}/{name}-{width}.png")
            def make():
                page.goto(base+"task_journey.html"); page.wait_for_selector("#analyze:enabled")
                page.locator("#ex-contract").click(); page.locator("#analyze").click(); page.locator("#handoff").click()
                page.wait_for_selector("#results .card")
            make()
            page.locator("#results input").first.check(); page.locator("#generate").click(); page.wait_for_selector("#items li")
            page.locator("#items .go").click()
            assert stored() is None,"nothing may be kept before the user asks"
            page.locator("#save").click(); expect(page.locator("#saveStatus")).to_contain_text("已保存在本机")
            page.locator("#save").evaluate("()=>document.querySelector('.keep').scrollIntoView({block:'center'})"); shot("saved")
            page.locator("#items .go").click()  # G1 approval is saved automatically
            target=page.locator("#criteria input.in").first
            target.fill("不低于人工水平"); target.blur()
            assert json.loads(stored())["items"][:3]==["done","approved","pending"] and "不低于人工水平" in stored()
            before=stored(); target.fill("发给 zhang@example.com"); target.blur()
            expect(page.locator("#saveStatus")).to_contain_text("没有保存"); assert stored()==before
            target.fill("不低于人工水平"); target.blur()
            repo=page.locator("#planResearch").inner_text()
            # Refresh, and a later visit through the first page, both continue where the user stopped.
            page.reload(); page.wait_for_selector("#items li.now")
            assert page.locator("#items li.now").get_attribute("data-item")=="tools" and page.locator("#planResearch").inner_text()==repo
            assert page.locator("#criteria input.in").first.input_value()=="不低于人工水平"
            page.goto(base+"task_journey.html"); page.wait_for_selector("#savedBox:visible")
            assert "供应商" not in page.locator("#savedBox").inner_text(),"the notice must not show the task itself"
            shot("resume"); page.locator("#resume").click(); page.wait_for_selector("#items li.now")
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
            # Clearing in one tab is final: another open tab does not write it back.
            other=context.new_page(); other.goto(base+"task_solution.html"); other.wait_for_selector("#items li.now")
            page.locator("#unsave").click(); assert stored() is None
            other.locator("#items li.now .go").click(); expect(other.locator("#saveStatus")).to_contain_text("本页不再保存")
            assert stored() is None; other.close()
            page.reload(); page.wait_for_selector("#empty:visible")
            # A new plan is not kept by itself and says it would replace the earlier one; the first page can clear too.
            make(); page.locator("#quickPlan").click(); page.locator("#save").click(); kept=stored()
            make(); page.locator("#quickPlan").click(); page.wait_for_selector("#items li"); page.locator("#items .go").click()
            assert stored()==kept and "替换上次" in page.locator("#save").inner_text()
            page.goto(base+"task_journey.html"); page.locator("#dropSaved").click(); assert stored() is None
            assert page.locator("#savedBox").is_hidden()
            # A damaged entry is explained and can be removed.
            page.evaluate("k=>localStorage.setItem(k,'{')",KEY); page.goto(base+"task_solution.html")
            page.locator("#dropBroken").click(); assert stored() is None
            # A tampered entry cannot restore an approval that skipped its review.
            make(); page.locator("#quickPlan").click(); page.locator("#save").click()
            page.evaluate("k=>{const p=JSON.parse(localStorage.getItem(k));p.items=p.items.map(()=>'approved');localStorage.setItem(k,JSON.stringify(p))}",KEY)
            page.reload(); page.wait_for_selector("#dropBroken:visible"); assert page.locator("#work").is_hidden()
            for url,body in requests: assert url.startswith((origin,"blob:")) and "?" not in url and not body,url
            assert not errors,errors
            context.close()
        browser.close()
finally:
    server.shutdown()
print("PASS keep-on-this-device 1440/390: off by default, resumes after refresh, private data refused, one-click clear is final across tabs, tampered approvals refused, 0 outbound requests")
