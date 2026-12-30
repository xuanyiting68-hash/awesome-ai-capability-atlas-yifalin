#!/usr/bin/env python3
"""Offline tests for the news collector. With a path argument, validates that data file instead."""
import json, sys, unittest, urllib.error
from datetime import date, timedelta
from pathlib import Path
import news_fetch as n
from news_rules import SECTORS, classify

HERE=Path(__file__).resolve().parent
SOURCES={s["id"]:s for s in json.loads((HERE/"news_sources.json").read_text(encoding="utf-8"))["sources"]}
POLICY={"kind":"policy"}; NEWS={"kind":"news"}; AI={"kind":"ai"}

def validate(path):
    d=json.loads(Path(path).read_text(encoding="utf-8")); newest=d["as_of"]
    oldest=(date.fromisoformat(newest)-timedelta(days=d["keep_days"])).isoformat()
    assert [s["id"] for s in d["sectors"]]==list(SECTORS) and len(d["sectors"])==32
    assert [s["id"] for s in d["sources"]]==list(SOURCES), "source list differs"
    assert len({i["url"] for i in d["items"]})==len(d["items"])>0
    for i in d["items"]:
        assert i["source"] in SOURCES and i["title"] and i["url"].startswith(("http://","https://")),i
        assert oldest<=i["date"]<=newest and i["first_seen"]<=newest,i
        assert len(i["excerpt"])<=n.EXCERPT+1 and set(i["sectors"])<=set(SECTORS),i
        assert not i.get("deadline") or i["deadline"]>=i["date"] and i["deadline_text"],i
        assert all(r["url"].startswith("http") and r["source"] in SOURCES for r in i.get("related",[])),i
    return d

class Rules(unittest.TestCase):
    def signal(self,title,source=POLICY): return (classify(title,"",source) or {}).get("signal")
    def test_signals(self):
        self.assertEqual(self.signal("关于公开征求《中小企业划型标准规定（修订征求意见稿）》意见的通知"),"comment")
        self.assertEqual(self.signal("关于开展项目库申报工作的通知"),"apply")
        self.assertEqual(self.signal("关于创新任务揭榜挂帅项目清单的公示"),None)
        self.assertEqual(self.signal("外卖平台补贴行为规范十条发布"),"rule")
        self.assertIsNone(self.signal("手机平板冰箱电视等 2027 年不再有补贴",NEWS))
        self.assertEqual(self.signal("小米发布通用机器人基座大模型",AI),"release")
    def test_sectors(self):
        self.assertEqual(classify("工业和信息化部公告2026年第41号","",POLICY)["sectors"],[])
        self.assertEqual(classify("云端测试环境被入侵 AI 代码被窃","",NEWS)["sectors"],[])
        self.assertIn("s18",classify("关于印发新型储能发展方案的通知","",POLICY)["sectors"])
    def test_noise(self):
        for title in ("党组召开会议学习贯彻精神","事业单位2026年度统一公开招聘拟聘用人员公示"): self.assertIsNone(classify(title,"",POLICY))
        self.assertIsNone(classify("医院住院部发生一起纠纷","",NEWS))
        self.assertIsNone(classify("Joint employer status","labor rule",{**POLICY,"require_ai":True}))

class Collect(unittest.TestCase):
    SRC={"id":"a","name":"A","kind":"policy","region":"cn","format":"html","url":"https://a.gov.cn/list/"}
    def fetch(self,page=b"",robots=b"",error=None):
        def get(url,timeout=0):
            if url.endswith("robots.txt"): return robots,"utf-8",url
            if error: raise error
            return page,"utf-8",url
        return get
    def test_html_dates_come_from_the_page(self):
        page='<li><a href="t20261229_1.html">关于开展能源工作的若干通知</a></li><li><a href="b.html">国家能源局发布全国电力数据</a><i>2026-12-28</i></li><li><a href="c.html">这一条没有日期所以不收录</a></li>'.encode()
        rows,status=n.collect(self.SRC,"2026-12-30",self.fetch(page))
        self.assertEqual([r["date"] for r in rows],["2026-12-29","2026-12-28"]); self.assertTrue(status["ok"])
    def test_robots_disallow_is_obeyed(self):
        rows,status=n.collect(self.SRC,"2026-12-30",self.fetch(b"x",b"User-agent: *\nDisallow: /"))
        self.assertEqual(rows,[]); self.assertIn("robots",status["note"])
    def test_failure_is_reported(self):
        rows,status=n.collect(self.SRC,"2026-12-30",self.fetch(error=urllib.error.HTTPError("u",403,"no",{},None)))
        self.assertEqual((rows,status["ok"]),([],False)); self.assertIn("403",status["note"])
    def test_rss_atom_time_zone_and_excerpt(self):
        rss='<rss><channel><item><title>A &amp; B</title><link>https://x/1</link><pubDate>Tue, 29 Dec 2026 20:00:00 GMT</pubDate><description>'+"长"*200+'</description></item></channel></rss>'
        row=n.parse_rss(rss,"https://x/")[0]; self.assertEqual((row["date"],row["title"],len(row["excerpt"])),("2026-12-30","A & B",n.EXCERPT+1))
        atom='<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>T</title><link href="/2"/><updated>2026-12-29T01:00:00Z</updated></entry></feed>'
        self.assertEqual(n.parse_rss(atom,"https://x/")[0]["url"],"https://x/2")
    def test_deadline(self):
        self.assertEqual(n.find_deadline("请于2027年1月15日前反馈。","2026-12-28")[0],"2027-01-15")
        self.assertEqual(n.find_deadline("意见反馈截止时间为1月20日。","2026-12-28")[0],"2027-01-20")
        self.assertIsNone(n.find_deadline("应已完成备案，且截至2027年3月5日尚未播出。","2026-12-28"))
        self.assertIsNone(n.find_deadline("2026年1月3日前完成。","2026-12-28"))

class Merge(unittest.TestCase):
    SRC={"a":{"kind":"policy"},"b":{"kind":"news"}}
    def row(self,title,url,day="2026-12-29",source="a"): return {"title":title,"url":url,"date":day,"excerpt":"","source":source}
    def test_old_items_survive_a_failed_source_then_expire(self):
        first=n.merge([],[self.row("关于印发储能方案的通知","https://a/1")],self.SRC,"2026-12-29")
        kept=n.merge(first,[],self.SRC,"2026-12-31"); self.assertEqual(kept[0]["first_seen"],"2026-12-29")
        self.assertEqual(n.merge(kept,[],self.SRC,"2027-01-20"),[])
    def test_same_headline_and_explainers_fold(self):
        rows=[self.row("《电力领域新业态并网技术经济规范》解读","https://a/2"),self.row("关于印发《电力领域新业态并网技术经济规范》的通知","https://a/1"),
              self.row("关于印发《电力领域新业态并网技术经济规范》的通知","https://b/1",source="b")]
        out=n.merge([],rows,self.SRC,"2026-12-30"); self.assertEqual(len(out),1)
        self.assertEqual((out[0]["url"],out[0]["also"],[r["url"] for r in out[0]["related"]]),("https://a/1",["b"],["https://a/2"]))
        again=n.merge(out,[],self.SRC,"2026-12-30"); self.assertEqual((again[0]["url"],len(again[0]["related"])),("https://a/1",1))
    def test_committed_data(self): validate(HERE/"news_data.json")

if __name__=="__main__":
    if len(sys.argv)==2 and sys.argv[1].endswith(".json"):
        d=validate(sys.argv[1]); print(f"PASS {len(d['items'])} items, {sum(s['ok'] for s in d['sources'])}/{len(d['sources'])} sources")
    else: unittest.main()
