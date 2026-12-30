/* Task-to-plan core: recognition parity, handoff contract, screening, plan gates. No browser, no network. */
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const C=require("./task_journey_core.js"),read=f=>fs.readFileSync(path.join(__dirname,f),"utf8");
const data=JSON.parse(read("advisor_v16_data.json")),cases=JSON.parse(read("task_eval_cases_v174.json")).cases;
const store=()=>{const m=new Map();return {m,getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
const NOW=1_800_000_000_000;
const input={role:"律师",task:"审核供应商合同并保留人工复核",sectorId:"s21",domainId:"s21-d01",intent:"documents",toolIds:["t001","t002"],skillIds:["contract-review-draft"],workflowId:"s21-documents"};
const docs=Object.fromEntries(C.SKILL_TEMPLATES.map(s=>[s.id,C.parseSkill(read("skills/"+s.id+"/SKILL.md"))]));
const plan=(extra={})=>C.buildPlan({selection:C.resolveHandoff({...input,...extra},data),skillDocs:docs});

test("recognition tables are identical to advisor V1.8.1",()=>{
 const html=read("advisor_v181_template.html"),core=read("task_journey_core.js");
 for(const n of ["normalize","termPresent","TERMS","SECTOR_HINTS","DOMAIN_HINTS","NONDOMAIN"]){
  const line=new RegExp("^const "+n+"=.*$","m").exec(html);assert.ok(line,n);assert.ok(core.includes(line[0]),n);
 }
});
test("all 30 existing labelled cases resolve as before, including three unknowns",()=>{
 assert.equal(cases.length,30);
 for(const c of cases){const r=C.recognize({task:c.query},data);assert.equal(r.domainId,c.domain_id,c.id);assert.equal(r.sectorId,c.sector_id,c.id)}
});
test("occupation and industry fields change recognition; unknown stays unknown",()=>{
 assert.equal(C.recognize({role:"律师",task:"整理文件"},data).sectorId,"s21");
 assert.equal(C.recognize({role:"律师",sectorId:"s09",task:"整理文件"},data).sectorId,"s09");
 const byRole=C.recognize({role:"精算",task:"写周报"},data);assert.equal(byRole.sectorId,"s03");
 assert.equal(C.recognize({task:"写点东西"},data).status,"unknown");
 assert.throws(()=>C.recognize({task:"写点东西",sectorId:"s99"},data));
});
test("a bare 自动 does not turn a teaching or research task into an automation project",()=>{
 assert.notEqual(C.recognize({role:"教师",task:"自动备课"},data).intent,"automation");
 assert.equal(C.recognize({role:"教师",task:"搭建作业批改自动化工作流"},data).intent,"automation");
});
test("every industry direction and task type yields valid recommendations",()=>{
 const sources=new Map(data.tools.map(t=>[t.id,t]));
 for(const d of data.subdomains)for(const s of data.scenarios){
  const sel={domainId:d.id,intent:s.id},sector=data.sectors.find(x=>x.id===d.sector_id).name;
  for(const t of [...C.recommendTools(data,sel),...C.recommendThirdPartySkills(data,sel)]){const src=sources.get(t.id);assert.ok(src);assert.ok(!src.industries.length||src.industries.includes(sector))}
  assert.ok(C.recommendTools(data,sel).every(t=>t.type!=="Skills/MCP"));
  assert.ok(C.recommendSkills(data,sel).length>=1);
  const flows=C.recommendWorkflows(data,sel);assert.ok(flows.length>=1&&flows.length<=3);
  for(const w of flows)assert.equal(w.crossIndustry,w.industry_id!==d.sector_id);
 }
});
test("Skill list matches the first-party folders, names included",()=>{
 assert.deepEqual(C.SKILL_TEMPLATES.map(s=>s.id).sort(),fs.readdirSync(path.join(__dirname,"skills")).sort());
 for(const s of C.SKILL_TEMPLATES)assert.ok(read("skills/"+s.id+"/SKILL.md").includes("# "+s.name),s.id);
 assert.ok(!C.recommendSkills(data,{domainId:"s29-d01",intent:"documents"}).some(s=>s.id==="contract-review-draft"));
});
test("sensitive content is detected and redacted, ordinary numbers are kept",()=>{
 for(const [text,kind] of [["联系 zhang@example.com","邮箱"],["电话 138 0013 8000","电话号码"],["电话 １３８００１３８０００","电话号码"],["身份证 11010519491231002X","身份证号"],["卡号 4111 1111 1111 1111","银行卡号"],["key sk-abcdefghijklmnop1234","访问密钥"],["ghp_abcdefghijklmnopqrst","访问密钥"],["密码是 hunter2","密码或口令"],["见 https://intranet.example/x?token=1","链接"],["-----BEGIN RSA PRIVATE KEY----- abc","私钥"]]){
  const r=C.screenSensitive(text);assert.ok(r.kinds.includes(kind),text+" "+r.kinds);assert.ok(C.screenSensitive(r.redacted).clean,r.redacted);
 }
 for(const ok of ["处理 2025 年 12 月 300 份合同","预测 12000 台设备，准确率 95%","订单 20261230","分析密码学论文"])assert.ok(C.screenSensitive(ok).clean,ok);
});
test("handoff is whitelisted, one-time and never carries extra fields",()=>{
 const s=store();C.writeHandoff(s,"solution",{...input,note:"私人笔记",history:["x"]},NOW);
 assert.equal(s.m.size,1);assert.ok(!s.getItem(C.HANDOFF_KEY).includes("私人笔记"));
 assert.equal(C.takeHandoff(s,"solution",NOW+1000).task,input.task);
 assert.equal(s.m.size,0);assert.equal(C.takeHandoff(s,"solution",NOW+1000),null);
});
test("bad handoffs are refused and still deleted",()=>{
 const bad=[p=>({...p,note:"x"}),p=>({...p,version:2}),p=>({...p,to:"journey"}),p=>({...p,created:NOW-C.LIMITS.ttlMs-1}),p=>({...p,created:NOW+60000}),p=>({...p,created:null}),p=>({...p,task:"密码是 hunter2"}),p=>({...p,task:"长".repeat(241)}),p=>({...p,domainId:"s02-d01"}),p=>({...p,toolIds:["t001","t001"]}),p=>({...p,toolIds:"t001"}),p=>({...p,skillIds:["../x"]}),p=>({...p,workflowId:"<b>"}),()=>[],()=>null];
 for(const f of bad){const s=store();C.writeHandoff(s,"solution",input,NOW);s.setItem(C.HANDOFF_KEY,JSON.stringify(f(JSON.parse(s.getItem(C.HANDOFF_KEY)))));assert.throws(()=>C.takeHandoff(s,"solution",NOW),undefined,f.toString());assert.equal(s.m.size,0,f.toString())}
 const s=store();s.setItem(C.HANDOFF_KEY,"{");assert.throws(()=>C.takeHandoff(s,"solution",NOW));assert.equal(s.m.size,0);
 assert.throws(()=>C.writeHandoff(store(),"solution",{...input,task:"联系 a@b.com 处理合同"},NOW));
 assert.throws(()=>C.resolveHandoff({...input,toolIds:["t999"]},data));
});
test("research projects that mention the task move up and say why",()=>{
 const row=(repo,description,fit)=>({repo,description,useCase:"",fit});
 const out=C.matchTask([row("a/generic","通用框架",80),row("b/doc","合同与文档解析",75)],"审核合同文档");
 assert.equal(out[0].repo,"b/doc");assert.deepEqual(out[0].taskWords,["合同","文档"]);assert.deepEqual(out[1].taskWords,[]);
});
test("all 64 workflows produce a plan with four gates and measurable criteria",()=>{
 assert.equal(data.workflows.length,64);
 for(const w of data.workflows){
  const d=data.subdomains.find(x=>x.sector_id===w.industry_id),p=plan({sectorId:d.sector_id,domainId:d.id,workflowId:w.id});
  assert.deepEqual(p.items.filter(x=>x.kind==="gate").map(x=>x.id),["data","tools","review","release"]);
  assert.equal(p.items.length,w.steps.length+6);assert.ok(p.items.every(x=>x.kind==="gate"?x.owner&&x.check:x.action&&x.evidence));
  assert.ok(p.criteria.some(c=>c.measured));assert.ok(p.items.find(x=>x.id==="review").check.includes(w.guardrail));assert.equal(p.thirdPartyExecuted,false);
 }
});
test("gates cannot be skipped, rejected gates stop, criteria guard the last gate",()=>{
 const p=plan();assert.throws(()=>C.setItem(p,1,"approved"));C.setItem(p,0,"done");assert.throws(()=>C.setItem(p,1,"done"));
 C.setItem(p,1,"rejected");assert.equal(C.planState(p).id,"stopped");assert.throws(()=>C.setItem(p,2,"approved"));C.setItem(p,1,"pending");
 while(C.openIndex(p)<p.items.length-1){const i=C.openIndex(p);C.setItem(p,i,p.items[i].kind==="gate"?"approved":"done")}
 const last=p.items.length-1;assert.throws(()=>C.setItem(p,last,"approved"));
 const m=p.criteria.find(c=>c.measured);C.setCriterion(p,m.id,{met:true});assert.equal(m.met,false,"needs a target first");
 for(const c of p.criteria)C.setCriterion(p,c.id,{target:"人工基线以内",met:true});
 C.setItem(p,last,"approved");assert.equal(C.planState(p).id,"approved");
 C.setCriterion(p,m.id,{target:""});assert.equal(p.items[last].state,"pending");
 C.setItem(p,1,"pending");assert.ok(p.items.slice(1).every(x=>x.state==="pending"));
});
test("export keeps the two directories apart and never invents targets",()=>{
 const p=C.buildPlan({selection:C.resolveHandoff(input,data),skillDocs:docs,research:[{repo:"a/b",url:"https://github.com/a/b",license:"MIT",blockers:["未审查"],method:"规则检索"}]}),md=C.toMarkdown(p);
 assert.match(md,/114 个行业候选/);assert.match(md,/133 个研究目录项目/);assert.match(md,/待负责人填写/);assert.match(md,/没有执行任何第三方工具/);
 assert.throws(()=>C.buildPlan({selection:C.resolveHandoff(input,data),skillDocs:docs,research:Array(4).fill({})}));
});
