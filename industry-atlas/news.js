"use strict";
(()=>{
const $=id=>document.getElementById(id),KEY="atlas_news_sector",PAGE=20;
const COMMON=["s09","s14","s01","s04","s06","s30","s13","s32"];
const TOPIC={policy:"政策变动",ai:"AI 新闻",news:"行业新闻"};
/* Generic readings by signal. They describe the kind of notice, never the content of one item. */
const READING={
 comment:["规则可能还没有定稿，现在是了解方向、提出意见的窗口期。","打开原文看截止日期和反馈方式，列出会影响你的条款。"],
 apply:["可能有申报、试点或资金机会，通常有条件和时间限制。","先核对申报条件和截止日期，再决定要不要准备材料。"],
 enforce:["监管正在关注这类问题，同行可能会被同样要求。","对照原文自查有没有类似情况，拿不准就请合规或法务看。"],
 rule:["要求、流程或标准可能有变化，提前准备比临时整改省事。","在原文里找三样东西：适用谁、什么时候开始、要做什么。"],
 release:["有新的产品、能力或成果出现，效果还需要自己验证。","想想它能不能替代你手上一件重复的事，用不敏感的资料小范围试。"],
 money:["资金和资源正在流向这个方向，但这不代表产品已经成熟。","留意它服务哪类客户，看看和你的业务有没有交集。"],
 data:["数据有变化，可以用来校准对需求、成本或行情的判断。","和你自己最近几个月的数据放在一起比较，再下结论。"]};
let data,names={},sourceNames={},sector="",topic="",shown=PAGE;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
const days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5);
const today=()=>new Date(Date.now()+288e5).toISOString().slice(0,10);
const open=item=>item.deadline&&item.deadline>=today();
const link=(text,url)=>{const a=el("a",text);if(/^https?:\/\//.test(url)){a.href=url;a.target="_blank";a.rel="noopener noreferrer"}return a};
function card(item){
 const li=el("li"),head=el("div");
 head.append(el("span",TOPIC[item.topic],"badge "+item.topic));
 if(!/[\u4e00-\u9fff]/.test(item.title))head.append(el("span","英文","badge"));
 if(item.date===data.as_of)head.append(el("span","当天发布","badge new"));
 if(open(item))head.append(el("span","还有 "+days(today(),item.deadline)+" 天","badge due"));
 const h=el("h3");h.append(link(item.title,item.url));li.append(head,h,el("p",`来源：${sourceNames[item.source]||item.source} · ${item.date}${item.also.length?" · 另有 "+item.also.length+" 个来源同题":""}`,"fact"));
 if(item.excerpt)li.append(el("p","原文摘录："+item.excerpt));
 if(item.deadline)li.append(el("p",`原文提到的期限：${item.deadline}（“${item.deadline_text}”）`));
 if(item.related?.length){const d=el("details"),u=el("ul","","source-list");d.append(el("summary",`相关解读和报道 ${item.related.length} 篇`),u);for(const x of item.related){const l=el("li");l.append(link(x.title,x.url),document.createTextNode(" · "+(sourceNames[x.source]||x.source)));u.append(l)}li.append(d)}
 const r=READING[item.signal];
 if(r){const box=el("div","","reading");box.append(el("small","自动归纳，未经人工核对"),el("p","可能意味着："+r[0]),el("p","可以做："+r[1]));li.append(box)}
 return li;
}
function render(){
 for(const b of $("sectors").children)b.setAttribute("aria-pressed",String(b.dataset.id===sector));
 for(const b of $("topics").children)b.setAttribute("aria-pressed",String(b.dataset.topic===topic));
 const mine=data.items.filter(i=>!sector||i.sectors.includes(sector));
 const fresh=mine.filter(i=>days(i.date,data.as_of)<=7);
 const ranked=[...fresh].sort((a,b)=>(b.score+3*!!open(b)-days(b.date,data.as_of)/2)-(a.score+3*!!open(a)-days(a.date,data.as_of)/2));
 const from=new Set(),best=ranked.filter(i=>sector||!from.has(i.source)&&from.add(i.source)).slice(0,3);
 $("hTop").textContent=sector?names[sector]+"：先看这几条":"先看这几条";
 $("topList").replaceChildren(...best.map(card));$("top").hidden=!best.length;
 const rows=mine.filter(i=>!topic||i.topic===topic);
 $("count").textContent=rows.length?`最近 ${data.keep_days} 天共 ${rows.length} 条，按日期从新到旧。`:`最近 ${data.keep_days} 天没有收集到${sector?"“"+names[sector]+"”的":""}${topic?TOPIC[topic]:"动态"}，可以换个行业或类型看看。`;
 const wide=sector&&rows.length<5&&topic!=="ai"&&topic!=="news"?data.items.filter(i=>i.topic==="policy"&&!i.sectors.length).slice(0,5):[];
 $("list").replaceChildren(...rows.slice(0,shown).map(card));
 $("wide").hidden=!wide.length;$("wideList").replaceChildren(...wide.map(card));$("more").hidden=rows.length<=shown;
}
function pick(id){sector=id;shown=PAGE;try{id?localStorage.setItem(KEY,id):localStorage.removeItem(KEY)}catch{}render()}
fetch("news_data.json").then(r=>{if(!r.ok)throw Error(r.status);return r.json()}).then(d=>{
 data=d;for(const s of d.sectors)names[s.id]=s.name;for(const s of d.sources)sourceNames[s.id]=s.name;
 const button=(id,label,extra)=>{const b=el("button",label,extra?"extra":"");b.type="button";b.dataset.id=id;b.addEventListener("click",()=>pick(id));return b};
 const ordered=[...COMMON,...d.sectors.map(s=>s.id).filter(id=>!COMMON.includes(id))];
 $("sectors").append(button("","全部行业"),...ordered.map((id,i)=>button(id,names[id],i>=COMMON.length)));
 $("moreSectors").addEventListener("click",()=>{const all=$("sectors").classList.toggle("all");$("moreSectors").setAttribute("aria-expanded",String(all));$("moreSectors").textContent=all?"收起":"展开全部 32 个行业"});
 for(const b of $("topics").children)b.addEventListener("click",()=>{topic=b.dataset.topic;shown=PAGE;render()});
 $("more").addEventListener("click",()=>{shown+=PAGE;render()});
 const ok=d.sources.filter(s=>s.ok).length;
 $("updated").textContent=`更新于 ${d.generated_at.slice(0,16).replace("T"," ")}（北京时间），本次成功读取 ${ok}/${d.sources.length} 个来源`;
 const age=days(d.as_of,today());
 if(age>=2){$("stale").hidden=false;$("stale").textContent=`这批内容是 ${age} 天前收集的，可能已经有新变化，请到原网站核对。`}
 $("sources").append(...d.sources.map(s=>{const li=el("li"),a=el("a",s.name);a.href=s.url;a.target="_blank";a.rel="noopener noreferrer";li.append(a,el("span",s.ok?` · 收录 ${s.count} 条`:" · 本次没有读取成功",s.ok?"":"off"));return li}));
 let saved="";try{saved=localStorage.getItem(KEY)||""}catch{}
 sector=names[saved]?saved:"";render();
}).catch(()=>{$("updated").textContent="资讯加载失败，请刷新页面再试。"});
})();
