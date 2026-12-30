"use strict";
/* Newcomer guide shared by task_journey.html and task_solution.html: one sentence saying what to do now
 and a ring around the control to use. It never blocks the page and stores only an on/off flag. */
window.AtlasGuide=(()=>{
 const KEY="atlas_guide_off",$=id=>document.getElementById(id);
 let target=null,off=false;
 try{off=localStorage.getItem(KEY)==="1"}catch{}
 function paint(){
  $("guide").hidden=off;$("guideOn").hidden=!off;
  for(const n of document.querySelectorAll(".next"))n.classList.remove("next");
  if(!off&&target)target.classList.add("next");
  $("guideGo").hidden=!target;
 }
 function toggle(value){off=value;try{off?localStorage.setItem(KEY,"1"):localStorage.removeItem(KEY)}catch{}paint();$(off?"guideOn":"guideGo").focus()}
 $("guideOff").addEventListener("click",()=>toggle(true));
 $("guideOn").addEventListener("click",()=>toggle(false));
 $("guideGo").addEventListener("click",()=>{if(!target)return;target.scrollIntoView({block:"center"});target.focus({preventScroll:true})});
 return {
  /* step: 1-3, text: what to do now, node: the control to use (or null). */
  show(step,text,node){
   for(const [i,li] of [...$("steps").children].entries()){li.classList.toggle("past",i+1<step);i+1===step?li.setAttribute("aria-current","step"):li.removeAttribute("aria-current")}
   if($("guideText").textContent!==text)$("guideText").textContent=text;
   target=node||null;paint();
  }
 };
})();
