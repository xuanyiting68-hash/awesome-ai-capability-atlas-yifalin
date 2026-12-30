#!/usr/bin/env python3
"""First-time visitor, 1440/390: home page -> plan by using only the control the guide points at.

Also checks every example, the industry question, and that the guide stores a flag and nothing else."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import unquote
import os
from playwright.sync_api import expect, sync_playwright

ROOT=Path(os.environ.get("ATLAS_ROOT") or Path(__file__).resolve().parents[1]).resolve()
SHOTS=os.environ.get("ATLAS_SHOTS")
EXAMPLES={"ex-contract":"s21-d01","ex-maintenance":"s09-d02","ex-research":"s02-d01","ex-lesson":"s06-d01","ex-service":"s14"}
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
            context.route("**/*",lambda r:r.continue_() if r.request.url.startswith(origin) else r.abort())
            page=context.new_page(); errors=[]; urls=[]
            page.on("pageerror",lambda e:errors.append(str(e)))
            context.on("request",lambda r:urls.append(r.url))
            def shot(name,full=False):
                if SHOTS: page.wait_for_timeout(300); page.screenshot(path=f"{SHOTS}/{name}-{width}.png",full_page=full)
            def follow(expected):
                """Press what the guide points at; it must be single, on screen after "带我去", and not covered."""
                target=page.locator(".next"); expect(target).to_have_count(1)
                assert target.get_attribute("id")==expected,(target.get_attribute("id"),expected)
                page.locator("#guideGo").click()
                assert page.evaluate("""()=>{const n=document.querySelector('.next'),r=n.getBoundingClientRect();
                  return document.activeElement===n&&n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}"""),expected
                target.click()
            def fits(): assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),(page.url,width)

            page.goto(origin+"/index.html")
            entry=page.locator("#newcomer a"); assert entry.get_attribute("href")=="./industry-atlas/start.html"
            box=entry.bounding_box(); assert box and box["y"]+box["height"]<=height,"newcomer entry must be on the first screen"
            fits(); shot("home"); entry.click()
            page.wait_for_url(base+"start.html")
            urls.clear()  # the home page may query its own public catalogue source; atlas pages must stay local
            box=page.locator("#openJourney").bounding_box(); assert box["y"]+box["height"]<=height
            assert page.locator(".how li").count()==3; fits(); shot("start")
            page.locator("#openJourney").click(); page.wait_for_selector("#analyze:enabled")
            assert page.locator(".next").get_attribute("id")=="task"; fits(); shot("task")
            page.locator("#ex-contract").click(); follow("analyze")
            assert page.locator("#customize").get_attribute("open") is None
            page.locator("#guide").scroll_into_view_if_needed(); fits(); shot("confirm")
            follow("handoff"); page.wait_for_selector("#results .card")
            assert page.locator("#results .card:visible").count()==3; fits(); shot("solution")
            follow("quickPlan"); page.wait_for_selector("#items li"); fits(); shot("plan")
            # The safeguards survive the short path.
            assert page.locator("#items li.gate").count()==4 and page.locator("#criteria .criterion").count()>=3
            assert page.locator("#consent").is_checked() is False and not any("semantic-worker" in u for u in urls)
            follow("item0-done")
            for i in range(1,10):
                gate="gate" in page.locator("#items li").nth(i).get_attribute("class")
                follow(f"item{i}-"+("approved" if gate else "done"))
            assert page.locator("#item10-approved").is_disabled()
            for _ in range(20):
                target=page.locator(".next").get_attribute("id")
                if target.startswith("target-"): page.locator("#"+target).fill("不低于人工水平"); assert page.locator(".next").get_attribute("id")=="met-"+target[7:]
                elif target.startswith("met-"): page.locator("#"+target).check()
                else: break
            follow("item10-approved")
            assert page.locator(".next").get_attribute("id")=="download"
            with page.expect_download(): follow("download")
            # Going back opens the optional block, since the visitor came back to change something.
            page.locator("#back").click(); page.wait_for_selector("#tools .card")
            page.locator("#customDone").click(); assert page.locator("#customize").get_attribute("open") is None
            # Unknown industry: one question, then the path continues without retyping.
            page.locator("#role").fill(""); page.locator("#sector").select_option(""); page.locator("#task").fill("写点东西")
            assert page.locator("#examples").is_hidden(),"examples must not overwrite the visitor's own words"
            page.locator("#analyze").click()
            assert page.locator("#choices").is_hidden() and page.locator(".next").get_attribute("id")=="askSector"
            page.locator("#askSector").select_option("s29"); page.wait_for_selector("#handoff:visible")
            assert page.locator("#task").input_value()=="写点东西" and page.locator("#domain").input_value().startswith("s29")
            # Suspected private data is still blocked, and the guide points at the fix.
            page.locator("#task").fill("联系 zhang@example.com"); follow("redact")
            assert "zhang@example.com" not in page.locator("#task").input_value()
            # Every example is recognised; links from the landing page fill it and leave a clean address.
            for name,domain in EXAMPLES.items():
                page.goto(base+"start.html"); link=page.locator(f"a.chip[href='task_journey.html#{name}']")
                if link.count(): link.click()
                else: page.goto(base+"task_journey.html"); page.wait_for_selector("#analyze:enabled"); page.locator("#"+name).click()
                expect(page.locator("#task")).not_to_have_value(""); page.wait_for_selector("#analyze:enabled")
                assert page.url==base+"task_journey.html",page.url
                page.locator("#analyze").click(); page.wait_for_selector("#handoff:visible")
                assert page.locator("#domain").input_value().startswith(domain),(name,page.locator("#domain").input_value())
            # Off stays off across pages, on brings it back; only the flag is stored.
            page.locator("#guideOff").click(); page.reload(); page.wait_for_selector("#analyze:enabled")
            assert page.locator("#guide").is_hidden() and page.locator(".next").count()==0
            assert page.evaluate("JSON.stringify(localStorage)")=='{"atlas_guide_off":"1"}'
            page.locator("#guideOn").click(); assert page.locator("#guide").is_visible() and page.evaluate("localStorage.length")==0
            for url in urls: assert url.startswith((origin,"blob:")) and "合同" not in unquote(url) and "写点" not in unquote(url),url
            assert not errors,errors
            context.close()
        browser.close()
finally:
    server.shutdown()
print("PASS newcomer path 1440/390: home entry on first screen, guide alone reaches an approved plan, 5 examples recognised, gates and opt-in model kept, flag-only storage, clean URLs")
