/* Optional "keep on this device": one plan in localStorage, written only after the user asks for it.
 Pure logic with an injected storage; shared by both journey pages and test_task_saved.cjs. */
(function(root,factory){
 if(typeof module==="object"&&module.exports)module.exports=factory(require("./task_journey_core.js"));
 else root.AtlasSavedPlan=factory(root.AtlasTaskJourney);
})(typeof window!=="undefined"?window:this,function(C){
"use strict";
const KEY="atlas_saved_plan_v1",TTL=30*24*60*60*1000,METHODS=["规则检索","本地 E5 语义重排"];
const FIELDS=["version","id","saved","task","research","items","criteria"];
const TASK=["role","task","sectorId","domainId","intent","toolIds","skillIds","workflowId"];
/* The handoff contract already whitelists fields, checks lengths and ids, and screens for private data. */
function checkTask(input,now){
 let raw;C.writeHandoff({setItem:(_,v)=>{raw=v}},"solution",input,now);
 const p=JSON.parse(raw);return Object.fromEntries(TASK.map(k=>[k,p[k]]));
}
function check(p,now){
 if(!p||typeof p!=="object"||Array.isArray(p)||Object.keys(p).length!==FIELDS.length||!FIELDS.every(k=>k in p)||p.version!==1)throw Error("保存的内容无效");
 if(typeof p.id!=="string"||!/^[a-z0-9]{6,40}$/.test(p.id)||!Number.isFinite(p.saved)||p.saved>now+C.LIMITS.skewMs)throw Error("保存的内容无效");
 if(!p.task||typeof p.task!=="object"||Object.keys(p.task).length!==TASK.length||!TASK.every(k=>k in p.task)||!Array.isArray(p.task.toolIds)||!Array.isArray(p.task.skillIds))throw Error("保存的内容无效");
 checkTask(p.task,now);
 if(!Array.isArray(p.research)||p.research.length>C.LIMITS.research||!p.research.every(r=>r&&typeof r.repo==="string"&&r.repo.length<=140&&METHODS.includes(r.method)))throw Error("保存的研究项目无效");
 if(!Array.isArray(p.items)||p.items.length>40||!p.items.every(s=>["pending","done","approved","rejected"].includes(s)))throw Error("保存的进度无效");
 if(!Array.isArray(p.criteria)||p.criteria.length>40||!p.criteria.every(c=>c&&typeof c.target==="string"&&c.target.length<=80&&typeof c.met==="boolean"))throw Error("保存的验收条件无效");
 for(const c of p.criteria){const s=C.screenSensitive(c.target);if(!s.clean)throw Error("目标值含疑似"+s.kinds.join("、"))}
 return p;
}
const idOf=storage=>{try{return JSON.parse(storage.getItem(KEY))?.id}catch{return undefined}};
/* With an id, only that entry is removed; a newer plan kept from another tab stays. */
function clear(storage,id=null){if(id===null||idOf(storage)===id)storage.removeItem(KEY)}
/* Returns null when nothing is kept. Entries untouched for 30 days are deleted here. Damaged ones throw. */
function read(storage,now=Date.now()){
 const raw=storage.getItem(KEY);if(raw===null)return null;
 if(raw.length>20000)throw Error("保存的内容无效");
 let p;try{p=JSON.parse(raw)}catch{throw Error("保存的内容无效")}
 if(p&&Number.isFinite(p.saved)&&now-p.saved>TTL){clear(storage);return null}
 return check(p,now);
}
/* id=null starts keeping this plan, replacing any earlier one. With an id it only updates that same
 entry, so a plan cleared or replaced in another tab is not written back: then null is returned. */
function write(storage,{id=null,task,plan},now=Date.now()){
 if(id!==null&&idOf(storage)!==id)return null;
 const p={version:1,id:id||now.toString(36)+Math.random().toString(36).slice(2,10).padEnd(8,"0"),saved:now,task:checkTask(task,now),
  research:plan.researchProjects.map(r=>({repo:r.repo,method:r.method})),items:plan.items.map(x=>x.state),criteria:plan.criteria.map(c=>({target:c.target,met:c.met}))};
 check(p,now);storage.setItem(KEY,JSON.stringify(p));return p.id;
}
/* Replays progress through the normal gate rules, so an edited entry cannot skip a human review. */
function apply(plan,saved){
 if(saved.items.length!==plan.items.length||saved.criteria.length!==plan.criteria.length)throw Error("目录已更新，和保存时不一致");
 saved.criteria.forEach((c,i)=>{const id=plan.criteria[i].id;C.setCriterion(plan,id,{target:c.target});C.setCriterion(plan,id,{met:c.met})});
 saved.items.forEach((state,i)=>{if(state!=="pending")C.setItem(plan,i,state)});
 return plan;
}
return {KEY,TTL,read,write,clear,apply};
});
