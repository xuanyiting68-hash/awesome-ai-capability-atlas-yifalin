/* Keep-on-this-device contract: explicit write, whitelist, screening, expiry, gate-safe restore. */
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const C=require("./task_journey_core.js"),K=require("./task_saved.js"),read=f=>fs.readFileSync(path.join(__dirname,f),"utf8");
const data=JSON.parse(read("advisor_v16_data.json")),docs=Object.fromEntries(C.SKILL_TEMPLATES.map(s=>[s.id,C.parseSkill(read("skills/"+s.id+"/SKILL.md"))]));
const store=()=>{const m=new Map();return {m,getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
const NOW=1_800_000_000_000,task={role:"律师",task:"审核供应商合同并保留人工复核",sectorId:"s21",domainId:"s21-d01",intent:"documents",toolIds:["t001"],skillIds:["contract-review-draft"],workflowId:"s21-documents"};
const research=[{repo:"docling-project/docling",url:"https://github.com/docling-project/docling",license:"MIT",blockers:[],method:"规则检索"}];
const plan=()=>C.buildPlan({selection:C.resolveHandoff(task,data),research,skillDocs:docs});
const edit=(s,f)=>{const p=JSON.parse(s.m.get(K.KEY));f(p);s.m.set(K.KEY,JSON.stringify(p))};

test("progress and targets survive a round trip; unknown fields never reach storage",()=>{
 const s=store(),p=plan();assert.equal(K.read(s,NOW),null);
 C.setItem(p,0,"done");C.setItem(p,1,"approved");C.setCriterion(p,"c1",{target:"不低于人工"});C.setCriterion(p,"c1",{met:true});
 K.write(s,{task:{...task,note:"私人笔记"},plan:p},NOW);assert.ok(!s.m.get(K.KEY).includes("私人笔记"));
 const saved=K.read(s,NOW+1000),q=K.apply(plan(),saved);
 assert.deepEqual(q.items.map(x=>x.state),p.items.map(x=>x.state));assert.deepEqual(q.criteria,p.criteria);
 assert.deepEqual(saved.task,task);assert.deepEqual(saved.research,[{repo:research[0].repo,method:"规则检索"}]);
});
test("private data in a task or a target is refused and the earlier entry stays",()=>{
 const s=store(),p=plan(),id=K.write(s,{task,plan:p},NOW),before=s.m.get(K.KEY);
 C.setCriterion(p,"c1",{target:"结果发给 zhang@example.com"});
 assert.throws(()=>K.write(s,{id,task,plan:p},NOW),/邮箱/);assert.equal(s.m.get(K.KEY),before);
 assert.throws(()=>K.write(store(),{task:{...task,task:"联系 13812345678 确认合同"},plan:plan()},NOW),/敏感/);
});
test("a plan cleared or replaced elsewhere is not written back or removed",()=>{
 const s=store(),id=K.write(s,{task,plan:plan()},NOW);K.clear(s,id);
 assert.equal(K.write(s,{id,task,plan:plan()},NOW),null);assert.equal(s.m.size,0);
 const other=K.write(s,{task,plan:plan()},NOW);assert.equal(K.write(s,{id,task,plan:plan()},NOW),null);
 K.clear(s,id);assert.equal(K.read(s,NOW).id,other);K.clear(s);assert.equal(s.m.size,0);
});
test("30 days without an update deletes the entry on the next read",()=>{
 const s=store();K.write(s,{task,plan:plan()},NOW);assert.ok(K.read(s,NOW+K.TTL));
 assert.equal(K.read(s,NOW+K.TTL+1),null);assert.equal(s.m.size,0);
});
test("edited entries cannot skip a review or smuggle fields",()=>{
 for(const f of [p=>{p.items=p.items.map(()=>"approved")},p=>{p.items[2]="approved"},p=>{p.items.pop()}]){
  const s=store();K.write(s,{task,plan:plan()},NOW);edit(s,f);assert.throws(()=>K.apply(plan(),K.read(s,NOW)))}
 const all=store(),done=plan();done.items.forEach((x,i)=>{if(i<done.items.length-1)C.setItem(done,i,x.kind==="gate"?"approved":"done")});
 K.write(all,{task,plan:done},NOW);edit(all,p=>{p.items[p.items.length-1]="approved"});assert.throws(()=>K.apply(plan(),K.read(all,NOW)),/验收条件/);
 for(const f of [p=>{p.note="x"},p=>{p.task.note="x"},p=>{p.task.toolIds=["<b>"]},p=>{p.research=[{repo:"a/b",method:"x"}]},p=>{p.saved=NOW*2},p=>{p.criteria[0].target=1}]){
  const s=store();K.write(s,{task,plan:plan()},NOW);edit(s,f);assert.throws(()=>K.read(s,NOW))}
 const s=store();s.m.set(K.KEY,"{");assert.throws(()=>K.read(s,NOW));
});
