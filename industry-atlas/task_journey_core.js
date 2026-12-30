/* Atlas V1.8.2 task-to-plan journey: pure deterministic logic, no IO, no model, no execution.
 Shared by task_journey.html (recognise + recommend) and task_solution.html (retrieve + plan).
 The industry tables and scoring below mirror advisor_v181_template.html;
 test_task_journey_core.cjs fails if the two drift apart. */
(function(root,factory){
 const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;
 else root.AtlasTaskJourney=api;
})(typeof window!=="undefined"?window:this,function(){
"use strict";
/* ---- mirrored from advisor V1.8.1 ---- */
const normalize=x=>String(x??'').toLowerCase().replace(/[\s，。；：！？,.;:!?·_\-()[\]（）]+/g,'');
const termPresent=(query,term)=>{const word=String(term??'').toLowerCase().trim(),raw=String(query??'').toLowerCase();if(!word)return false;if(/^[a-z0-9][a-z0-9\s-]*$/.test(word)){const pattern=word.replace(/[\s-]+/g,'[\\s_-]+');return new RegExp('(^|[^a-z0-9])'+pattern+'(?=$|[^a-z0-9])','i').test(raw)}return normalize(raw).includes(normalize(word))};
const TERMS={research:['研究','研报','调研','论文','检索','证据','文献','research'],forecast:['预测','因子','回测','alpha','quant','量化','趋势','forecast','建模'],analytics:['数据分析','数据','sql','指标','归因','分析','图表','dashboard'],documents:['文书','合同','报告','文档','文件','资料','扫描','pdf','ocr','研报整理'],knowledge:['知识库','知识管理','知识图谱','rag','手册','问答','学习资料'],automation:['自动','流程','agent','工作流','机器人','审批','编排','无人值守'],risk:['风控','风险','审计','合规','复核','核验','安全'],learning:['学习','教学','培训','教育','练习','课程'],maintenance:['维护','维修','设备','停机','故障'],clinical:['病历','门诊','临床','患者','病例'],coding:['编程','代码','开发','测试','程序'],support:['客户服务','客服','工单','服务'],sales:['销售','获客','转化','客户'],vision:['影像','视觉','视频','质检','识别'],security:['安全','隐私','漏洞','攻击'],content:['内容','文案','宣传','编辑','视频'],geo:['地理','遥感','地图','空间'],hr:['招聘','绩效','人力'],forecasting:['预测','规划']};
const SECTOR_HINTS={s01:['银行','信贷','反洗钱','kYC','bank','banking','credit risk'],s02:['证券','资管','基金','股票','量化金融','投研','期权','高频交易','交易执行','securities','asset management','portfolio management','quantitative finance'],s03:['保险','理赔','核保','精算'],s04:['医院','医疗','临床','病历','门诊','医生','护士','hospital','clinical','healthcare'],s05:['药品','制药','药物','生物医药'],s06:['中小学','学校','老师','教师','teacher','school','classroom'],s07:['大学','高校','科研','教授'],s08:['培训','职业教育'],s09:['制造','工厂','产线','工业质检','设备维护','factory','manufacturing','industrial maintenance'],s10:['汽车','车辆制造','零部件'],s11:['建筑','工地','施工'],s12:['房地产','物业','写字楼'],s13:['零售','门店','商超'],s14:['电商','跨境','网店','直播带货'],s15:['物流','仓储','快递'],s16:['交通','运输','铁路','航空','民航','飞机','航空维修','航司'],s17:['农业','种植','农场'],s18:['能源','电力','电网'],s19:['采矿','矿山','矿业'],s20:['环保','碳排','环境'],s21:['律师','法律','法务','诉讼','专利','合同审核','合同审查','合同','lawyer','legal','law firm'],s22:['会计','税务','审计','财务'],s23:['招聘','人力资源','人事'],s24:['咨询','企业管理','战略'],s25:['政务','政府','公共服务'],s26:['新闻','记者','出版'],s27:['营销','广告','品牌'],s28:['影视','游戏','动画'],s29:['餐饮','酒店','旅行','旅游','餐厅','餐馆','食堂','咖啡馆','restaurant','hotel','hospitality'],s30:['软件','开发','编程','it','网络安全','software developer','software engineering','code review'],s31:['通信','电信','互联网运营'],s32:['创业','个体','小微企业']};
const DOMAIN_HINTS={'s16-d03':['民航','飞机','机场','航空维修','机务'], 's29-d01':['中餐厅','餐厅经营','餐饮经营','订位','预订','预定'],'s02-d01':['quant research','factor research','factor backtest','quantitative research','backtest'],'s02-d03':['portfolio management','asset allocation'],'s21-d01':['contract review','contract analysis','reviewing contracts'],'s09-d02':['predictive maintenance','equipment repair'],'s06-d01':['lesson planning','prepare lessons'],'s29-d02':['hotel revenue','hotel customer service'],'s30-d01':['code review','software developer'],'s04-d01':['clinical note','medical records']};
const NONDOMAIN=new Set(['ai','agent','自动化','数据','金融','研究','量化','培训','技术','服务','管理','领域','技能','工具','平台','审核','客户服务','运营','协同','安全','资料','信息管理']);
/* ---- end mirror ---- */
const INDUSTRY_CANDIDATES=114,RESEARCH_PROJECTS=133,INDUSTRY_SUPPLEMENT=68;
const LIMITS={task:240,role:30,tools:5,skills:3,research:3,ttlMs:10*60*1000,skewMs:5000};
const HANDOFF_KEY="atlas_task_handoff_v1";
const PAGES=["solution","journey"];

/* ---------- recognition ---------- */
function detectIntent(text){
 const scored=Object.entries(TERMS).map(([id,words])=>[id,words.reduce((n,w)=>n+(termPresent(text,w)?Math.min(10,normalize(w).length+3):0),0)]).sort((a,b)=>b[1]-a[1]);
 return scored[0][1]>0?{id:scored[0][0],matched:true}:{id:"research",matched:false};
}
function rankDomains(text,data){
 const n=normalize(text);if(!n)return[];
 const votes=data.sectors.map(s=>{let score=0;const words=[];
  const add=(x,p)=>{if(normalize(x).length>=2&&termPresent(text,x)){score+=p;words.push(x)}};
  add(s.name,22);for(const w of SECTOR_HINTS[s.id]||[])add(w,Math.min(23,8+normalize(w).length*3));
  return {id:s.id,score,words}}).sort((a,b)=>b.score-a.score);
 const lock=votes[0].score>=14&&(votes.length<2||votes[0].score-votes[1].score>=4)?votes[0].id:null;
 const intent=detectIntent(text).id,sectors=new Map(data.sectors.map(s=>[s.id,s])),out=[];
 for(const d of data.subdomains){
  const sec=sectors.get(d.sector_id);let score=0;const hits=[];
  const add=(word,weight,label)=>{if(normalize(word).length<2||!termPresent(text,word))return;score+=weight;hits.push(label)};
  add(d.name,25,"专业名称");
  for(const a of d.aliases)if(!NONDOMAIN.has(normalize(a)))add(a,Math.min(22,5+normalize(a).length*2),"关键词："+a);
  for(const w of DOMAIN_HINTS[d.id]||[])add(w,Math.min(21,9+normalize(w).length*2),"业务术语："+w);
  add(sec.name,10,"行业名称");
  for(const h of SECTOR_HINTS[sec.id]||[])add(h,Math.min(10,normalize(h).length+3),"行业信号："+h);
  if(lock===sec.id){score+=35;hits.unshift("明确提到行业："+(votes[0].words[0]||sec.name))}
  if(lock&&lock!==sec.id)score-=24;
  if(d.scenario_ids.includes(intent))score+=2;else if(n.includes("知识库")&&d.scenario_ids.includes("knowledge"))score+=3;
  if(score>2)out.push({sectorId:sec.id,domainId:d.id,score:Math.round(score),why:[...new Set(hits)].slice(0,4)});
 }
 return out.sort((a,b)=>b.score-a.score||a.domainId.localeCompare(b.domainId));
}
/* "自动分析论文" is a research task, not an automation project: a bare "自动" defers to the rest of the task. */
function refineIntent(task,intent,domain){
 if(intent!=="automation"||/自动化|agent|工作流|机器人|编排|审批|无人值守/i.test(task))return intent;
 const next=detectIntent(task.replace(/自动|流程/g," "));
 return next.matched&&next.id!=="automation"?(next.id==="forecasting"?"forecast":next.id):domain.scenario_ids[0];
}
/* Explicit user choices always win; an unknown industry is reported, never guessed. */
function recognize(input,data){
 const r=recognizeRaw(input,data);
 if(r.domainId)r.intent=refineIntent(String(input.task||""),r.intent,data.subdomains.find(d=>d.id===r.domainId));
 return r;
}
function recognizeRaw({role="",sectorId="",task=""},data){
 const text=[role,task].map(x=>String(x).trim()).filter(Boolean).join("，");
 const found=detectIntent(task),scenarios=new Set(data.scenarios.map(s=>s.id));
 const intentId=found.id==="forecasting"?"forecast":found.id;
 const intent=scenarios.has(intentId)?intentId:"research";
 const base={intent,intentMatched:found.matched};
 const ranked=rankDomains(text,data),inSector=id=>data.subdomains.filter(d=>d.sector_id===id);
 const fallback=(id,why,basis)=>{
  const domains=inSector(id).map((d,i)=>({sectorId:id,domainId:d.id,score:d.scenario_ids.includes(intent)?1:0,why:[why],i})).sort((a,b)=>b.score-a.score||a.i-b.i).map(({i,...x})=>x);
  return {...base,status:"confirm",basis,sectorId:id,domainId:domains[0].domainId,why:[why],alternatives:domains.slice(1,4)};
 };
 if(sectorId){
  if(!data.sectors.some(s=>s.id===sectorId))throw Error("未知行业编号");
  const own=ranked.filter(x=>x.sectorId===sectorId);
  if(!own.length)return fallback(sectorId,"行业由你选择；专业方向未命中关键词，请确认","sector-choice");
  return {...base,status:"matched",basis:"sector-choice",sectorId,domainId:own[0].domainId,why:["行业由你选择",...own[0].why],alternatives:own.slice(1,4)};
 }
 if(ranked.length&&ranked[0].score>=5)return {...base,status:"matched",basis:"text",sectorId:ranked[0].sectorId,domainId:ranked[0].domainId,why:ranked[0].why,alternatives:ranked.slice(1,4)};
 const byRole=[...new Set(data.roles.filter(r=>normalize(r.name)===normalize(role)&&normalize(role)).map(r=>r.industry_id))];
 if(byRole.length===1)return fallback(byRole[0],"仅按职业「"+role.trim()+"」推断行业，请确认","role");
 return {...base,status:"unknown",basis:"none",sectorId:null,domainId:null,why:[],alternatives:[]};
}

/* ---------- recommendations from the 114 industry candidates ---------- */
function context(data,{domainId,intent}){
 const domain=data.subdomains.find(d=>d.id===domainId);if(!domain)throw Error("未知专业方向");
 return {domain,sector:data.sectors.find(s=>s.id===domain.sector_id),wanted:new Set([...domain.scenario_ids,intent]),intent};
}
function scoreTools(data,sel){
 const {sector,wanted,intent}=context(data,sel);
 const inFlow=new Set(data.workflows.filter(w=>w.industry_id===sector.id&&wanted.has(w.scenario_id)).flatMap(w=>w.candidate_tools.map(t=>t.id)));
 return data.tools.filter(t=>!t.industries.length||t.industries.includes(sector.name)).map(t=>{
  const hits=t.scenarios.filter(x=>wanted.has(x)).length,own=t.industries.includes(sector.name),direct=t.scenarios.includes(intent);
  return {id:t.id,name:t.name,type:t.type,url:t.url,desc:t.desc,
   score:hits*5+(direct?6:0)+(own?9:0)+(inFlow.has(t.id)?4:0),
   why:[direct?"直接覆盖当前任务类型":"",hits?"匹配 "+hits+" 个任务能力":"",own?"本行业候选":"",inFlow.has(t.id)?"出现在本行业工作流":""].filter(Boolean)};
 }).filter(t=>t.score>=5).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
}
function recommendTools(data,sel,limit=6){return scoreTools(data,sel).filter(t=>t.type!=="Skills/MCP").slice(0,limit)}
function recommendThirdPartySkills(data,sel,limit=3){return scoreTools(data,sel).filter(t=>t.type==="Skills/MCP").slice(0,limit)}

/* First-party SKILL.md templates in ./skills. `only` keeps professional templates inside their field. */
const SKILL_TEMPLATES=[
 {id:"audit-ready-financial-research",name:"可审计金融研究简报",scenarios:["research","forecast","analytics","risk"],only:["s01","s02","s03","s22"]},
 {id:"clinical-document-draft",name:"临床记录草稿检查",scenarios:["clinical","documents"],only:["s04"]},
 {id:"contract-review-draft",name:"合同条款差异初审",scenarios:["legal","documents","risk"],only:["s21"],words:["合同","contract"]},
 {id:"lesson-design-review",name:"差异化课程设计",scenarios:["learning","content"],only:["s06","s07","s08"]},
 {id:"predictive-maintenance-pilot",name:"设备维护异常监测试点",scenarios:["maintenance"]},
 {id:"visual-inspection-evaluation",name:"工业视觉质检评测",scenarios:["vision"],only:["s09","s10"]},
 {id:"consent-lead-triage",name:"合规线索登记与CRM分流",scenarios:["sales"]},
 {id:"marketing-test-design",name:"内容实验与转化测量",scenarios:["content","sales"]},
 {id:"service-triage",name:"客服分流与人工升级",scenarios:["support"]},
 {id:"research-evidence-map",name:"研究证据矩阵",scenarios:["research"]},
 {id:"source-grounded-rag",name:"有来源的知识库问答",scenarios:["knowledge","documents"]},
 {id:"agent-permission-review",name:"Agent 权限与安全审查",scenarios:["automation","security","coding"]},
 {id:"ai-pilot-roi-audit",name:"AI试点成本效益审计",scenarios:["analytics"]},
 {id:"ai-workflow-diagnosis",name:"AI 工作流程体检",scenarios:["automation"]}
];
function recommendSkills(data,sel,task="",limit=LIMITS.skills){
 const {domain,sector,intent}=context(data,sel);
 const rows=SKILL_TEMPLATES.map(s=>{
  const word=(s.words||[]).some(w=>termPresent(task,w)),field=!!s.only&&s.only.includes(sector.id);
  if(s.only&&!field&&!word)return null;
  const direct=s.scenarios.includes(intent),near=s.scenarios.filter(x=>domain.scenario_ids.includes(x)).length;
  if(!direct&&!near&&!word)return null;
  return {id:s.id,name:s.name,score:(direct?10:0)+(field?6:0)+(word?6:0)+near*2,
   why:[direct?"对应当前任务类型":"",field?"本行业模板":"",word?"任务中提到相关对象":"",near?"覆盖本专业常见场景":""].filter(Boolean)};
 }).filter(Boolean).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,limit);
 if(!rows.length)rows.push({id:"ai-workflow-diagnosis",name:"AI 工作流程体检",score:0,why:["没有专用模板，先做通用流程体检"]});
 return rows;
}
function recommendWorkflows(data,sel,limit=3){
 const {domain,sector,intent}=context(data,sel);
 const own=data.workflows.filter(w=>w.industry_id===sector.id).map(w=>({...w,crossIndustry:false,score:(w.scenario_id===intent?10:0)+(domain.scenario_ids.includes(w.scenario_id)?5:0),
  why:w.scenario_id===intent?"本行业工作流，任务类型一致":domain.scenario_ids.includes(w.scenario_id)?"本行业工作流，覆盖本专业场景":"本行业工作流，任务类型不同"})).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
 const out=own.slice(0,limit);
 if(!own.some(w=>w.scenario_id===intent)){
  const other=data.workflows.filter(w=>w.industry_id!==sector.id&&w.scenario_id===intent).sort((a,b)=>a.id.localeCompare(b.id))[0];
  if(other)out.push({...other,crossIndustry:true,score:0,why:"跨行业参考（来自"+data.sectors.find(s=>s.id===other.industry_id).name+"），本行业没有同类工作流"});
 }
 return out.slice(0,limit);
}

/* ---------- sensitive input screening ---------- */
const luhn=s=>{let sum=0,alt=false;for(let i=s.length-1;i>=0;i--){let n=+s[i];if(alt){n*=2;if(n>9)n-=9}sum+=n;alt=!alt}return sum%10===0};
const SENSITIVE=[
 ["私钥",/-----BEGIN[\s\S]*?(?:-----END[^-]*-----|$)/g],
 ["访问密钥",/\b(?:sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{16,}|glpat-[A-Za-z0-9_-]{12,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{12,}|AIza[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]*)?)/g],
 ["密码或口令",/(?:密码|口令|密钥|password|passwd|pwd|api[_ -]?key|access[_ -]?token|secret)\s*(?:是|为|[:=])\s*\S+/gi],
 ["链接",/\b(?:https?|ftp):\/\/[^\s，。；、）)]+/gi],
 ["邮箱",/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g],
 ["身份证号",/(?<!\d)\d{6}[\s-]?(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[\s-]?\d{3}[\dXx](?![\dA-Za-z])/g],
 ["银行卡号",/(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)/g,m=>luhn(m.replace(/\D/g,""))],
 ["电话号码",/(?<!\d)(?:\+?86[\s-]?)?1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g],
 ["电话号码",/\+\d(?:[\s-]?\d){7,14}(?!\d)/g]
];
function screenSensitive(value){
 let text=String(value??"").normalize("NFKC");const kinds=new Set();
 for(const [label,pattern,accept] of SENSITIVE)text=text.replace(pattern,m=>{if(accept&&!accept(m))return m;kinds.add(label);return "[已移除"+label+"]"});
 return {clean:kinds.size===0,kinds:[...kinds],redacted:text};
}

/* ---------- one-time, same-tab handoff ---------- */
const FIELDS=["version","to","created","role","task","sectorId","domainId","intent","toolIds","skillIds","workflowId"];
const idList=(v,max,re)=>Array.isArray(v)&&v.length<=max&&new Set(v).size===v.length&&v.every(x=>typeof x==="string"&&re.test(x));
function checkHandoff(p,to,now){
 if(!p||typeof p!=="object"||Array.isArray(p))throw Error("交接内容无效");
 const keys=Object.keys(p);
 if(keys.length!==FIELDS.length||!FIELDS.every(k=>keys.includes(k)))throw Error("交接字段不在允许范围内");
 if(p.version!==1||p.to!==to||!PAGES.includes(to))throw Error("交接目标不符");
 if(!Number.isFinite(p.created)||p.created>now+LIMITS.skewMs||now-p.created>LIMITS.ttlMs)throw Error("交接已过期");
 if(typeof p.task!=="string"||p.task.trim().length<3||p.task.length>LIMITS.task)throw Error("任务长度须为 3–"+LIMITS.task+" 个字符");
 if(typeof p.role!=="string"||p.role.length>LIMITS.role)throw Error("职业名称过长");
 if(!/^s\d{2}$/.test(p.sectorId)||!/^s\d{2}-d\d{2}$/.test(p.domainId)||!p.domainId.startsWith(p.sectorId+"-")||!/^[a-z]{2,20}$/.test(p.intent))throw Error("行业或任务类型编号无效");
 if(!idList(p.toolIds,LIMITS.tools,/^t\d{3}$/)||!idList(p.skillIds,LIMITS.skills,/^[a-z][a-z-]{2,60}$/)||typeof p.workflowId!=="string"||!/^s\d{2}-[a-z]{2,20}$/.test(p.workflowId))throw Error("候选编号无效");
 if(!screenSensitive(p.task).clean||!screenSensitive(p.role).clean)throw Error("任务中含疑似敏感信息");
 return p;
}
/* Copies whitelisted fields only, so notes or other page state cannot ride along. */
function writeHandoff(storage,to,input,now=Date.now()){
 const p={version:1,to,created:now,role:String(input.role??"").trim(),task:String(input.task??"").trim(),sectorId:input.sectorId,domainId:input.domainId,intent:input.intent,
  toolIds:[...(input.toolIds||[])],skillIds:[...(input.skillIds||[])],workflowId:input.workflowId};
 checkHandoff(p,to,now);storage.setItem(HANDOFF_KEY,JSON.stringify(p));
}
/* Deletes before parsing: one read at most, including for malformed or misdirected entries. */
function takeHandoff(storage,to,now=Date.now()){
 const raw=storage.getItem(HANDOFF_KEY);if(raw===null)return null;
 storage.removeItem(HANDOFF_KEY);
 if(storage.getItem(HANDOFF_KEY)!==null)throw Error("无法清除交接记录");
 if(raw.length>4000)throw Error("交接内容过大");
 let p;try{p=JSON.parse(raw)}catch{throw Error("交接内容无效")}
 return checkHandoff(p,to,now);
}
function resolveHandoff(p,data){
 const domain=data.subdomains.find(d=>d.id===p.domainId&&d.sector_id===p.sectorId),workflow=data.workflows.find(w=>w.id===p.workflowId),intent=data.scenarios.find(s=>s.id===p.intent);
 const tools=p.toolIds.map(id=>data.tools.find(t=>t.id===id)),skills=p.skillIds.map(id=>SKILL_TEMPLATES.find(s=>s.id===id));
 if(!domain||!workflow||!intent||tools.includes(undefined)||skills.includes(undefined))throw Error("交接内容与当前目录不一致");
 return {role:p.role,task:p.task,domain,intent,workflow,tools,skills,sector:data.sectors.find(s=>s.id===p.sectorId)};
}

/* ---------- research directory query (133 editorial + 68 industry supplement, mission-engine scenario ids) ---------- */
const AREA_BY_SECTOR={s02:"finance",s06:"education",s08:"education"};
const AREA_BY_INTENT={sales:"growth",support:"growth",content:"content",design:"content",automation:"engineering",coding:"engineering",security:"governance",risk:"governance",legal:"governance",knowledge:"education",learning:"education",documents:"education",research:"education"};
/* Topics of data/industry_supplement.json that belong to each industry. */
const TOPICS_BY_SECTOR={s01:["银行与保险"],s03:["银行与保险"],s04:["医疗与制药"],s05:["医疗与制药"],s07:["经营与科研分析"],s09:["工业制造"],s10:["汽车与交通","工业制造"],s11:["建筑与物业"],s12:["建筑与物业"],s13:["物流仓储","零售与餐旅"],s14:["零售与餐旅","物流仓储"],s15:["物流仓储"],s16:["汽车与交通","物流仓储"],s17:["农业种植"],s18:["能源电力"],s19:["环境与矿业"],s20:["环境与矿业"],s21:["法律服务"],s22:["财会与审计"],s23:["人力资源"],s24:["经营与科研分析"],s25:["政务公共"],s26:["媒体出版"],s29:["零售与餐旅"],s31:["电信网络"],s32:["财会与审计","零售与餐旅"]};
/* Industries whose core work is itself paperwork: documents, contracts, risk and hiring there are field tasks, not generic office ones. */
const DESK_SECTORS=new Set(["s01","s03","s21","s22","s23","s25"]),DESK_INTENTS=new Set(["documents","legal","risk","hr","analytics"]);
const FIELD_INTENTS=new Set(["forecast","maintenance","vision","simulation","supply","geo","clinical"]),IT_SECTORS=new Set(["s30"]);
/* Shared office-type tasks keep their own direction in every industry; "research" is also the fallback for an unrecognised task. */
function researchArea(sectorId,intent,task=""){
 if(AREA_BY_SECTOR[sectorId])return AREA_BY_SECTOR[sectorId];
 /* Wording that names an industry job outweighs a generic word such as "客户". */
 if(TOPICS_BY_SECTOR[sectorId]&&task&&CONCEPTS.some(([said])=>said.some(w=>termPresent(task,w))))return "industry";
 /* "客户" alone says who the task is for, not that it is a sales task. */
 if(TOPICS_BY_SECTOR[sectorId]&&intent==="sales"&&task&&!/销售|获客|转化/.test(task))return "industry";
 if(IT_SECTORS.has(sectorId)&&FIELD_INTENTS.has(intent))return "engineering";
 if(FIELD_INTENTS.has(intent)||(DESK_SECTORS.has(sectorId)&&DESK_INTENTS.has(intent)))return "industry";
 if(TOPICS_BY_SECTOR[sectorId]&&(intent==="research"||!AREA_BY_INTENT[intent]))return "industry";
 return AREA_BY_INTENT[intent]||"auto";
}
function researchQuery(x){return [x.sector.name,x.role,x.task].filter(Boolean).join("，").slice(0,280)}

/* The shared engine splits on spaces, so Chinese task words rarely count there. Projects whose own
 description contains a word from the task move up; the matched words are shown as the reason. */
function matchTask(ranked,task,sectorId="",sectorName=""){
 /* The query starts with the industry name. The industry already counts once through sectorMatch, so its words are not counted again. */
 const own=sectorName?String(task).split(sectorName).join(" "):task;
 const words=[...new Set(Object.values(TERMS).flat())].filter(w=>termPresent(own,w)),topics=TOPICS_BY_SECTOR[sectorId]||[];
 const concepts=CONCEPTS.map(([said,means])=>[said.find(w=>termPresent(own,w)),means]).filter(([w])=>w);
 return ranked.map((r,i)=>{const text=[r.repo,r.description,r.useCase].join(" "),hits=words.filter(w=>termPresent(text,w));
   const phrases=sharedFragments(own,text).filter(f=>!hits.some(w=>w.includes(f)));
   const meant=concepts.map(([w,means])=>[w,means.find(m=>termPresent(text,m))]).filter(([,m])=>m).map(([w,m])=>w===m?w:w+"（"+m+"）");
   const taskWords=[...hits.filter(w=>!phrases.some(f=>f.includes(w))),...phrases].filter(w=>!meant.includes(w));
   return {...r,i,taskWords:[...meant,...taskWords],sectorMatch:topics.includes(r.topic),
    taskScore:r.fit+meant.length*24+taskWords.reduce((n,w)=>n+wordWeight(w)*12,0)+(topics.includes(r.topic)?30:0)}})
  .sort((a,b)=>b.taskScore-a.taskScore||a.i-b.i).map(({i,taskScore,...r})=>r);
}
/* Everyday wording on the left, the terms project descriptions use on the right. Order matters: the first term found is shown. */
const CONCEPTS=[
 [["外观","划痕","瑕疵","焊点","缺陷","次品","不良品","歪","漏装","外观检查","合格"],["缺陷","视觉质检"]],
 [["停机","坏了","要坏","老化","寿命","磨损","故障","抖得","抖动","漏油","异响"],["剩余寿命","故障预测","维修工单"]],
 [["声音","温度","振动","报警","预警","异常"],["异常检测","监控"]],
 [["排产","排程","工序","订单安排","产线订单","机床","先干","交期"],["排程"]],
 [["三维","图纸","外壳","画图","建模","cad"],["三维设计","三维参数化","建筑信息模型","三维模型","三维地质"]],
 [["读出来","采集","联网","plc","传感器"],["采集"]],
 [["碰撞","撞在","打架","管线","冲突"],["碰撞检查"]],
 [["报修","维修","保养","工单","电梯"],["维修工单","维修计划"]],
 [["配送","送货","送完","排车","路线","线路","司机排班","装车","绕远","装不满"],["线路规划"]],
 [["补货","进货","进多少","备货","销量","客流","卖多少","卖出","来多少人"],["需求预测"]],
 [["库存","库房","盘点","对不上数","缺货"],["库存管理","库存预测"]],
 [["高铁","列车","铁路","地铁","班次","时刻表"],["铁路"]],
 [["飞机","航班","机场","晚点"],["航班"]],
 [["拥堵","太堵","堵车","红绿灯","信号灯","路口"],["拥堵"]],
 [["病虫害","叶子","叶片","斑点","虫害","发黄","杂草","长虫"],["病虫害","叶片病害"]],
 [["太阳能","光伏","屋顶发电"],["光伏"]],
 [["用电高峰","用电量","负荷","变电站","不够电","缺电"],["负荷预测","潮流"]],
 [["空调","费电","能耗","节能","电费","制冷","供暖"],["能耗"]],
 [["台风","洪水","暴雨","灾害","巨灾","地震"],["自然灾害","巨灾"]],
 [["碳排","排多少碳","碳足迹","碳核算","碳中和"],["碳足迹"]],
 [["卫星","遥感","航拍"],["遥感"]],
 [["分子","化合物","毒性","有毒","靶点"],["分子性质"]],
 [["矿体","钻孔","勘探","地层"],["勘探"]],
 [["结节","ct","核磁","x光","肿瘤","影像","片子","病灶"],["影像分割","医学影像"]],
 [["脱敏","匿名","抹掉","打码","隐私"],["脱敏"]],
 [["合同","协议","条款","模板差"],["合同审查","条款"]],
 [["官司","判决","判例","案例","诉讼"],["判决"]],
 [["起草","代写文书","遗嘱","申请书","起诉状"],["文书生成","法律文书草稿"]],
 [["年报","财报","报表核对","信息披露"],["财务报告"]],
 [["歧视","偏见","公平"],["公平性"]],
 [["发票","票据","收据","小票"],["发票"]],
 [["记账","对账","账目","做账"],["记账","财务核算"]],
 [["简历","候选人","招人","招聘"],["简历","招聘"]],
 [["请假","考勤","工资","薪酬","发薪","入职","报到","离职"],["薪酬"]],
 [["准备金","赔款","精算"],["准备金"]],
 [["制裁","洗钱","黑名单","政治背景","政要"],["制裁名单"]],
 [["卡住","瓶颈","审批慢","流程诊断","返工"],["流程瓶颈"]],
 [["看板","大屏","可视化","仪表盘"],["看板"]],
 [["公开数据","数据公开","开放数据","数据目录"],["数据门户"]],
 [["补贴","减税","税率","福利","个税","起征点"],["补贴"]],
 [["取证","证据","存档","被删"],["证据留存","存档"]],
 [["订位","订桌","点餐","点单"],["订位"]],
 [["客房","房间","民宿","房态","订房"],["客房"]],
 [["网店","开店","独立站"],["网店"]],
 [["机房","ip地址","ip 地址","网络设备"],["ip 地址"]],
 [["文献","论文","综述"],["文献"]]
];
/* A longer shared phrase ("电网负荷预测") is stronger evidence than a two-character word; one phrase counts at most three times. */
const wordWeight=w=>/^[\u4e00-\u9fff]+$/.test(w)?Math.min(3,Math.max(1,Math.floor(w.length/2))):1;
/* Chinese phrases of two or more characters found in both texts, longest first, so "振动" or "病虫害" count without a word list. */
function sharedFragments(task,text){
 const out=[];
 for(const run of String(task).replace(/[与和及的并或]/g," ").match(/[\u4e00-\u9fff]{2,}/g)||[])for(let i=0;i<run.length-1;){
  let n=0;while(i+n<run.length&&text.includes(run.slice(i,i+n+1)))n++;
  if(n>=2){const f=run.slice(i,i+n);if(!out.includes(f))out.push(f);i+=n}else i++;
 }
 return out.filter(f=>!out.some(g=>g!==f&&g.includes(f)));
}
/* The two parts keep their own metadata snapshot and origin label; each is ranked against its own date. */
function rankResearch(engine,query,scenario,main,extra){
 const activity=Object.fromEntries(Object.entries(extra.meta.repositories).map(([k,v])=>[k,{...v,last_push:v.last_activity}]));
 return [...engine.rank(query,scenario,main.rows,main.meta,main.briefs).map(r=>({...r,origin:"编辑精选"})),
  ...engine.rank(query,scenario,extra.rows,{...extra.meta,repositories:activity},null).map(r=>({...r,origin:"行业补充"}))]
  .sort((a,b)=>b.fit-a.fit||b.evidence.total-a.evidence.total||a.repo.localeCompare(b.repo));
}

/* ---------- plan ---------- */
function parseSkill(markdown){
 const parts={};let key=null;
 for(const line of String(markdown).split(/\r?\n/)){const m=/^##\s+(.+)$/.exec(line);if(m){key=m[1].trim();parts[key]=[]}else if(key&&line.trim())parts[key].push(line.trim())}
 const get=k=>(parts[k]||[]).join(" ");
 const out={inputs:get("授权输入"),steps:(parts["步骤"]||[]).map(x=>x.replace(/^\d+[.、]\s*/,"")),deliverable:get("交付物"),metrics:get("验收指标"),gate:get("人工审批 / 风险门槛")};
 if(!out.steps.length||!out.metrics||!out.gate)throw Error("Skill 模板缺少步骤、验收指标或审批门槛");
 return out;
}
const HUMAN=/复核|审核|审查|签发|人工|专业|教师|设计师|工程师|批准|合并/;
function evidenceFor(step){
 if(HUMAN.test(step))return "复核人、日期、结论和退回原因均有书面记录";
 if(/负例|负样本|越权|误报|漏报|失败|罕见|拒绝|无法/.test(step))return "至少保留一组失败或负例样本，并记录实际结果";
 if(/对照|基线|比较|评测|测试|留出|评估/.test(step))return "同一批样本的人工基线与 AI 结果并列保存，可重复计算";
 if(/授权|同意|权限|边界|范围|司法辖区|定义|限定|锁定|固定|标准|界定/.test(step))return "形成书面定义，并由任务负责人确认后冻结";
 return "产出可检查的中间结果，每一条都能追溯到输入来源";
}
const GATES={
 data:["G1 数据与范围批准","任务负责人","确认数据来源合法、已脱敏，且范围只覆盖本任务"],
 tools:["G2 工具与权限批准","安全或 IT 负责人","逐项核对候选工具的许可证、费用、数据去向和最小权限；未通过的不得使用"],
 review:["G3 专业复核","具备资质的专业人员",""],
 release:["G4 是否扩大使用","任务负责人与业务负责人","只有全部验收条件达标后才能批准；否则停止或缩小范围"]
};
function buildPlan({selection,research=[],skillDocs={},metadataTime=null}){
 const x=selection,w=x.workflow,high=/高敏感/.test(w.risk_tier);
 if(research.length>LIMITS.research||x.tools.length>LIMITS.tools)throw Error("候选数量超过上限");
 const gate=(id,extra)=>({kind:"gate",id,title:GATES[id][0],owner:GATES[id][1],check:extra||GATES[id][2]});
 const step=(title,action,evidence,extra={})=>({kind:"step",title,action,evidence,owner:x.role||"任务执行人",tool:null,...extra});
 const suggested=x.tools[0]?.name||null;
 const flow=w.steps.map(s=>{const human=HUMAN.test(s);return step(s,human?"由人工完成，AI 只提供草稿和出处。":"用脱敏样本完成本步，只读或草稿模式，不写入业务系统。",evidenceFor(s),{tool:human?null:suggested,owner:human?"专业复核人":x.role||"任务执行人"})});
 const criteria=[];const add=(source,text,measured)=>{if(text&&!criteria.some(c=>c.text===text))criteria.push({id:"c"+(criteria.length+1),source,text,measured,target:"",met:false})};
 for(const k of w.kpi.split(/[、,，;；]/).map(s=>s.trim()).filter(Boolean))add("工作流指标",k,true);
 for(const s of x.skills){const doc=skillDocs[s.id];if(doc)add("Skill 模板："+s.name,doc.metrics.replace(/[。.]$/,""),true)}
 add("通用门槛","同一测试集上完成人工与 AI 的对比，并保存失败样例",false);
 add("通用门槛","引用、权限、错误和成本四项均有记录，任何一项未通过都不部署",false);
 const items=[
  step("准备脱敏样本并记录人工基线","选取一小批已授权、已脱敏的样本，记录当前人工耗时、错误和成本。","样本清单、授权依据和人工基线表齐全"),
  gate("data"),gate("tools"),...flow,
  gate("review",[w.guardrail,...x.skills.map(s=>skillDocs[s.id]?.gate)].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join("；")+(high?"。本工作流属于高敏感级别，须由专业人员签字":"")),
  step("汇总结果与停止条件","对照验收条件填写实际结果，写明何种情况立即停用。","验收表填写完整，停止条件和回退方式已写明"),
  gate("release")
 ].map((it,i)=>({...it,index:i+1,state:"pending"}));
 return {version:"1.8.2",status:"PLAN_NOT_EXECUTED",task:x.task,role:x.role,sector:x.sector.name,domain:x.domain.name,intent:x.intent.name,
  workflow:{id:w.id,title:w.title,riskTier:w.risk_tier,crossIndustry:w.industry_id!==x.sector.id},items,criteria,
  industryCandidates:x.tools.map(t=>({id:t.id,name:t.name,url:t.url,type:t.type})),
  researchProjects:research.map(r=>({repo:r.repo,origin:r.origin||"编辑精选",url:r.url,license:r.license,blockers:r.blockers,method:r.method})),
  skills:x.skills.map(s=>({id:s.id,name:s.name,steps:skillDocs[s.id]?.steps||[],inputs:skillDocs[s.id]?.inputs||"",deliverable:skillDocs[s.id]?.deliverable||""})),
  metadataTime,thirdPartyExecuted:false};
}
const criteriaReady=plan=>plan.criteria.every(c=>c.met&&(!c.measured||c.target.trim()));
/* An item opens only when everything before it is done/approved; the last gate also needs all criteria. */
function openIndex(plan){const i=plan.items.findIndex(x=>x.state!=="done"&&x.state!=="approved");return i<0?plan.items.length:i}
function setItem(plan,position,state){
 const item=plan.items[position];if(!item)throw Error("步骤不存在");
 if(!(item.kind==="gate"?["pending","approved","rejected"]:["pending","done"]).includes(state))throw Error("状态无效");
 if(state==="pending"){plan.items.slice(position).forEach(x=>{x.state="pending"});return plan}
 if(position!==openIndex(plan))throw Error("请先完成前面的步骤和审核节点");
 if(item.id==="release"&&state==="approved"&&!criteriaReady(plan))throw Error("验收条件未全部达标，不能批准扩大使用");
 item.state=state;return plan;
}
/* Withdrawing evidence after the final approval withdraws that approval too. */
function setCriterion(plan,id,change){
 const c=plan.criteria.find(x=>x.id===id);if(!c)throw Error("验收条件不存在");
 if("target" in change)c.target=String(change.target).slice(0,80);
 if("met" in change)c.met=change.met===true;
 if(c.met&&c.measured&&!c.target.trim())c.met=false;
 const last=plan.items[plan.items.length-1];if(last.state==="approved"&&!criteriaReady(plan))last.state="pending";
 return plan;
}
function planState(plan){
 if(plan.items.some(x=>x.state==="rejected"))return {id:"stopped",label:"已在人工审核节点停止"};
 const i=openIndex(plan);
 if(i===plan.items.length)return {id:"approved",label:"人工审核全部通过（本站未执行任何工具）"};
 return plan.items[i].kind==="gate"?{id:"waiting",label:"等待人工审核："+plan.items[i].title}:{id:"active",label:"下一步："+plan.items[i].title};
}
const LABEL={pending:"待处理",done:"已完成",approved:"人工批准",rejected:"人工否决"};
function toMarkdown(plan){
 const flat=s=>String(s??"").replace(/\s+/g," ").trim(),out=["# AI 任务方案","","**任务：** "+flat(plan.task),"**职业 / 行业：** "+[plan.role||"未填写",plan.sector,plan.domain].map(flat).join(" / "),"**任务类型：** "+plan.intent,"**状态：** "+planState(plan).label,"",
 "> 本方案由本地规则生成，没有调用大模型，也没有执行任何第三方工具或 Skill。所有候选均未完成安全、许可证和效果审核。","","## 执行步骤与人工审核节点",""];
 for(const x of plan.items){
  if(x.kind==="gate")out.push("### "+x.index+". 【人工审核】"+x.title,"- 审核人："+x.owner,"- 核对内容："+x.check,"- 结论："+LABEL[x.state],"");
  else out.push("### "+x.index+". "+x.title,"- 操作："+x.action,"- 负责人："+flat(x.owner),"- 建议候选："+(x.tool||"人工完成"),"- 完成证据："+x.evidence,"- 状态："+LABEL[x.state],"");
 }
 out.push("## 验收条件","","| 条件 | 来源 | 目标值 | 是否达标 |","|---|---|---|---|");
 const cell=s=>flat(s).replace(/\|/g,"\\|");
 for(const c of plan.criteria)out.push("| "+cell(c.text)+" | "+cell(c.source)+" | "+(c.measured?cell(c.target)||"待负责人填写":"—")+" | "+(c.met?"是":"否")+" |");
 out.push("","## 行业候选工具（来自 "+INDUSTRY_CANDIDATES+" 个行业候选）","",...(plan.industryCandidates.length?plan.industryCandidates.map(t=>"- "+t.name+"（"+t.type+"）<"+t.url+">"):["- 未选择"]));
 out.push("","## 研究目录项目（来自 "+RESEARCH_PROJECTS+" 个研究目录项目和 "+INDUSTRY_SUPPLEMENT+" 个行业补充项目）","",...(plan.researchProjects.length?plan.researchProjects.map(r=>"- "+r.repo+" <"+r.url+">；来源："+r.origin+"；许可证快照："+r.license+"；排序方式："+r.method+"；未决事项："+r.blockers.join("、")):["- 未选择"]));
 out.push("","## 第一方 Skill 模板（仅供阅读，不会自动执行）","");
 for(const s of plan.skills)out.push("- **"+s.name+"**：授权输入："+(s.inputs||"见模板")+"；交付物："+(s.deliverable||"见模板"));
 return out.join("\n")+"\n";
}
return {INDUSTRY_CANDIDATES,RESEARCH_PROJECTS,INDUSTRY_SUPPLEMENT,CONCEPTS,TOPICS_BY_SECTOR,rankResearch,LIMITS,HANDOFF_KEY,SKILL_TEMPLATES,TERMS,SECTOR_HINTS,DOMAIN_HINTS,NONDOMAIN,detectIntent,rankDomains,recognize,recommendTools,recommendThirdPartySkills,recommendSkills,recommendWorkflows,
 screenSensitive,writeHandoff,takeHandoff,resolveHandoff,researchArea,researchQuery,matchTask,parseSkill,buildPlan,openIndex,setItem,setCriterion,criteriaReady,planState,toMarkdown};
});
