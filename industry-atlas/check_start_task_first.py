#!/usr/bin/env python3
"""Task-first Atlas front door: 1440/390 Chromium, progressive disclosure and no egress."""
import functools
import http.server
import json
import re
import threading
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parent
REPO=ROOT.parent
home=ROOT/"start.html"
advisor=ROOT/"advisor_v181.html"
semantic=REPO/"semantic-studio.html"
assert home.is_file() and advisor.is_file()
assert semantic.is_file() and (REPO/"semantic-worker.js").is_file()
assert 'id="searchForm"' in advisor.read_text(encoding="utf-8")
html=home.read_text(encoding="utf-8")
assert html.count('id="startTask"')==1
assert 'href="advisor_v181.html#searchForm"' in html
assert '<textarea' not in html and '<form' not in html  # no pretend on-landing AI inference
for page in ("intelligence.html","career.html","expert.html","taxonomy.html","index.html","advisor_v173.html","advisor_v17.html"):
    assert (ROOT/page).is_file(),page

# Counts quoted on the landing page must match the integrated data.
RESEARCH_COUNT=len(json.loads((REPO/"data"/"curated.json").read_text(encoding="utf-8")))
ADVISOR_TOOLS=len(json.loads((ROOT/"discover_v14_data.json").read_text(encoding="utf-8"))["tools"])
assert (RESEARCH_COUNT,ADVISOR_TOOLS)==(133,114),(RESEARCH_COUNT,ADVISOR_TOOLS)
assert "curated.length!==133" in semantic.read_text(encoding="utf-8")

# Every same-site link (incl. fragments) on the landing page must resolve to an existing destination.
hrefs=re.findall(r'<a\b[^>]*\bhref="([^"]+)"',html)
assert hrefs
for href in hrefs:
    assert not href.startswith(("http:","https:","//")),f"external link on start page: {href}"
    path,_,frag=href.partition("#")
    target=(ROOT/path).resolve()
    assert target.is_file(),f"missing destination {href}"
    if frag:
        assert f'id="{frag}"' in target.read_text(encoding="utf-8"),f"missing anchor {href}"

def check_disclaimer(text,lang):
    for needle in (str(RESEARCH_COUNT),str(ADVISOR_TOOLS),"100 MB"):
        assert needle in text,(lang,needle,text)
    if lang=="zh":
        for needle in ("独立","另一套数据","主动点击启用","不会自动","执行任何工具"):
            assert needle in text,(lang,needle,text)
    else:
        for needle in ("Separate","different dataset","opt in","No automatic","tool execution"):
            assert needle in text,(lang,needle,text)

static=re.search(r'<p id="semanticDisclaimer"[^>]*>(.*?)</p>',html,re.S)
assert static,"static #semanticDisclaimer missing"
check_disclaimer(static.group(1),"zh")  # initial (pre-JS) markup

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass

server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(QuietHandler,directory=str(REPO)))
server.daemon_threads=True
origin=f"http://127.0.0.1:{server.server_address[1]}"
thread=threading.Thread(target=server.serve_forever,daemon=True)
thread.start()
try:
    with sync_playwright() as p:
        config={"headless":True}
        if Path("/usr/bin/chromium").exists():
            config.update(executable_path="/usr/bin/chromium",args=["--no-sandbox"])
        browser=p.chromium.launch(**config)
        for width,height in ((1440,900),(390,844)):
            context=browser.new_context(viewport={"width":width,"height":height},locale="en-US")
            page=context.new_page()
            errors,external=[],[]
            page.on("pageerror",lambda error:errors.append(str(error)))
            page.on("request",lambda req:external.append(req.url) if req.url.startswith(("http://","https://")) else None)
            page.goto(home.as_uri(),wait_until="load")
            assert page.locator("html").get_attribute("lang")=="en"
            assert "What do you do" in page.locator("h1").inner_text()
            assert "primarily in Chinese" in page.locator(".disclosure").inner_text()
            assert page.locator(".routes > a.route").count()==4
            assert page.evaluate("document.querySelectorAll('.routes > a.route')[3].id")=="openSemantic"
            assert page.locator("#openSemantic").get_attribute("href")=="../semantic-studio.html"
            assert page.locator("#openSemantic").get_attribute("aria-describedby")=="semanticDisclaimer"
            assert "133" in page.locator("#semanticDisclaimer").inner_text()
            assert "100 MB" in page.locator("#semanticDisclaimer").inner_text()
            check_disclaimer(page.locator("#semanticDisclaimer").inner_text(),"en")
            assert not page.locator("#researchMore").get_attribute("open")
            assert not page.locator("#historyMore").get_attribute("open")
            assert page.locator(".links a").count()>=12
            assert page.locator("#startTask").get_attribute("href")=="advisor_v181.html#searchForm"
            page.locator("#zh").click()
            assert page.locator("html").get_attribute("lang")=="zh-CN"
            assert "你现在做什么工作" in page.locator("h1").inner_text()
            assert page.locator("#zh").get_attribute("aria-pressed")=="true"
            check_disclaimer(page.locator("#semanticDisclaimer").inner_text(),"zh")
            assert "133" in page.locator("#openSemantic").inner_text()
            page.locator("#en").click()
            assert page.locator("#zh").get_attribute("aria-pressed")=="false"
            assert page.locator("#en").get_attribute("aria-pressed")=="true"
            check_disclaimer(page.locator("#semanticDisclaimer").inner_text(),"en")
            page.locator("#researchMore summary").click()
            assert page.locator("#researchMore").get_attribute("open") is not None
            page.locator("#historyMore summary").click()
            assert page.locator("#historyMore").get_attribute("open") is not None
            assert page.locator("a[href='advisor_v173.html']").count()==1
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),f"overflow {width}"
            page.locator("#startTask").click()
            page.wait_for_url("**/advisor_v181.html#searchForm")
            assert page.locator("#query").count()==1
            assert page.locator("#searchForm").count()==1
            assert "api_key" not in page.url and "?q=" not in page.url
            assert not errors,errors
            assert not external,external
            context.close()

            # Real loopback HTTP click: start.html -> #openSemantic -> semantic-studio.html rule results.
            context=browser.new_context(viewport={"width":width,"height":height},locale="en-US",service_workers="block")
            blocked,served,workers,errors=[],[],[],[]
            def gate(route,_blocked=blocked,_served=served):
                url=route.request.url
                parts=urlsplit(url)
                if f"{parts.scheme}://{parts.netloc}"==origin and not parts.path.endswith("semantic-worker.js"):
                    _served.append(url)
                    route.continue_()
                else:
                    _blocked.append(url)
                    route.abort()
            context.route("**/*",gate)
            page=context.new_page()
            page.on("pageerror",lambda error,_e=errors:_e.append(str(error)))
            page.on("worker",lambda w,_w=workers:_w.append(w.url))
            page.goto(f"{origin}/industry-atlas/start.html",wait_until="load")
            assert page.evaluate("document.querySelectorAll('.routes > a.route')[3].id")=="openSemantic"
            page.locator("#openSemantic").click()
            page.wait_for_url(f"{origin}/semantic-studio.html")
            page.wait_for_function("document.querySelectorAll('#results .tool').length>0",timeout=15000)
            assert "可解释规则初筛" in page.locator("#result-title").inner_text()
            assert "133" in page.locator("#result-note").inner_text()
            assert "已按规则筛选" in page.locator("#status").inner_text()
            cards=page.locator("#results .tool")
            assert 0<cards.count()<=18,cards.count()
            assert page.locator("#results .tool .tag.warn").count()==cards.count()
            assert "匹配分" in cards.first.locator(".score").inner_text()
            assert "语义余弦" not in page.locator("#results").inner_text()
            assert cards.first.is_visible()
            assert page.locator("#neural").is_enabled() and page.locator("#cancel").is_disabled()
            page.wait_for_timeout(300)
            assert not workers,workers
            assert not blocked,blocked
            assert not any(("huggingface" in u or "cdn" in u or "semantic-worker" in u or u.endswith((".onnx",".wasm"))) for u in served),served
            assert any(u.endswith("/data/curated.json") for u in served),served
            assert not errors,errors
            context.close()
        browser.close()
finally:
    server.shutdown()
    server.server_close()
    thread.join(timeout=5)
assert not thread.is_alive()
print(f"PASS Atlas task-first 1440/390: bilingual launch, no deceptive input, 4 direct routes (#openSemantic 4th, opt-in E5), zh/en disclaimer {RESEARCH_COUNT} research entries vs {ADVISOR_TOOLS} advisor candidates, destinations exist, disclosure, legacy links, same-origin advisor, 0 outbound requests; loopback HTTP click renders semantic-studio rule results with 0 workers/model downloads/external requests")
