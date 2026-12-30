#!/usr/bin/env python3
"""Collect headlines from the public sources in news_sources.json into news_data.json.

Keeps title, link, source, date and at most a short excerpt - never full text. Obeys robots.txt,
makes one request per list page, and never invents a value: an item without a date is dropped, and a
source that fails is reported as failed while its earlier items stay until they expire.
"""
import argparse, html, json, re, sys, time
import urllib.error, urllib.request, urllib.robotparser
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit, urlunsplit
from news_rules import classify

HERE=Path(__file__).resolve().parent
AGENT="AtlasNewsBot/1.0"
CST=timezone(timedelta(hours=8))
KEEP_DAYS,MAX_ITEMS,PER_SOURCE,EXCERPT=14,800,40,80
MAX_BYTES=3_000_000

def get(url,timeout=15):
    request=urllib.request.Request(url,headers={"User-Agent":AGENT,"Accept":"*/*","Accept-Language":"zh-CN,zh;q=0.9,en;q=0.7"})
    with urllib.request.urlopen(request,timeout=timeout) as r:
        return r.read(MAX_BYTES),r.headers.get_content_charset(),r.geturl()

def decode(raw,charset=None):
    declared=re.search(rb'(?:charset|encoding)=["\']?([\w-]+)',raw[:2000],re.I)
    for name in (charset,declared and declared[1].decode(),"utf-8","gb18030"):
        try: return raw.decode(name)
        except (TypeError,LookupError,UnicodeDecodeError): pass
    return raw.decode("utf-8","replace")

def allowed(url,robots_text):
    parser=urllib.robotparser.RobotFileParser(); parser.parse(robots_text.splitlines())
    return parser.can_fetch(AGENT,url)

def robots_for(url,fetch=get):
    """robots.txt text; a missing file (4xx) allows, an unreachable one or a 5xx does not."""
    parts=urlsplit(url)
    try: raw,charset,_=fetch(f"{parts.scheme}://{parts.netloc}/robots.txt",15)
    except urllib.error.HTTPError as e:
        if 400<=e.code<500 and e.code not in (401,403,429): return ""
        raise
    text=decode(raw,charset)
    return "" if "<html" in text[:600].lower() else text

def clean(text): return re.sub(r"\s+"," ",html.unescape(re.sub(r"<[^>]+>"," ",html.unescape(text or "")))).strip()
def excerpt(text):
    text=clean(text); return text if len(text)<=EXCERPT else text[:EXCERPT].rstrip()+"…"

def to_day(value):
    """ISO day in China time, or None. Never guesses."""
    value=(value or "").strip()
    if not value: return None
    try: moment=parsedate_to_datetime(value)
    except (TypeError,ValueError):
        try: moment=datetime.fromisoformat(value.replace("Z","+00:00"))
        except ValueError:
            m=re.search(r"(20\d\d)[-/.年](\d{1,2})[-/.月](\d{1,2})",value)
            try: return date(*map(int,m.groups())).isoformat() if m else None
            except ValueError: return None
    return (moment.astimezone(CST) if moment.tzinfo else moment).date().isoformat()

def url_day(url):
    m=re.search(r"/t(20\d\d)(\d\d)(\d\d)_",url) or re.search(r"/(20\d\d)-?(\d\d)[-/](\d\d)(?:/|\b)",url) or re.search(r"/(20\d\d)/(\d\d)-?(\d\d)/",url)
    try: return date(*map(int,m.groups())).isoformat() if m else None
    except ValueError: return None

class Links(HTMLParser):
    """Links in document order plus the text that follows each, where list pages print the date."""
    def __init__(self): super().__init__(convert_charrefs=True); self.rows=[]; self.open=None; self.skip=0; self.lead=""
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag in ("script","style"): self.skip+=1
        if tag=="li": self.lead=""
        if tag=="a" and a.get("href"): self.open={"href":a["href"].strip(),"title":(a.get("title") or "").strip(),"text":"","lead":self.lead,"after":""}; self.rows.append(self.open); self.lead=""
    def handle_endtag(self,tag):
        if tag in ("script","style"): self.skip=max(0,self.skip-1)
        if tag=="a": self.open=None
    def handle_data(self,data):
        if self.skip: return
        if self.open is not None: self.open["text"]+=data
        else:
            self.lead=(self.lead+data)[-60:]
            if self.rows and len(self.rows[-1]["after"])<60: self.rows[-1]["after"]+=data

def parse_html(text,base):
    page=Links(); page.feed(text); out=[]
    for row in page.rows:
        link=urljoin(base,row["href"]); label=clean(row["text"])
        title=clean(row["title"]) if len(clean(row["title"]))>=len(re.sub(r"20\d\d-\d\d-\d\d","",label).rstrip("….")) else label
        title=re.sub(r"^[·•\s]+|[\s\[(（]*20\d\d[-./年]\d{1,2}[-./月]\d{1,2}日?[\])）\s]*$","",title)
        if not link.startswith("http") or len(title)<10 or not re.search(r"[\u4e00-\u9fff]{4}",title): continue
        day=url_day(link) or to_day(row["after"]) or to_day(label) or to_day(row["lead"])
        if day: out.append({"title":title,"url":link,"date":day,"excerpt":""})
    return out

def parse_rss(text,base):
    text=re.sub(r"^\s*<\?xml[^>]*\?>","",text.lstrip("\ufeff")).strip()
    text=re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]|&(?!#?\w+;)",lambda m:"&amp;" if m[0]=="&" else "",text)
    root=ET.fromstring(text); out=[]
    name=lambda e:e.tag.rsplit("}",1)[-1].lower()
    for node in root.iter():
        if name(node) not in ("item","entry"): continue
        f={}
        for child in node:
            key=name(child)
            if key=="link" and child.get("href"):
                if child.get("rel","alternate")=="alternate": f["link"]=child.get("href")
            else: f.setdefault(key,"".join(child.itertext()))
        day=next((d for d in map(to_day,(f.get("pubdate"),f.get("published"),f.get("date"),f.get("updated"))) if d),None)
        link=urljoin(base,(f.get("link") or "").strip()); title=clean(f.get("title"))
        if day and title and link.startswith("http"):
            out.append({"title":title,"url":link,"date":day,"excerpt":excerpt(f.get("description") or f.get("summary"))})
    return out

def parse_govcn(text,base):
    rows=json.loads(text)
    return [{"title":clean(r["TITLE"]),"url":urljoin(base,r["URL"]),"date":to_day(r["DOCRELPUBTIME"]),"excerpt":""}
            for r in rows if r.get("TITLE") and r.get("URL") and to_day(r.get("DOCRELPUBTIME"))]

def parse_fedreg(text,base):
    return [{"title":clean(r["title"]),"url":r["html_url"],"date":to_day(r["publication_date"]),"excerpt":excerpt(r.get("abstract"))}
            for r in json.loads(text)["results"]]

PARSERS={"html":parse_html,"rss":parse_rss,"govcn":parse_govcn,"fedreg":parse_fedreg}

def collect(source,today,fetch=get):
    status={"id":source["id"],"name":source["name"],"url":source.get("home") or source["url"],"ok":False,"count":0,"note":""}
    oldest=(date.fromisoformat(today)-timedelta(days=KEEP_DAYS)).isoformat()
    try:
        if not allowed(source["url"],robots_for(source["url"],fetch)): status["note"]="robots.txt 不允许抓取，已跳过"; return [],status
        for attempt in (1,2):
            try: raw,charset,final=fetch(source["url"]); break
            except urllib.error.HTTPError: raise
            except OSError:
                if attempt==2: raise
                time.sleep(3)
        rows=PARSERS[source["format"]](decode(raw,charset),final)
    except Exception as e:
        status["note"]=f"{type(e).__name__}: {e}"[:140]; return [],status
    status["parsed"]=len(rows); seen=set(); items=[]
    for row in sorted(rows,key=lambda r:r["date"],reverse=True):
        row["url"]=canonical(row["url"])
        if not oldest<=row["date"]<=today or row["url"] in seen: continue
        seen.add(row["url"]); items.append({**row,"source":source["id"]})
    items=items[:PER_SOURCE]
    status.update(ok=bool(rows),count=len(items),note="" if rows else "页面可访问，但没有识别到带日期的条目")
    return items,status

def canonical(url):
    p=urlsplit(url); return urlunsplit((p.scheme,p.netloc.lower(),p.path,"" if re.search(r"utm_|f=rss|from=",p.query) else p.query,""))

def title_key(title): return re.sub(r"[\W_]+","",title).lower()

def merge(old,new,sources,today):
    """New rows over still-fresh old ones; same headline from several places becomes one item."""
    oldest=(date.fromisoformat(today)-timedelta(days=KEEP_DAYS)).isoformat()
    old=[*old,*({"date":i["date"],"excerpt":"","first_seen":i["first_seen"],**r} for i in old for r in i.get("related",[]))]
    by_url={i["url"]:i for i in old if i["source"] in sources and oldest<=i["date"]<=today}
    for row in new:
        before=by_url.get(row["url"],{})
        by_url[row["url"]]={k:before[k] for k in ("deadline","deadline_text","also") if k in before}|row|{"first_seen":before.get("first_seen",today)}
    groups={}
    for row in by_url.values(): groups.setdefault(title_key(row["title"]),[]).append(row)
    order=list(sources); out=[]
    for rows in groups.values():
        rows.sort(key=lambda r:order.index(r["source"])); row=rows[0]
        meta=sources[row["source"]]
        tags=classify(row["title"],row.get("excerpt",""),meta)
        if tags is None: continue
        also=sorted({r["source"] for r in rows[1:]}-{row["source"]}|set(row.get("also",[]))-{row["source"]})
        out.append({k:row[k] for k in ("title","url","date","excerpt","source","first_seen")}|{"also":also}|tags|{k:row[k] for k in ("deadline","deadline_text") if k in row})
    out=fold(out); out.sort(key=lambda i:(i["date"],i["score"],i["url"]),reverse=True)
    return out[:MAX_ITEMS]

COMMENTARY=re.compile(r"解读|一图读懂|答记者问|问答|解答|负责(?:人|同志)|访谈|专家")
def fold(items):
    """Put explainers and follow-ups about the same 《document》 under the document itself."""
    names=sorted({title_key(m) for i in items for m in re.findall(r"《([^》]{10,})",i["title"])},key=len,reverse=True)
    names=[n.removeprefix("关于") for n in names]
    groups,out={},[]
    for item in items:
        name=next((n for n in names if n in title_key(item["title"])),None)
        groups.setdefault(name,[]).append(item) if name else out.append(item)
    for rows in groups.values():
        rows.sort(key=lambda i:(bool(COMMENTARY.search(i["title"])),i["topic"]!="policy",i["date"],i["url"]))
        main=rows[0]; main["related"]=[{k:i[k] for k in ("title","url","source")} for i in rows[1:6]]
        main["sectors"]=sorted({s for i in rows for s in i["sectors"]}) if main["topic"]=="policy" else main["sectors"]
        out.append(main)
    return out

DAY=r"((?:20\d\d年)?\d{1,2}月\d{1,2}日)"
DEADLINES=(re.compile(r"截止[^。；]{0,18}?"+DAY),re.compile(DAY+r"[^。；，]{0,6}?(?:前|之前|以前|止|截止)(?=[^\d]|$)"))
def find_deadline(text,published):
    """(ISO day, the sentence it stands in) for the first date the notice itself sets as a limit, else None."""
    text=clean(re.sub(r"(?is)<(script|style)\b.*?</\1>"," ",text)); base=date.fromisoformat(published)
    for pattern in DEADLINES:
        for m in pattern.finditer(text):
            y,mo,d=re.fullmatch(r"(?:(\d{4})年)?(\d+)月(\d+)日",m[1]).groups()
            try:
                day=date(int(y or base.year),int(mo),int(d))
                if not y and day<base: day=day.replace(year=base.year+1)
            except ValueError: continue
            if base<=day<=base+timedelta(days=200):
                start=max(text.rfind(c,0,m.start()) for c in "。；!？")+1
                return day.isoformat(),text[max(start,m.start()-40):m.end()+6].strip()[:EXCERPT]
    return None

def add_deadlines(items,sources,fetch=get,limit=30):
    """Read the original page of Chinese notices that ask for comments or applications, one second apart."""
    todo=[i for i in items if sources[i["source"]]["region"]=="cn" and i["topic"]=="policy" and i["signal"] in ("comment","apply") and "deadline" not in i][:limit]
    robots={}
    for item in todo:
        host=urlsplit(item["url"]).netloc
        try:
            if host not in robots: robots[host]=robots_for(item["url"],fetch)
            if not allowed(item["url"],robots[host]): continue
            time.sleep(1); raw,charset,_=fetch(item["url"])
        except Exception as e: print("detail",item["url"],type(e).__name__); continue
        found=find_deadline(decode(raw,charset),item["date"])
        item["deadline"],item["deadline_text"]=found or (None,"")

def main():
    ap=argparse.ArgumentParser(); ap.add_argument("--output",default=str(HERE/"news_data.json")); ap.add_argument("--previous"); ap.add_argument("--as-of"); a=ap.parse_args()
    now=datetime.now(CST); today=a.as_of or now.date().isoformat()
    sources={s["id"]:s for s in json.loads((HERE/"news_sources.json").read_text(encoding="utf-8"))["sources"]}
    previous=Path(a.previous or a.output); old=json.loads(previous.read_text(encoding="utf-8"))["items"] if previous.is_file() else []
    with ThreadPoolExecutor(8) as pool: results=list(pool.map(lambda s:collect(s,today),sources.values()))
    items=merge(old,[i for rows,_ in results for i in rows],sources,today)
    add_deadlines(items,sources)
    statuses=[s for _,s in results]
    for s in statuses: print("OK  " if s["ok"] else "FAIL",s["id"],s.get("parsed","-"),s["count"],s["note"],sep="\t")
    ok=sum(s["ok"] for s in statuses); print(f"sources ok {ok}/{len(statuses)}, items {len(items)}")
    if ok<len(statuses)/2: print("Too many sources failed; keeping the previous file.",file=sys.stderr); return 1
    for s in statuses: s.pop("parsed",None); s.update({k:sources[s["id"]][k] for k in ("kind","region")})
    sectors=[{k:s[k] for k in ("id","name","group","roles")} for s in json.loads((HERE/"data.json").read_text(encoding="utf-8"))["sectors"]]
    data={"schema_version":1,"generated_at":now.isoformat(timespec="seconds"),"as_of":today,"keep_days":KEEP_DAYS,"sectors":sectors,"sources":statuses,"items":items}
    Path(a.output).write_text(json.dumps(data,ensure_ascii=False,indent=0)+"\n",encoding="utf-8"); return 0

if __name__=="__main__": sys.exit(main())
