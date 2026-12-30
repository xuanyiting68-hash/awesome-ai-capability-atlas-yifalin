/* Read-only post-deployment checks. No accounts, third-party components or paid APIs. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const base=process.env.ATLAS_BASE_URL;
if(!base)throw Error('ATLAS_BASE_URL is required');
const errors=[];
// Cloudflare Pages redirects /page.html to /page; GitHub Pages keeps the extension. Both are the same page.
const samePage=url=>url.replace(/\.html$/,'');
(async()=>{
  const browser=await chromium.launch({headless:true,channel:process.env.ATLAS_BROWSER_CHANNEL||undefined});
  try{
    const context=await browser.newContext({viewport:{width:1440,height:1000}});
    // Limit the monitor to the published atlas, including its data files.
    await context.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
    const response=await context.request.get(new URL('deployment.json',base).href);
    assert.equal(response.status(),200,'Deployment manifest must be available');
    const manifest=await response.json();
    assert.match(manifest.source_commit,/^[a-f0-9]{40}$/);
    if(process.env.EXPECTED_COMMIT)assert.equal(manifest.source_commit,process.env.EXPECTED_COMMIT,'Published commit must match the Pages run');
    assert.ok(manifest.catalog_count>=manifest.curated_count&&manifest.catalog_count<=5000);
    assert.equal(manifest.research_briefs_count,30,'All Top 30 need source-linked editorial briefs');
    assert.equal(manifest.research_reviewed_count,0,'No third-party project is reviewed');
    assert.equal(manifest.pilot_contract_cases,24,'Frozen synthetic cases published');
    assert.equal(manifest.pilot_contract_passed,24,'First-party contract runner must match expectations');
    assert.equal(manifest.pilot_upstream_packages_executed,false,'No third-party packages have been run');
    assert.equal(manifest.star_shortlist_count,30,'All 30 source-linked bookmarks required');
    assert.equal(manifest.priority_integration_candidates,8,'Eight research candidates only');
    assert.equal(manifest.fork_approved_count,0,'No forks approved');
    assert.equal(manifest.star_actions_executed_by_atlas,0,'Never claim account changes');
    assert.equal(manifest.recipe_count,6,'Six sourced research recipes required');
    assert.equal(manifest.recipe_curated_tool_count,20,'Twenty unique sourced component candidates required');
    assert.equal(manifest.recipe_verified_integrations,0,'Never claim untested integrated workflows');
    assert.equal(manifest.recipe_demo_count,3,'Exactly three first-party offline demos must run at release');
    assert.equal(manifest.recipe_demo_contract_passed,true,'Frozen demo evidence contract must pass');
    assert.equal(manifest.recipe_demo_upstream_integrations,0,'No third-party recipe integration certified');
    assert.equal(manifest.interactive_demo_count,3);
    assert.equal(manifest.interactive_demo_third_party_integrations,0);
    assert.equal(manifest.mission_studio_enabled,true);
    assert.equal(manifest.mission_studio_curated_candidates,133);
    assert.equal(manifest.mission_studio_source_briefs,30);
    assert.equal(manifest.mission_studio_verified_integrations,0);
    assert.equal(manifest.semantic_studio_enabled,true);
    assert.equal(manifest.semantic_studio_candidate_cap,32);
    assert.equal(manifest.semantic_studio_user_model_consent_required,true);
    assert.equal(manifest.semantic_studio_remote_inference_calls,0);
    assert.equal(manifest.semantic_studio_verified_agent_integrations,0);
    assert.equal(manifest.agent_runtime_local_actual_model_and_graph,true);
    assert.equal(manifest.agent_runtime_published_exhibit_not_live,true);
    assert.equal(manifest.agent_runtime_verified_external_business_actions,0);
    assert.equal(manifest.agent_runtime_published_approved_sample_count,1);
    assert.equal(manifest.agent_runtime_published_denied_sample_count,1);
    assert.match(manifest.interactive_demo_runtime,/client-side first-party/);
    // Without 404.html Cloudflare Pages answers every wrong address with the homepage and status 200.
    for(const wrong of ['no-such-page','industry-atlas/no-such-page.html','data/no-such-file.json'])
      assert.equal((await context.request.get(new URL(wrong,base).href)).status(),404,'Missing address must be a 404: '+wrong);
    const evidenceResponse=await context.request.get(new URL('data/recipe_demo_results.json',base).href);
    assert.equal(evidenceResponse.status(),200,'Recomputed published first-party evidence must exist');
    const demoEvidence=await evidenceResponse.json();
    assert.equal(demoEvidence.all_passed,true);
    assert.equal(demoEvidence.scenarios.leads.eligible_count,3);
    assert.equal(demoEvidence.scenarios.education.abstained_count,1);
    assert.equal(demoEvidence.scenarios.finance.net_bps_sum,'-133.79');
    assert.equal(demoEvidence.verified_3rd_party_integrations,0);
    assert.equal(demoEvidence.real_orders,0);
    assert.equal((await context.request.get(new URL('examples/recipe_demos/run_demo.py',base).href)).status(),200);
    await page.goto(new URL('top30.html?lang=en',base).href);
    await page.waitForFunction(n=>document.querySelectorAll('.item').length===n&&document.querySelector('#count').textContent.includes('Showing'),manifest.research_project_count);
    assert.equal(await page.locator('html').getAttribute('lang'),'en');
    assert.equal((await page.locator('#notices').innerText()).trim(),'','Production data and translations must load');
    await page.check('#briefOnly');
    assert.equal(await page.locator('.item').count(),manifest.research_briefs_count);
    assert.equal(new URL(page.url()).searchParams.get('brief'),'1');
    await page.reload();
    await page.waitForFunction(n=>document.querySelectorAll('.item').length===n,manifest.research_briefs_count);
    await page.click('#reset');
    await page.locator('.compare-button').first().click();assert.equal(await page.locator('#comparePanel').isVisible(),true);
    await page.locator('.favorite-button').first().click();await page.check('#favorites');assert.equal(await page.locator('.item').count(),1);
    await page.click('#reset');await page.selectOption('#domain','金融AI');assert.equal(await page.locator('.item').count(),8);
    await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.evaluate(()=>scrollTo(0,0));await fs.mkdir('test-results',{recursive:true});await page.screenshot({path:'test-results/deployed-mobile.png'});
    // The network must be a published, sourced and accessible experience.
    for(const width of [1440,768,390]){
      await page.setViewportSize({width,height:844});
      await page.goto(new URL('network.html',base).href);
      await page.waitForFunction(n=>document.querySelectorAll('#graph [data-repo]').length===n,manifest.research_project_count);
      assert.equal(await page.locator('#briefCount').innerText(),String(manifest.research_briefs_count));
      assert.equal(await page.locator('#graph .hub').count(),10,'Exactly ten documented business domains');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Network horizontal overflow '+width);
      if(width===390){
        assert.ok(await page.locator('#mobileCards .mobile-card').first().isVisible());
        const card=await page.locator('#mobileCards .mobile-card').first().boundingBox();
        assert.ok(card&&card.y<844,'Mobile capability map first item is buried offscreen');
      }
      await page.evaluate(()=>scrollTo(0,0));
      await page.screenshot({path:'test-results/network-staged-'+width+'.png'});
    }
    await page.check('#linked');
    assert.equal(await page.locator('#directory button').count(),manifest.research_briefs_count);
    await page.reload();await page.waitForFunction(n=>document.querySelectorAll('#directory button').length===n,manifest.research_briefs_count);
    assert.equal(await page.locator('#linked').isChecked(),true);
    await page.uncheck('#linked');
    for(const width of [1440,768,390]){
      await page.setViewportSize({width,height:844});
      await page.goto(new URL('adoption.html',base).href);
      await page.waitForFunction(()=>document.querySelectorAll('#cards .card').length===30);
      assert.equal(await page.locator('#total').innerText(),'30');
      assert.equal(await page.locator('#focus').innerText(),'8');
      assert.equal(await page.locator('#fork').innerText(),'0');
      assert.equal(await page.locator('#done').innerText(),'0');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Star Pack horizontal overflow '+width);
      if(width===390){const card=await page.locator('#cards .card').first().boundingBox();assert.ok(card&&card.y<844,'First mobile Star Pack card should appear in the first screen');}
      assert.equal(await page.locator('.card .flag.hold').count(),30);
      await page.evaluate(()=>scrollTo(0,0));
      await page.screenshot({path:'test-results/adoption-'+width+'.png'});
    }
    await page.selectOption('#priority','P0');
    assert.equal(await page.locator('#cards .card').count(),8);
    await page.selectOption('#priority','all');
    await page.fill('#search','OpenBB');
    assert.equal(await page.locator('#cards .card').count(),1);
    assert.match(await page.locator('.card a.primary').getAttribute('href'),/github.com\/openbq-org\/OpenBB/);
    await page.fill('#search','');
    const pilotResponse=await context.request.get(new URL('data/pilot_lab_results.json',base).href);
    assert.equal(pilotResponse.status(),200);
    const pilot=await pilotResponse.json();
    assert.equal(pilot.total_cases,24);
    assert.equal(pilot.passed_cases,24);
    assert.equal(pilot.evaluates_upstream_packages,false);
    assert.equal(pilot.upstream_code_executed,false);
    assert.equal(pilot.trading_orders_sent,false);
    const fixtureResponse=await context.request.get(new URL('data/pilot_lab_cases.json',base).href);
    const fixtures=await fixtureResponse.json();
    assert.equal(fixtures.cases.length,24);
    assert.deepEqual(new Set(fixtures.cases.map(c=>c.project)),new Set(['graph','document','security']));
    for(const width of [1440,768,390]){
      await page.setViewportSize({width,height:844});
      await page.goto(new URL('pilot-lab.html',base).href);
      await page.waitForFunction(()=>document.querySelectorAll('#records .case').length===24);
      assert.equal(await page.locator('.project').count(),3);
      assert.equal(await page.locator('#upstream').innerText(),'0');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Pilot Lab overflow '+width);
      await page.evaluate(()=>scrollTo(0,0));
      await page.screenshot({path:'test-results/pilot-lab-'+width+'.png'});
    }
    for(const width of [1440,768,390]){
      await page.setViewportSize({width,height:844});
      await page.goto(base);
      await page.waitForSelector('.resource');
      assert.ok(await page.locator('.resource').count()>0,'Homepage must show actual resource cards');
      assert.ok(await page.locator('a[href="./blueprints.html"]').count()>0,'Homepage must link to blueprint hub');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Homepage horizontal overflow at '+width);
      await page.screenshot({path:'test-results/home-'+width+'.png'});
    }
    // Recovered project detail and workflow blueprints must be live, not orphaned source files.
    for(const width of [1440,768,390]){
      await page.setViewportSize({width,height:844});
      await page.goto(new URL('project.html?repo=microsoft%2Fqlib',base).href);
      await page.waitForSelector('#body:not([hidden])');
      assert.match(await page.locator('#title').innerText(),/microsoft\/qlib/i);
      assert.equal(await page.locator('.quality-step').count(),5,'All five evidence tiers must be visible');
      assert.match(await page.locator('.quality-note').innerText(),/不等于|≠/);
      assert.equal(await page.locator('#briefCard').isVisible(),true,'Source-linked brief visible');
      assert.equal(await page.locator('#briefCapabilities li').count(),2,'Grounded claims rendered');
      assert.equal(await page.locator('#briefSteps li').count(),3,'Three proposed test steps rendered');
      assert.equal(await page.locator('#briefSources a').count(),3,'Official README, immutable blob and docs visible');
      assert.match(await page.locator('#briefDisclaimer').innerText(),/Fork HOLD/);
      await page.click('#briefLang');
      assert.equal(new URL(page.url()).searchParams.get('lang'),'en');
      assert.match(await page.locator('#briefAudience').innerText(),/Best for:/);
      assert.match(await page.locator('#briefPilotHeading').innerText(),/NOT executed/);
      await page.click('#briefLang');
      assert.equal(new URL(page.url()).searchParams.has('lang'),false);

      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Project detail horizontal overflow at '+width);
      await page.evaluate(()=>scrollTo(0,0));
      await page.screenshot({path:'test-results/project-'+width+'.png'});
      await page.goto(new URL('blueprints.html',base).href);
      await page.waitForFunction(()=>document.querySelectorAll('#cards .card').length===10);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Blueprint horizontal overflow at '+width);
      await page.screenshot({path:'test-results/blueprints-'+width+'.png'});
    }
    // Recipe Studio: static, sourced, bilingual and browser-local only.
    for(const width of [1440,768,390]){
      await page.setViewportSize({width,height:844});
      await page.goto(new URL('recipes.html?lang=en',base).href);
      await page.waitForFunction(()=>document.querySelectorAll('#cards .card').length===6);
      assert.equal(await page.locator('html').getAttribute('lang'),'en');
      assert.equal(await page.locator('#total').innerText(),'6');
      assert.equal(await page.locator('#projects').innerText(),'20');
      assert.match(await page.locator('#notice').innerText(),/NOT integrated|None of these compositions/i);
      assert.equal(await page.locator('[data-demo]').count(),3,'All three runnable recipe evidence panels are published');
      assert.equal(await page.locator('[data-demo="finance"]').count(),1);
      await page.locator('#cards .card[data-id="finance"] details summary').click();
      assert.match(await page.locator('[data-demo="finance"]').innerText(),/-133.79/);
      const scores=await page.locator('.rubric strong').allTextContents();
      assert.equal(scores.length,6);
      assert.ok(scores.every(s=>Number(s)>0&&Number(s)<100),'No recipe can be certified by evidence-only score');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Recipe horizontal overflow '+width);
      if(width===390){
        const card=await page.locator('#cards .card').first().boundingBox();
        assert.ok(card&&card.y<844,'Mobile first recipe should be visible above fold');
      }
      await page.locator('#cards .card').first().locator('details summary').click();
      assert.ok(await page.locator('#cards .card').first().locator('.steps li').count()>=4);
      assert.match(await page.locator('#cards .card').first().locator('.steps li').first().innerText(),/Check topic and asset permissions/);
      await page.evaluate(()=>scrollTo(0,0));
      await page.screenshot({path:'test-results/recipes-'+width+'.png'});
    }
    await page.selectOption('#scenario','finance');
    assert.equal(await page.locator('#cards .card').count(),1);
    assert.equal(new URL(page.url()).searchParams.get('scenario'),'finance');
    await page.reload();
    await page.waitForFunction(()=>document.querySelectorAll('#cards .card').length===1);
    await page.click('#reset');
    assert.equal(await page.locator('#cards .card').count(),6);
    await page.selectOption('#level','beginner');
    assert.equal(await page.locator('#cards .card').count(),1);
    await page.click('#reset');
    // Existing repository favorites must be shared, but recipe favorites remain separate.
    await page.locator('.save-recipe').first().click();
    await page.check('#savedOnly');
    assert.equal(await page.locator('#cards .card').count(),1);
    assert.equal(await page.locator('#saved').innerText(),'1');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('atlas_recipe_favorites_v1')).length),1);
    await page.uncheck('#savedOnly');
    await page.locator('.save-tool').first().click();
    assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('atlas_favorites_v1')).some(s=>s==='repo:remotion-dev/remotion')));
    await page.click('#language');
    assert.equal(await page.locator('html').getAttribute('lang'),'zh-CN');
    assert.equal(new URL(page.url()).searchParams.has('lang'),false);
    await page.fill('#search','nonexistent---recipe');
    assert.equal(await page.locator('#cards .card').count(),0);
    assert.equal(await page.locator('#empty').isVisible(),true);
    await page.click('#reset');
    assert.equal(await page.locator('#cards .card').count(),6);
    assert.ok(await page.locator('a[href="./recipes.html"]').count()===0,'Recipe page should not link to itself in navbar');
    await page.goto(base);
    assert.ok(await page.locator('a[href="./recipes.html"]').count()>=1,'Home must expose Recipe Studio');
    // Hands-on, no-account browser experience: all scenarios actually recompute locally.
    for(const width of [1440,768,390]){
      await page.setViewportSize({width,height:844});
      await page.goto(new URL('demos.html?scenario=leads',base).href);
      await page.waitForFunction(()=>document.querySelector('#loading').hidden===true);
      assert.equal(await page.locator('#lead-total').innerText(),'8');
      assert.equal(await page.locator('#lead-eligible').innerText(),'3');
      assert.equal(await page.locator('#lead-blocked').innerText(),'5');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Demo horizontal overflow '+width);
      if(width===390){
        const target=await page.locator('#tab-finance').boundingBox();
        assert.ok(target && target.y<844,'Mobile demo navigation buried offscreen');
      }
      await page.screenshot({path:'test-results/interactive-demo-'+width+'.png'});
    }
    await page.locator('input[aria-label="demo-001 记录 1 允许联系"]').uncheck();
    assert.equal(await page.locator('#lead-eligible').innerText(),'2','Disabling synthetic consent must re-run policy');
    assert.equal(await page.locator('#lead-blocked').innerText(),'6');
    await page.click('#reset-leads');
    assert.equal(await page.locator('#lead-eligible').innerText(),'3');
    await page.click('#tab-education');
    assert.equal(new URL(page.url()).searchParams.get('scenario'),'education');
    await page.selectOption('#question','q-04');
    assert.match(await page.locator('#education-answer').innerText(),/证据不足/);
    await page.fill('#candidate','guaranteed employment');
    await page.selectOption('#citation','lesson-01');
    await page.click('#check-candidate');
    assert.match(await page.locator('#candidate-result').innerText(),/未通过/);
    await page.fill('#candidate','five lessons');
    await page.click('#check-candidate');
    assert.match(await page.locator('#candidate-result').innerText(),/原文中确实存在/);
    await page.click('#tab-finance');
    assert.equal(new URL(page.url()).searchParams.get('scenario'),'finance');
    assert.equal(await page.locator('#finance-gross').innerText(),'10.21');
    assert.equal(await page.locator('#finance-net').innerText(),'-133.79');
    await page.locator('#spread').fill('0');
    assert.equal(await page.locator('#finance-cost').innerText(),'10.00');
    assert.equal(await page.locator('#finance-net').innerText(),'-79.79','Less cost must increase net by 54 bps across 9 decisions');
    await page.click('#reset-finance');
    assert.equal(await page.locator('#finance-net').innerText(),'-133.79');
    await page.reload();
    await page.waitForFunction(()=>document.querySelector('#loading').hidden===true);
    assert.equal(await page.locator('#tab-finance').getAttribute('aria-selected'),'true','Deep-link scenario must survive refresh');
    assert.equal(await page.locator('#finance-net').innerText(),'-133.79');
    await page.goto(new URL('recipes.html?scenario=finance',base).href);
    await page.waitForFunction(()=>document.querySelectorAll('#cards .card').length===1);
    assert.match(await page.locator('.hands-on-link').getAttribute('href'),/demos.html\?scenario=finance/);
    await page.goto(base);
    assert.ok(await page.locator('a[href="./demos.html"]').count()>=1,'Homepage must directly link to interactive demos');
    // Real Chrome decision product, driven by all 133 original curated projects.
    for(const width of [1440,768,390]){
      await page.setViewportSize({width,height:850});
      await page.goto(new URL('mission-studio.html',base).href);
      await page.waitForFunction(()=>document.querySelectorAll('#candidates .tool').length===18);
      assert.equal(await page.locator('#match-count').innerText(),'133 个来源匹配');
      assert.equal(await page.locator('#pick-count').innerText(),'3 / 5');
      assert.equal(await page.locator('#workflow .step').count(),4);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Mission Studio horizontal overflow '+width);
      await page.screenshot({path:'test-results/mission-studio-'+width+'.png'});
    }
    // A real user changes their intent; new matching, risk evidence and workflow must follow.
    await page.locator('.example[data-area="finance"]').click();
    assert.equal(await page.locator('#workflow .step').count(),4);
    assert.match(await page.locator('#goal-status').innerText(),/金融与研究/);
    assert.equal(await page.locator('#match-count').innerText(),'133 个来源匹配');
    assert.ok(await page.locator('#candidates .tool').first().locator('.blockers').innerText().then(x=>x.includes('安全与商业许可证')));
    const repo=await page.locator('#candidates .tool').first().getAttribute('data-repo');
    assert.ok(repo.includes('/'));
    assert.equal(await page.locator('#candidates .tool').first().locator('.metric').count(),3);
    await page.locator('.example[data-area="education"]').click();
    assert.match(await page.locator('#goal-status').innerText(),/教育与知识/);
    const before=await page.locator('#pick-count').innerText();
    await page.locator('#candidates .tool').first().locator('button.add-tool').click();
    assert.notEqual(await page.locator('#pick-count').innerText(),before);
    await page.locator('#save-plan').click();
    assert.equal(await page.locator('#saved-count').innerText(),'1');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('atlas_mission_plans_v1'))[0].independent_3rd_party_integration_verified),false);
    await page.reload();
    await page.waitForFunction(()=>document.querySelectorAll('#candidates .tool').length===18);
    assert.equal(await page.locator('#saved-count').innerText(),'1','Local plans should be preserved after reload');
    await page.locator('#saved-plans button').last().click();
    assert.equal(await page.locator('#saved-count').innerText(),'0');
    await page.goto(base);
    assert.ok(await page.locator('a[href="./mission-studio.html"]').count()>=2,'Homepage must prominently link to Mission Studio');
    // New opt-in semantic search. DO NOT auto-download 100MB model in universal smoke.
    for(const width of [1440,768,390]){
      await page.setViewportSize({width,height:850});
      await page.goto(new URL('semantic-studio.html',base).href);
      await page.waitForFunction(()=>document.querySelectorAll('#results .tool').length===18);
      assert.match(await page.locator('#status').innerText(),/规则筛选 133 个来源项目/);
      assert.equal(await page.locator('#neural').isEnabled(),true);
      assert.equal(await page.locator('#cancel').isEnabled(),false);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Semantic UI horizontal overflow '+width);
      await page.screenshot({path:'test-results/semantic-opt-in-'+width+'.png'});
    }
    await page.locator('#goal').fill('金融量化策略样本外成本分析与研究');
    await page.locator('#scenario').selectOption('finance');
    await page.locator('#rule').click();
    assert.match(await page.locator('#status').innerText(),/规则筛选 133 个来源项目/);
    await page.locator('#results .tool').first().locator('button').click();
    assert.equal(await page.locator('#picks .pick').count(),1);
    await page.locator('#handoff').click();
    await page.waitForURL(/\/mission-studio(\.html)?$/);
    await page.waitForFunction(()=>document.querySelectorAll('#candidates .tool').length===18);
    assert.equal(await page.locator('#goal').inputValue(),'金融量化策略样本外成本分析与研究');
    assert.equal(await page.locator('#scenario').inputValue(),'finance');
    assert.ok(await page.locator('#pick-count').innerText().then(t=>t.startsWith('1 / 5')));
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('atlas_semantic_handoff_v1')),null,'One-time handoff must erase source text');
    await page.goto(base);
    assert.ok(await page.locator('a[href="./semantic-studio.html"]').count()>=2,'Atlas homepage should expose real opt-in local semantic AI');
    // Source-linked real execution viewer; never mistake this public static exhibit for live runtime.
    for(const width of [1440,768,390]){
      await page.setViewportSize({width,height:850});
      await page.goto(new URL('runtime-evidence.html',base).href);
      await page.waitForFunction(()=>document.querySelector('#loading').hidden===true);
      assert.equal(await page.locator('#tools .tool').count(),4,'All 4 actual E5 candidates must be visible');
      assert.equal(await page.locator('#tab-approved').getAttribute('aria-selected'),'true');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Runtime evidence horizontal overflow '+width);
      await page.screenshot({path:'test-results/actual-runtime-'+width+'.png'});
    }
    assert.match(await page.locator('#goal').innerText(),/课程材料/);
    assert.ok(await page.locator('#tools .tool').first().locator('a[href="https://github.com/docling-project/docling"]').count()===1);
    await page.click('#tab-denied');
    assert.equal(await page.locator('#tab-denied').getAttribute('aria-selected'),'true');
    assert.match(await page.locator('#page-denied').innerText(),/没有生成报告/);
    assert.match(await page.locator('#denial-details').innerText(),/0 \/ 0/);
    assert.equal(await page.locator('#page-approved').isVisible(),false);
    await page.click('#tab-approved');
    assert.equal(await page.locator('#tools .tool').count(),4);
    const realSample=await context.request.get(new URL('data/agent_runtime_public_case_v20.json',base).href);
    const deniedSample=await context.request.get(new URL('data/agent_runtime_public_denial_v20.json',base).href);
    assert.equal(realSample.status(),200);assert.equal(deniedSample.status(),200);
    const actual=await realSample.json(),rejected=await deniedSample.json();
    assert.equal(actual.real_neural_executed,true);
    assert.equal(actual.selected.length,4);
    assert.equal(actual.scope.outbound_business_actions,0);
    assert.equal(rejected.status,'BLOCK: declined');
    assert.equal(rejected.generated_reports,0);
    await page.goto(base);
    assert.ok(await page.locator('a[href="./runtime-evidence.html"]').count()>=2,'Homepage must expose actual research run evidence');
    // Validate every official-source project dossier, not a hard-coded previous wave.
    const sourceResult=await context.request.get(new URL('data/research_briefs.json',base).href);
    assert.equal(sourceResult.status(),200);
    const sourceData=await sourceResult.json();
    assert.equal(sourceData.entries.length,30,'All 30 briefs in published research bundle');
    for(const item of sourceData.entries){
      await page.goto(new URL('project.html?repo='+encodeURIComponent(item.repo),base).href);
      await page.waitForSelector('#body:not([hidden])');
      assert.equal(await page.locator('#briefCard').isVisible(),true,'Missing dossier for '+item.repo);
      assert.equal(await page.locator('#briefSources a').count(),3,'Source link or Git blob missing for '+item.repo);
      assert.equal(await page.locator('#briefEmpty').isVisible(),false);
      assert.match(await page.locator('#briefDisclaimer').innerText(),/Fork HOLD/);
    }
    // A fabricated repository identifier is rejected instead of receiving an invented profile.
    await page.goto(new URL('project.html?repo=fake%2Fnonexistent',base).href);
    await page.waitForFunction(()=>document.querySelector('#title').textContent==='项目暂不可用');
    assert.equal(await page.locator('#body').isVisible(),false);
    await page.goto(new URL('blueprints.html',base).href);
    await page.waitForFunction(()=>document.querySelectorAll('#cards .card').length===10);
    await page.locator('#domain').selectOption('视频工厂');
    assert.equal(await page.locator('#cards .card').count(),1);
    assert.equal(new URL(page.url()).searchParams.get('domain'),'视频工厂');
    console.log('PASS all 30 source-linked bilingual dossiers, 30-URL link checks, three viewport widths and 10 blueprint domains');
    // Industry atlas: every published page is reachable by clicking from the homepage and opens cleanly.
    assert.ok(manifest.industry_atlas_pages.includes('industry-atlas/task_journey.html'));
    const missing=[];
    page.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=400&&!r.url().endsWith('/favicon.ico'))missing.push(r.status()+' '+r.url())});
    const queue=[base],seen=new Set(queue);
    await page.setViewportSize({width:1440,height:900});
    while(queue.length){
      const url=queue.shift();
      const opened=await page.goto(url,{waitUntil:'load'});
      assert.equal(opened.status(),200,'Broken local link '+url);
      const links=await page.evaluate(()=>[...document.querySelectorAll('a[href]')].map(a=>a.href.split('#')[0]));
      for(const link of links){
        const clean=link.split('?')[0];
        if(clean.startsWith(base)&&clean.endsWith('.html')&&!seen.has(clean)){seen.add(clean);queue.push(clean)}
      }
    }
    // The solution page has no plain link by design: it opens through the one-time handoff exercised below.
    const unreached=manifest.industry_atlas_pages.filter(name=>!seen.has(new URL(name,base).href));
    assert.deepEqual(unreached,['industry-atlas/task_solution.html'],'Atlas pages not reachable from the homepage');
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:844});
      await page.goto(base);
      await page.locator('#newcomer a').click();
      assert.equal(samePage(page.url()),samePage(new URL('industry-atlas/start.html',base).href),'Homepage newcomer entry');
      await page.locator('#openJourney').click();
      await page.waitForSelector('#analyze:enabled');
      await page.locator('#role').fill('律师');
      await page.locator('#task').fill('审核供应商合同，找出与标准条款的差异，并保留人工复核');
      await page.locator('#analyze').click();
      await page.locator('#customize > summary').click();
      await page.waitForSelector('#tools .card');
      await page.locator('#skills details summary').first().click();
      await page.waitForFunction(()=>document.querySelector('#skills pre').textContent.includes('验收指标'));
      await page.locator('#handoff').click();
      await page.waitForSelector('#results .card');
      assert.equal(samePage(page.url()),samePage(new URL('industry-atlas/task_solution.html',base).href),'Task text must never reach the URL');
      assert.match(await page.locator('#method').innerText(),/规则检索/,'Rules are the default, no model download');
      await page.locator('#generate').click();
      await page.waitForSelector('#items li.gate');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'Task plan overflow '+width);
      await page.screenshot({path:'test-results/industry-task-plan-'+width+'.png'});
    }
    assert.deepEqual(missing,[],'No missing page, data or script');
    console.log('PASS '+manifest.industry_atlas_pages.length+' industry atlas pages reachable from the homepage; task-to-plan journey runs on the published files');
    assert.deepEqual(errors,[],'No browser runtime errors');
    console.log('PASS deployed manifest, revision, bilingual data, comparison, bookmarks, filters, mobile width, homepage, zero runtime errors');
    console.log(JSON.stringify(manifest,null,2));
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
