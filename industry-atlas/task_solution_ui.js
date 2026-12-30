"use strict";
(async()=>{
const C=window.AtlasTaskJourney,M=window.AtlasMissionEngine,S=window.AtlasSemantic,K=window.AtlasSavedPlan,$=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const link=(url,text)=>{const a=el("a",text);if(/^https:\/\//.test(url)){a.href=url;a.target="_blank";a.rel="noopener noreferrer"}return a};
let handoff,x,curated,meta,briefs,extra,extraMeta,ranked=[],shown=[],method="",picks=new Map(),plan=null,expanded=false,saved=null,savedId=null,worker=null,runId=0;
const say=t=>{$("status").textContent=t};
const TOP=3;
function guide(){
 if(!plan)return AtlasGuide.show(3,picks.size?"已选 "+picks.size+" 个项目。点「生成任务方案」。":"任务已经带过来了。点「直接生成方案」就行，下面的项目可以不选。",$(picks.size?"generate":"quickPlan"));
 if(!$("stale").hidden)return AtlasGuide.show(3,"你改了选择。点「重新生成方案」更新，进度会清空。",$("generate"));
 const i=C.openIndex(plan),it=plan.items[i];
 if(!it)return AtlasGuide.show(3,"全部通过了。导出方案存一份。",$("download"));
 if(it.state==="rejected")return AtlasGuide.show(3,"审核没有通过，先不要继续使用。改好后点「撤回，从这里重做」。",$("item"+i+"-pending"));
 if(it.id==="release"&&!C.criteriaReady(plan)){const c=plan.criteria.find(c=>!c.met);return AtlasGuide.show(3,"最后一关：把验收条件逐条填好并勾选。",$((c.measured&&!c.target.trim()?"target-":"met-")+c.id))}
 AtlasGuide.show(3,i===0?"方案好了，建议先导出或保存一份。然后从第 1 步做起，做完点「标记完成」。":it.kind==="gate"?"这一步要由"+it.owner+"核对，确认后再点批准。":"现在做第 "+it.index+" 步，做完点「标记完成」。",$("item"+i+(it.kind==="gate"?"-approved":"-done")));
}
function fail(reason){$("emptyReason").textContent=reason;$("empty").hidden=false;$("work").hidden=true;$("steps").hidden=true}

try{handoff=C.takeHandoff(sessionStorage,"solution")}catch(e){fail("任务未能带入："+e.message+"。请重新确认一次。");return}
const broken=e=>{fail("这台设备上保存的方案无法恢复："+e.message+"。可以清除后重新填写。");$("dropBroken").hidden=false};
$("dropBroken").addEventListener("click",()=>{try{K.clear(localStorage);$("dropBroken").hidden=true;$("emptyReason").textContent="已从本机清除。"}catch{$("emptyReason").textContent="浏览器不允许清除，请在浏览器设置里清除本站数据。"}});
/* Without a fresh task, continue the plan the user chose to keep on this device, if any. */
if(!handoff){try{saved=K.read(localStorage);handoff=saved?.task}catch(e){if(e.name!=="SecurityError"){broken(e);return}}}
if(!handoff){fail("任务只能带入一次。直接打开或刷新本页时，需要先在上一步确认任务。");return}
try{
 if(!M||!S)throw Error("检索组件缺失");
 const get=async u=>{const r=await fetch(u);if(!r.ok)throw Error("目录读取失败（"+r.status+"）");return r.json()};
 let atlas;[atlas,curated,meta,briefs,extra,extraMeta]=await Promise.all(["advisor_v16_data.json","../data/curated.json","../data/repo_metadata.json","../data/research_briefs.json","../data/industry_supplement.json","../data/industry_supplement_metadata.json"].map(get));
 if(atlas.tools.length!==C.INDUSTRY_CANDIDATES||curated.length!==C.RESEARCH_PROJECTS||extra.length!==C.INDUSTRY_SUPPLEMENT)throw Error("目录数量不符");
 x=C.resolveHandoff(handoff,atlas);
}catch(e){saved?broken(e):fail("无法继续："+e.message+"。");return}

const industryUrls=new Set(),norm=u=>u.replace(/\/+$/,"").toLowerCase();for(const t of x.tools)industryUrls.add(norm(t.url));
for(const [k,v] of [["任务",x.task],["职业",x.role||"未填写"],["行业与专业",x.sector.name+" / "+x.domain.name],["任务类型",x.intent.name],["工作流",x.workflow.title],["工具",x.tools.map(t=>t.name).join("、")||"未选择"],["Skill 模板",x.skills.map(s=>s.name).join("、")||"未选择"]])$("confirmed").append(el("dt",k),el("dd",v));
$("query").value=C.researchQuery(x);
for(const [id,p] of [["auto",{name:"自动识别"}],...Object.entries(M.PROFILES)]){const o=el("option",p.name);o.value=id;$("area").append(o)}
$("area").value=C.researchArea(x.sector.id,x.intent.id,x.task);
$("work").hidden=false;

function markStale(){if(plan)$("stale").hidden=false;guide()}
function readQuery(){
 const q=$("query").value.trim(),check=C.screenSensitive(q);
 if(q.length<3){$("queryBox").open=true;say("请至少输入 3 个字。");return null}
 if(!check.clean){$("queryBox").open=true;say("检索内容含疑似"+check.kinds.join("、")+"，请先删除。");return null}
 return q;
}
function ruleSearch(){
 const q=readQuery();if(q===null)return null;
 ranked=C.matchTask(C.rankResearch(M,q,M.inferScenario(q,$("area").value),{rows:curated,meta,briefs},{rows:extra,meta:extraMeta}),q,x.sector.id,x.sector.name);
 shown=ranked.slice(0,12).map(r=>({repo:r.repo,cosine:null}));method="规则检索";render();say("已从 "+curated.length+" 个研究目录项目和 "+extra.length+" 个行业补充项目中完成规则检索，未下载模型。"+(shown.some(r=>ranked.find(y=>y.repo===r.repo).taskWords.length)?"":"没有项目的简介直接提到你的任务，以下只按业务方向排序，可以都不选。"));return q;
}
const pickOf=(r,how)=>({repo:r.repo,origin:r.origin,url:r.url,license:r.evidence.license,blockers:r.blockers,method:how});
function render(){
 $("method").textContent="当前排序："+(method==="规则检索"?"规则检索（默认）":"本地 E5 语义重排。相似度只表示文字接近程度，不代表质量、安全或许可。");
 const byRepo=new Map(ranked.map(r=>[r.repo,r]));
 const rest=shown.length-TOP;$("more").parentElement.hidden=rest<=0;$("more").textContent=expanded?"收起":"再看 "+rest+" 个项目";$("more").setAttribute("aria-expanded",String(expanded));
 $("results").replaceChildren(...shown.map((s,i)=>{
  const r=byRepo.get(s.repo),card=el("div",undefined,"card"),label=el("label",undefined,"pick"),box=el("input");card.dataset.repo=r.repo;card.hidden=!expanded&&i>=TOP&&!picks.has(r.repo);
  box.type="checkbox";box.checked=picks.has(r.repo);label.append(box,el("span",r.repo));card.classList.toggle("on",box.checked);
  card.append(label,el("p","来源："+r.origin+(r.sectorMatch?"，属于你的行业":"")),el("p",r.description||r.useCase),r.origin==="行业补充"?el("p","用途："+r.useCase):"",el("p",s.cosine===null?(r.taskWords.length?"命中任务词："+r.taskWords.join("、")+"。":"未直接命中任务词。")+"规则匹配分 "+r.fit+"："+r.reasons.join("；"):"语义相似度 "+s.cosine.toFixed(3)),el("p","许可证快照："+r.evidence.license+"。"+r.blockers.join("；")));
  if(industryUrls.has(norm(r.url)))card.append(el("p","你已从行业候选中选过同一项目。"));card.append(link(r.url,"查看仓库"));
  box.addEventListener("change",()=>{
   if(box.checked&&picks.size>=C.LIMITS.research){box.checked=false;say("最多选择 "+C.LIMITS.research+" 个研究项目，请先取消一个。");return}
   box.checked?picks.set(r.repo,pickOf(r,method)):picks.delete(r.repo);
   card.classList.toggle("on",box.checked);say("已选 "+picks.size+" 个研究项目"+(picks.size?"："+[...picks.keys()].join("、"):"")+"。");markStale();
  });
  return card;
 }));
}

/* The model worker is created only here, after the consent box and an explicit click. */
function stopModel(message){runId++;if(worker){worker.terminate();worker=null}$("cancel").hidden=true;$("neural").disabled=!$("consent").checked;if(message)say(message)}
$("consent").addEventListener("change",()=>{if(!$("consent").checked&&worker)stopModel("已停止模型，保留当前结果。");else $("neural").disabled=!$("consent").checked||!!worker});
$("neural").addEventListener("click",()=>{
 if(!$("consent").checked||worker)return;const query=ruleSearch();if(query===null)return;
 const items=S.passagesFromRanked(ranked);
 try{S.validInput(query,items);worker=new Worker("../semantic-worker.js",{type:"module"})}catch(e){stopModel("无法启动本地模型："+e.message+"。已保留规则结果。");return}
 const id=++runId;$("neural").disabled=true;$("cancel").hidden=false;say("正在启动本地模型…");
 worker.onmessage=({data:m})=>{
  if(id!==runId)return;
  if(m.type==="status")say(m.message);
  else if(m.type==="error")stopModel("本地模型未能完成："+m.message+"。已保留规则结果。");
  else if(m.type==="done"){try{shown=S.rerank(items,m.vectors).slice(0,12);method="本地 E5 语义重排";render();stopModel("语义重排完成，已在本机比较 "+items.length+" 个项目。")}catch(e){stopModel("模型结果校验失败："+e.message+"。已保留规则结果。")}}
 };
 worker.onerror=()=>{if(id===runId)stopModel("本地模型加载失败，已保留规则结果。")};
 worker.postMessage({action:"run",id,query,items});
});
$("cancel").addEventListener("click",()=>stopModel("已停止模型，保留规则结果。"));
$("more").addEventListener("click",()=>{expanded=!expanded;render()});
$("quickPlan").addEventListener("click",()=>$("generate").click());
$("rule").addEventListener("click",()=>{if(worker)stopModel();ruleSearch()});
$("area").addEventListener("change",()=>{if(worker)stopModel();ruleSearch()});
$("back").addEventListener("click",()=>{
 stopModel();try{C.writeHandoff(sessionStorage,"journey",handoff);location.assign("task_journey.html")}catch(e){say("无法带回任务："+e.message)}
});
window.addEventListener("pageshow",e=>{if(e.persisted)try{sessionStorage.removeItem(C.HANDOFF_KEY)}catch{}});

const LABEL={pending:"待处理",done:"已完成",approved:"人工批准",rejected:"人工否决"};
function act(fn,focusId,keep=true){try{fn();renderPlan();guide();if(keep)persist();if(focusId)$(focusId)?.focus()}catch(e){$("planState").textContent=e.message}}
function renderPlan(){
 $("plan").hidden=false;$("planState").textContent=C.planState(plan).label;const open=C.openIndex(plan);
 $("items").replaceChildren(...plan.items.map((it,i)=>{
  const gate=it.kind==="gate",finished=it.state==="done"||it.state==="approved",li=el("li",undefined,[gate?"gate":"step",finished?"finished":it.state==="rejected"?"rejected":i>open?"locked":"now"].join(" ").trim()),dl=el("dl",undefined,"meta");
  li.dataset.item=gate?it.id:"step-"+it.index;
  if(i===open&&it.state==="pending")li.append(el("span","现在做这一步","chip"));
  li.append(el("h4",it.index+". "+(gate?"人工审核 · ":"")+it.title));
  for(const [k,v] of gate?[["审核人",it.owner],["核对内容",it.check]]:[["操作",it.action],["负责人",it.owner],["建议候选",it.tool||"人工完成"],["完成证据",it.evidence]])dl.append(el("dt",k),el("dd",v));
  dl.append(el("dt","状态"),el("dd",LABEL[it.state]));
  if(i===open)li.append(dl);else{const d=el("details");d.append(el("summary",LABEL[it.state]+"，查看详情"),dl);li.append(d)}
  const row=el("div",undefined,"row"),button=(text,state,cls)=>{const b=el("button",text,cls);b.type="button";b.id="item"+i+"-"+state;b.addEventListener("click",()=>act(()=>C.setItem(plan,i,state),state==="pending"?"item"+i+"-"+(gate?"approved":"done"):"item"+(i+1)+"-"+(plan.items[i+1]?.kind==="gate"?"approved":"done")));row.append(b);return b};
  if(it.state!=="pending")button("撤回，从这里重做","pending","alt");
  else if(i===open){
   if(gate){const ok=button("我已核对，批准","approved","go");if(it.id==="release"&&!C.criteriaReady(plan)){ok.disabled=true;row.append(el("span","验收条件全部达标后才能批准。","hint"))}button("不通过，停止","rejected","alt")}
   else button("标记完成","done","go");
  }
  if(row.children.length)li.append(row);return li;
 }));
 $("criteria").replaceChildren(...plan.criteria.map(c=>{
  const row=el("div",undefined,"criterion"),name=el("div",c.text),label=el("label",undefined,"pick"),box=el("input");name.append(el("small",c.source));row.append(name);
  if(c.measured){const t=el("input",undefined,"in");t.id="target-"+c.id;t.value=c.target;t.maxLength=80;t.placeholder="例如：不低于人工水平";t.autocomplete="off";t.setAttribute("aria-label","目标值："+c.text);
   t.addEventListener("input",()=>{const before=c.met;C.setCriterion(plan,c.id,{target:t.value});box.disabled=!c.target.trim();box.checked=c.met;if(before!==c.met)act(()=>{},t.id,false);else guide()});t.addEventListener("change",persist);row.append(t)}
  else row.append(el("span","有完整记录即可","hint"));
  box.type="checkbox";box.id="met-"+c.id;box.checked=c.met;box.disabled=c.measured&&!c.target.trim();box.addEventListener("change",()=>act(()=>C.setCriterion(plan,c.id,{met:box.checked}),box.id));
  label.append(box,el("span","已达标"));row.append(label);return row;
 }));
 const list=(id,rows)=>$(id).replaceChildren(...(rows.length?rows.map(r=>{const li=el("li");li.append(link(r.url,r.name||r.repo),r.origin?"（"+r.origin+"）":"");return li}):[el("li","未选择")]));
 list("planTools",plan.industryCandidates);list("planResearch",plan.researchProjects);
}
/* Nothing is stored until the user presses the button; afterwards each finished change updates that entry. */
function showSaving(text){
 let other=false;try{other=!savedId&&localStorage.getItem(K.KEY)!==null}catch{}
 $("save").hidden=!!savedId;$("save").textContent=other?"保存在本机（替换上次的方案）":"保存在本机";$("unsave").hidden=!savedId;$("saveStatus").textContent=text;
}
function persist(){
 if(!savedId||!plan)return;
 try{savedId=K.write(localStorage,{id:savedId,task:handoff,plan});showSaving(savedId?"已保存在本机，之后的进度会自动更新。":"保存的方案已在别的标签页清除或替换，本页不再保存。")}
 catch(e){$("saveStatus").textContent="这次修改没有保存："+e.message+"。"}
}
$("save").addEventListener("click",()=>{
 try{savedId=K.write(localStorage,{task:handoff,plan});showSaving("已保存在本机，之后的进度会自动更新。");$("unsave").focus()}
 catch(e){$("saveStatus").textContent="没有保存："+(e.name==="SecurityError"||e.name==="QuotaExceededError"?"浏览器不允许保存，请改用导出":e.message)+"。"}
});
$("unsave").addEventListener("click",()=>{
 try{K.clear(localStorage,savedId)}catch{$("saveStatus").textContent="浏览器不允许清除，请在浏览器设置里清除本站数据。";return}
 savedId=null;showSaving("已从本机清除，不再保存。当前页面的内容还在，关闭后消失。");$("save").focus();
});
async function generate(progress){
 $("generate").disabled=true;
 try{
  const skillDocs={};for(const s of x.skills){const r=await fetch("skills/"+s.id+"/SKILL.md");if(!r.ok)throw Error("Skill 模板读取失败");skillDocs[s.id]=C.parseSkill(await r.text())}
  plan=C.buildPlan({selection:x,research:[...picks.values()],skillDocs,metadataTime:meta.generated_at_utc});
  if(progress)K.apply(plan,progress);
  $("stale").hidden=true;$("exportStatus").textContent="";$("generate").textContent="重新生成方案";$("generate").className="alt";$("quickPlan").hidden=true;renderPlan();guide();if(savedId)persist();else showSaving("");$("h3p").focus({preventScroll:true});$("h3p").scrollIntoView();
 }catch(e){if(progress)throw e;$("planIntro").textContent="方案生成失败："+e.message+"。请重试。"}
 finally{$("generate").disabled=false}
}
$("generate").addEventListener("click",()=>generate());
$("download").addEventListener("click",()=>{
 const a=el("a"),url=URL.createObjectURL(new Blob([C.toMarkdown(plan)],{type:"text/markdown;charset=utf-8"}));a.href=url;a.download="ai-task-plan.md";a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
 $("exportStatus").textContent="已导出。文件包含你的任务内容，分享前请检查。";
});
$("copy").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(C.toMarkdown(plan));$("exportStatus").textContent="已复制。内容包含你的任务，粘贴前请检查。"}catch{$("exportStatus").textContent="浏览器不允许复制，请改用导出。"}});
ruleSearch();
if(saved)try{
 for(const {repo,method:m} of saved.research){const r=ranked.find(y=>y.repo===repo);if(!r)throw Error("目录已更新，和保存时不一致");picks.set(repo,pickOf(r,m))}
 render();savedId=saved.id;await generate(saved);
 if(savedId)$("saveStatus").textContent="已接着上次的进度，之后的修改会自动保存在本机。";
}catch(e){plan=null;savedId=null;broken(e);return}
guide();
})();
