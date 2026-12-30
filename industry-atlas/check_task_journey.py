#!/usr/bin/env python3
"""Real Chromium, 1440/390: task -> recognition -> candidates -> one-time handoff -> retrieval -> plan.

The E5 network is NOT exercised: semantic-worker.js is replaced by a stub returning fixed vectors,
so this checks consent, wiring and rerank handling, not model quality or the model download."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import unquote
import json
import os
from playwright.sync_api import expect, sync_playwright

# ATLAS_ROOT points the same check at a staged build, e.g. ATLAS_ROOT=_site.
ROOT=Path(os.environ.get("ATLAS_ROOT") or Path(__file__).resolve().parents[1]).resolve()
SHOTS=os.environ.get("ATLAS_SHOTS")
TASK="审核供应商合同，找出与标准条款的差异，并保留人工复核"
NOTE="绝密私人笔记ABC"
STUB="""self.onmessage=({data:m})=>{const n=m.items.length;
const v=i=>Array.from({length:384},(_,k)=>k===0?1:k===1?(i<0?0:n-i):0);
postMessage({type:'done',id:m.id,vectors:[[0,1,...Array(382).fill(0)],...m.items.map((_,i)=>v(n-i))]})}"""
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
server=ThreadingHTTPServer(("127.0.0.1",0),partial(Quiet,directory=str(ROOT)))
Thread(target=server.serve_forever,daemon=True).start()
origin=f"http://127.0.0.1:{server.server_address[1]}"
base=origin+"/industry-atlas/"

def session(browser,width,height):
    context=browser.new_context(viewport={"width":width,"height":height},accept_downloads=True)
    log={"errors":[],"requests":[],"writes":[]}
    context.route("**/*",lambda r:r.continue_() if r.request.url.startswith(origin) else r.abort())
    context.route("**/semantic-worker.js",lambda r:r.fulfill(body=STUB,content_type="text/javascript"))
    context.add_init_script("""const put=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){
      if(this===sessionStorage)console.log('HANDOFF '+v);return put.call(this,k,v)}""")
    page=context.new_page()
    page.on("pageerror",lambda e:log["errors"].append(str(e)))
    page.on("console",lambda m:log["writes"].append(json.loads(m.text[8:])) if m.text.startswith("HANDOFF ") else log["errors"].append(m.text) if m.type=="error" else None)
    context.on("request",lambda r:log["requests"].append((r.url,r.post_data)))
    return context,page,log

def no_overflow(page,where):
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),"overflow "+where

def shot(page,name):
    if SHOTS: page.screenshot(path=f"{SHOTS}/{name}.png",full_page=True)

def fill(page,role,task,sector=""):
    page.locator("#role").fill(role)
    page.locator("#sector").select_option(sector)
    page.locator("#task").fill(task)
    page.locator("#analyze").click()

def handoff_count(page): return page.evaluate("sessionStorage.length")

try:
    with sync_playwright() as p:
        options={"headless":True}
        if Path("/usr/bin/chromium").exists():
            options.update(executable_path="/usr/bin/chromium",args=["--no-sandbox"])
        browser=p.chromium.launch(**options)
        for width,height in ((1440,900),(390,844)):
            context,page,log=session(browser,width,height)
            page.goto(base+"start.html")
            page.evaluate("n=>localStorage.setItem('yifalin-industry-v16',JSON.stringify({version:1,note:n}))",NOTE)
            page.locator("#openJourney").click()
            page.wait_for_selector("#analyze:enabled")
            # Unknown industry gives no recommendation.
            fill(page,"","写点东西")
            assert "无法判断" in page.locator("#basis").inner_text()
            assert page.locator("#choices").is_hidden()
            # Sensitive input blocks until replaced.
            fill(page,"律师","审核合同后发给 zhang@example.com")
            assert page.locator("#sensitive").is_visible() and page.locator("#choices").is_hidden()
            page.locator("#redact").click()
            assert "zhang@example.com" not in page.locator("#task").input_value()
            assert page.locator("#sensitive").is_hidden()
            # Main path.
            fill(page,"律师",TASK)
            assert page.locator("#domain").input_value()=="s21-d01"
            assert page.locator("#tools").is_hidden() and page.locator("#handoff").is_visible()
            page.locator("#customize > summary").click()
            assert page.locator("#tools .card").count()>=3
            assert page.locator("#skills input[value='contract-review-draft']").is_checked()
            assert "114 个行业候选" in page.locator("#choices").inner_text()
            assert TASK in page.locator("#preview").inner_text()
            page.locator("#skills details summary").first.click()
            expect(page.locator('#skills pre').first).to_contain_text('验收指标')
            for _ in range(3): page.locator("#tools input:not(:checked)").first.click()
            assert page.locator("#tools input:checked").count()==5
            sixth=page.locator("#tools input:not(:checked)")
            if sixth.count():
                sixth.first.click(); assert page.locator("#tools input:checked").count()==5
            page.locator("#workflows input[type=radio]").nth(1).check()
            workflow=page.locator("#workflows input:checked").input_value()
            # Editing the task invalidates stale recommendations.
            page.locator("#task").press_sequentially("。")
            assert page.locator("#choices").is_hidden()
            page.locator("#analyze").click()
            page.locator(f"#workflows input[value='{workflow}']").check()
            no_overflow(page,f"journey {width}"); shot(page,f"journey-{width}")
            page.locator("#handoff").click()
            page.wait_for_selector("#results .card")
            # Exactly one whitelisted write, gone after arrival; URL clean; notes untouched.
            assert page.url==base+"task_solution.html"
            assert len(log["writes"])==1 and set(log["writes"][0])=={"version","to","created","role","task","sectorId","domainId","intent","toolIds","skillIds","workflowId"}
            assert handoff_count(page)==0
            assert NOTE in page.evaluate("localStorage.getItem('yifalin-industry-v16')")
            assert TASK in page.locator("#confirmed").inner_text() and TASK in page.locator("#query").input_value()
            assert "133 个研究目录项目" in page.locator("#work").inner_text()
            assert "68 个行业补充项目" in page.locator("#work").inner_text()
            # Rules by default; no worker before consent plus click.
            worker=lambda:[u for u,_ in log["requests"] if u.endswith("semantic-worker.js")]
            assert "规则检索" in page.locator("#method").inner_text() and page.locator("#results .card").count()==12
            page.locator("#modelBox summary").click()
            assert page.locator("#neural").is_disabled()
            page.locator("#consent").check(); assert not worker()
            before=page.locator("#results .card").first.get_attribute("data-repo")
            page.locator("#neural").click()
            expect(page.locator('#method')).to_contain_text('E5')
            assert len(worker())==1
            assert page.locator("#results .card").first.get_attribute("data-repo")!=before
            page.locator("#queryBox > summary").click(); page.locator("#rule").click()
            assert page.locator("#results .card").first.get_attribute("data-repo")==before
            assert page.locator("#results .card:visible").count()==3; page.locator("#more").click()
            assert page.locator("#results .card:visible").count()==12
            for i in range(3): page.locator("#results input").nth(i).check()
            page.locator("#results input").nth(3).click()
            assert page.locator("#results input:checked").count()==3
            # Plan, gates, criteria.
            page.locator("#generate").click()
            page.wait_for_selector("#items li")
            assert page.locator("#items li").count()==11 and page.locator("#items li.gate").count()==4
            assert page.locator("#planTools li").count()==2 and page.locator("#planResearch li").count()==3
            shot(page,f"solution-{width}")
            page.locator("#results input:checked").first.click()
            assert page.locator("#stale").is_visible()
            page.locator("#generate").click()
            expect(page.locator('#planResearch li')).to_have_count(2)
            assert page.locator("#stale").is_hidden()
            page.locator("#items .go").click()
            page.locator("#items li[data-item=data] .alt").click()
            assert "停止" in page.locator("#planState").inner_text() and page.locator("#items .go").count()==0
            page.locator("#items li[data-item=data] .alt").click()
            for _ in range(9): page.locator("#items .go").click()
            assert page.locator("#items li[data-item=release] .go").is_disabled()
            for row in page.locator("#criteria .criterion").all():
                target=row.locator("input.in")
                if target.count():
                    assert row.locator("input[type=checkbox]").is_disabled()
                    target.fill("不低于人工基线")
                row.locator("input[type=checkbox]").check()
            page.locator("#items li[data-item=release] .go").click()
            assert "全部通过" in page.locator("#planState").inner_text()
            with page.expect_download() as d: page.locator("#download").click()
            text=Path(d.value.path()).read_text(encoding="utf-8")
            assert TASK in text and "不低于人工基线" in text and "【人工审核】" in text
            no_overflow(page,f"solution {width}")
            # Return trip restores the task and choices, then reload shows the one-time rule.
            page.locator("#back").click()
            page.wait_for_selector("#tools .card")
            assert page.locator("#task").input_value()==TASK+"。" and page.locator("#role").input_value()=="律师"
            assert page.locator("#workflows input:checked").input_value()==workflow and handoff_count(page)==0
            page.locator("#handoff").click(); page.wait_for_selector("#results .card")
            page.reload(); page.wait_for_selector("#empty:visible")
            assert page.locator("#work").is_hidden()
            # Another tab gets nothing.
            other=context.new_page(); other.goto(base+"task_solution.html"); other.wait_for_selector("#empty:visible"); other.close()
            # The task never reaches a URL or request body; nothing left the origin.
            for url,body in log["requests"]:
                assert url.startswith((origin,"blob:"+origin)),url
                assert not body and "供应商" not in unquote(url) and "?" not in url,url
            assert not log["errors"],log["errors"]
            context.close()
        # A manufacturing task gets supplement projects, labelled apart from the editorial ones.
        for width,height in ((1440,900),(390,844)):
            context,page,log=session(browser,width,height)
            page.goto(base+"task_journey.html"); page.wait_for_selector("#analyze:enabled")
            fill(page,"设备工程师","根据振动数据预测设备故障并安排维修","s09")
            page.locator("#handoff").click(); page.wait_for_selector("#results .card")
            assert page.locator("#area").input_value()=="industry"
            first=page.locator("#results .card").first
            assert first.get_attribute("data-repo")=="nasa/progpy"
            assert "来源：行业补充" in first.inner_text() and "属于你的行业" in first.inner_text()
            assert "金融" not in first.inner_text()
            first.locator("input").check(); page.locator("#generate").click(); page.wait_for_selector("#items li")
            assert "nasa/progpy（行业补充）" in page.locator("#planResearch").inner_text()
            no_overflow(page,f"industry {width}"); shot(page,f"industry-{width}")
            assert not log["errors"],log["errors"]
            context.close()
        # Expired or tampered entries are refused and removed.
        for change in ("p.created-=11*60*1000","p.note='x'","p.toolIds=['t999']"):
            context,page,log=session(browser,1440,900)
            page.goto(base+"start.html")
            payload=dict(version=1,to="solution",created=page.evaluate("Date.now()"),role="",task=TASK,sectorId="s21",domainId="s21-d01",intent="documents",toolIds=[],skillIds=[],workflowId="s21-documents")
            page.evaluate("([p])=>{%s;sessionStorage.setItem('atlas_task_handoff_v1',JSON.stringify(p))}"%change,[payload])
            page.goto(base+"task_solution.html"); page.wait_for_selector("#empty:visible")
            assert handoff_count(page)==0 and page.locator("#work").is_hidden(),change
            context.close()
        browser.close()
finally:
    server.shutdown()
print("PASS task journey 1440/390: recognition, 114/133/68 separation, one-time same-tab handoff, clean URLs, opt-in model (stubbed), gated plan, export, 0 outbound requests")
