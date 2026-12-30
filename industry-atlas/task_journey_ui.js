"use strict";
(async()=>{
const C=window.AtlasTaskJourney,$=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const link=(url,text)=>{const a=el("a",text);if(/^https:\/\//.test(url)){a.href=url;a.target="_blank";a.rel="noopener noreferrer"}return a};
const option=(value,text)=>{const o=el("option",text);o.value=value;return o};
let data,confirmed=null,sel=null,picked={tools:new Set(),skills:new Set(),workflow:null};

const say=t=>{$("status").textContent=t};
const EXAMPLES=[...document.querySelectorAll("#examples button")];
/* The guide always names the single next action for what is on screen. */
function guide(){
 const typed=$("task").value.trim();$("examples").hidden=!!typed&&!EXAMPLES.some(b=>b.dataset.task===typed);
 if(!$("sensitive").hidden)AtlasGuide.show(1,"内容里有不该填写的信息。点「替换为占位符」，再继续。",$("redact"));
 else if(!confirmed)typed.length<3?AtlasGuide.show(1,"用一句话写下你想让 AI 帮忙的工作，或者点一个例子。",$("task")):AtlasGuide.show(1,"写好了就点「下一步」。职业和行业可以不填。",$("analyze"));
 else if(!sel)AtlasGuide.show(2,"还差一个信息：选一下你的行业。",$("askSector"));
 else AtlasGuide.show(2,"看一眼专业方向对不对，不对就改。没问题就点「没问题，检索并生成方案」。",$("handoff"));
}
function screen(){
 const found=[C.screenSensitive($("role").value),C.screenSensitive($("task").value)],kinds=[...new Set(found.flatMap(x=>x.kinds))];
 $("sensitive").hidden=!kinds.length;
 if(kinds.length)$("sensitiveText").textContent="检测到疑似"+kinds.join("、")+"。请先删除或替换，再继续。";
 return !kinds.length;
}
function hideResults(){confirmed=null;sel=null;$("understanding").hidden=true;$("choices").hidden=true}

function choiceCard(kind,item,lines,extra){
 const set=picked[kind],card=el("div",undefined,"card"),label=el("label",undefined,"pick"),box=el("input");
 box.type="checkbox";box.checked=set.has(item.id);box.value=item.id;label.append(box,el("span",item.name));card.append(label);
 for(const t of lines)card.append(el("p",t));if(extra)card.append(extra);card.classList.toggle("on",box.checked);
 box.addEventListener("change",()=>{
  const max=C.LIMITS[kind];
  if(box.checked&&set.size>=max){box.checked=false;$("pickStatus").textContent="最多选择 "+max+" 项，请先取消一项。";say("最多选择 "+max+" 项，请先取消一项。");return}
  $("pickStatus").textContent="";box.checked?set.add(item.id):set.delete(item.id);card.classList.toggle("on",box.checked);preview();
 });
 return card;
}
function skillSteps(id){
 const d=el("details"),pre=el("pre","");d.append(el("summary","查看模板内容"),pre);
 d.addEventListener("toggle",async()=>{
  if(!d.open||pre.textContent)return;pre.textContent="正在读取…";
  try{const r=await fetch("skills/"+id+"/SKILL.md");if(!r.ok)throw Error();pre.textContent=(await r.text()).replace(/^---[\s\S]*?---\s*/,"")}
  catch{pre.textContent="";d.open=false;say("模板读取失败，请重试。")}
 });
 return d;
}
function recommend(defaults){
 const tools=C.recommendTools(data,sel),skills=C.recommendSkills(data,sel,confirmed.task),flows=C.recommendWorkflows(data,sel),external=C.recommendThirdPartySkills(data,sel);
 const keep=(ids,list,n)=>new Set(defaults?ids.filter(id=>list.some(x=>x.id===id)):list.slice(0,n).map(x=>x.id));
 picked={tools:keep(defaults?.toolIds,tools,2),skills:keep(defaults?.skillIds,skills,1),workflow:flows.some(w=>w.id===defaults?.workflowId)?defaults.workflowId:flows[0].id};
 $("tools").replaceChildren(...(tools.length?tools.map(t=>choiceCard("tools",t,[t.desc,"推荐依据："+t.why.join("；"),t.type+" · 未实测，费用与许可证待核验"],link(t.url,"查看来源"))):[el("p","没有足够匹配的工具，未用无关项目补数。可以不选工具，直接按人工流程继续。")]));
 $("skills").replaceChildren(...skills.map(s=>choiceCard("skills",s,["推荐依据："+s.why.join("；")],skillSteps(s.id))));
 $("externalBlock").hidden=!external.length;
 $("externalSkills").replaceChildren(...external.map(t=>{const li=el("li");li.append(link(t.url,t.name),document.createTextNode("："+t.desc));return li}));
 $("workflows").replaceChildren(...flows.map(w=>{
  const card=el("div",undefined,"card"),label=el("label",undefined,"pick"),radio=el("input"),ol=el("ol");
  radio.type="radio";radio.name="workflow";radio.value=w.id;radio.checked=w.id===picked.workflow;label.append(radio,el("span",w.title));
  ol.append(...w.steps.map(s=>el("li",s)));card.append(label,el("p",w.why),ol,el("p","衡量指标："+w.kpi),el("p","风险级别："+w.risk_tier));card.classList.toggle("on",radio.checked);
  radio.addEventListener("change",()=>{picked.workflow=w.id;for(const c of $("workflows").children)c.classList.toggle("on",c===card);preview()});
  return card;
 }));
 $("choices").hidden=false;$("handoffStatus").textContent="";$("pickStatus").textContent="";preview();
}
const names=(ids,list)=>[...ids].map(id=>list.find(x=>x.id===id).name).join("、")||"未选择";
function preview(){
 const d=data.subdomains.find(x=>x.id===sel.domainId),s=data.sectors.find(x=>x.id===d.sector_id);
 $("preview").textContent=["任务："+confirmed.task,"职业："+(confirmed.role||"未填写"),"行业与专业："+s.name+" / "+d.name,"任务类型："+data.scenarios.find(x=>x.id===sel.intent).name,
  "工具："+names(picked.tools,data.tools),"Skill 模板："+names(picked.skills,C.SKILL_TEMPLATES),"工作流："+data.workflows.find(x=>x.id===picked.workflow).title].join("\n");
}
function fillDomains(sectorId){$("domain").replaceChildren(...data.subdomains.filter(d=>d.sector_id===sectorId).map(d=>option(d.id,d.name)));$("domain").value=sel.domainId}
function showRecognition(r){
 $("understanding").hidden=false;$("why").replaceChildren(...r.why.map(x=>el("span",x,"chip")));
 const unknown=r.status==="unknown";
 $("basis").textContent=unknown?"还无法判断你的行业。选一个就能继续，也可以在上面补充工作内容；在确认之前不会给出推荐。":
  (r.status==="confirm"?"把握不足，请核对专业方向。":"请核对专业方向和任务类型，有误可直接修改。")+(r.intentMatched?"":" 没有识别出明确的任务类型，暂按「"+data.scenarios.find(s=>s.id===r.intent).name+"」处理。");
 $("domain").closest(".fields").hidden=unknown;$("askBox").hidden=!unknown;$("askSector").value="";$("alternatives").replaceChildren();
 if(unknown){sel=null;$("choices").hidden=true;return}
 sel={domainId:r.domainId,intent:r.intent};fillDomains(r.sectorId);$("intent").value=r.intent;
 $("alternatives").replaceChildren(...r.alternatives.map(a=>{
  const d=data.subdomains.find(x=>x.id===a.domainId),b=el("button","改为："+d.name,"alt");b.type="button";
  b.addEventListener("click",()=>{sel.domainId=d.id;fillDomains(d.sector_id);recommend()});return b;
 }));
}
function analyze(){
 hideResults();if(!screen()){say("请先处理疑似敏感信息。");return false}
 const task=$("task").value.trim(),role=$("role").value.trim();
 if(task.length<3){say("请至少用 3 个字描述任务。");return false}
 confirmed={task,role};const r=C.recognize({task,role,sectorId:$("sector").value},data);showRecognition(r);
 if(r.status==="unknown"){say("需要补充行业信息。");return false}
 say("已识别，请往下核对。");return true;
}
$("taskForm").addEventListener("submit",e=>{e.preventDefault();if(!data)return;if(analyze())recommend();guide();if(confirmed)$("h2un").focus()});
$("askSector").addEventListener("change",()=>{if(!$("askSector").value)return;$("sector").value=$("askSector").value;$("taskForm").requestSubmit()});
for(const b of EXAMPLES)b.addEventListener("click",()=>{$("role").value=b.dataset.role;$("sector").value="";$("task").value=b.dataset.task;hideResults();screen();say("已填入例子，可以直接修改。");guide();if(!$("analyze").disabled)$("analyze").focus()});
$("customDone").addEventListener("click",()=>{$("customize").open=false;$("h5g").scrollIntoView({block:"center"});$("handoff").focus({preventScroll:true})});
/* Recommendations always describe the text on screen: any edit asks for a fresh recognition. */
for(const id of ["role","sector","task"])$(id).addEventListener("input",()=>{screen();if(confirmed){hideResults();say("内容已修改，请重新识别。")}guide()});
$("redact").addEventListener("click",()=>{for(const id of ["role","task"])$(id).value=C.screenSensitive($(id).value).redacted.slice(0,C.LIMITS[id]);hideResults();screen();say("已替换，请检查内容后重新识别。");guide()});
$("domain").addEventListener("change",()=>{sel.domainId=$("domain").value;recommend()});
$("intent").addEventListener("change",()=>{sel.intent=$("intent").value;recommend()});
$("handoff").addEventListener("click",()=>{
 try{
  C.writeHandoff(sessionStorage,"solution",{...confirmed,sectorId:sel.domainId.split("-")[0],...sel,toolIds:[...picked.tools],skillIds:[...picked.skills],workflowId:picked.workflow});
  location.assign("task_solution.html");
 }catch(e){$("handoffStatus").textContent="无法带入任务："+e.message}
});
/* Returning by the browser's Back button must not leave an unread task behind. */
window.addEventListener("pageshow",e=>{if(e.persisted)try{sessionStorage.removeItem(C.HANDOFF_KEY)}catch{}});

let returned=null,returnError="";
try{returned=C.takeHandoff(sessionStorage,"journey")}catch(e){returnError=e.message}
try{
 const r=await fetch("advisor_v16_data.json");if(!r.ok)throw Error("HTTP "+r.status);const json=await r.json();
 if(json.tools.length!==C.INDUSTRY_CANDIDATES||json.sectors.length!==32)throw Error("行业目录数量不符");
 $("sector").append(...json.sectors.map(s=>option(s.id,s.name)));$("intent").append(...json.scenarios.map(s=>option(s.id,s.name)));
 $("roleList").append(...[...new Set([...json.roles,...json.new_roles].map(x=>x.name))].map(n=>option(n,n)));
 $("askSector").append(...json.sectors.map(s=>option(s.id,s.name)));
 data=json;$("analyze").disabled=false;say("");
}catch(e){say(location.protocol==="file:"?"此页面需要通过网站或本地服务器打开，直接打开文件无法读取目录。":"行业目录加载失败："+e.message+"。请刷新重试。");return}
if(returned){
 try{C.resolveHandoff(returned,data);$("role").value=returned.role;$("sector").value=returned.sectorId;$("task").value=returned.task;
  if(analyze()){sel={domainId:returned.domainId,intent:returned.intent};fillDomains(returned.sectorId);$("intent").value=returned.intent;recommend(returned);$("customize").open=true;say("已带回原任务和选择，可以直接修改。")}
 }catch(e){returnError=e.message}
}
/* A plan is listed here only if the user chose to keep it on this device. */
try{
 const kept=AtlasSavedPlan.read(localStorage);
 if(kept){$("savedText").textContent="这台设备上有一份你保存的方案（"+new Date(kept.saved).toLocaleString("zh-CN",{dateStyle:"medium",timeStyle:"short"})+"）。";$("savedBox").hidden=false}
}catch(e){if(e.name!=="SecurityError"){$("savedText").textContent="这台设备上保存的方案读不出来："+e.message+"。";$("resume").hidden=true;$("savedBox").hidden=false}}
$("resume").addEventListener("click",()=>location.assign("task_solution.html"));
$("dropSaved").addEventListener("click",()=>{try{AtlasSavedPlan.clear(localStorage);$("savedBox").hidden=true;say("已从本机清除。")}catch{say("浏览器不允许清除，请在浏览器设置里清除本站数据。")}});
/* start.html links to an example by its fixed id; the user's own words never go into the address. */
const example=!returned&&EXAMPLES.find(b=>"#"+b.id===location.hash);
if(location.hash)history.replaceState(null,"",location.pathname);
if(example)example.click();else guide();
if(returnError)say("上一步的任务未能带回："+returnError+"。请重新填写。");
})();
