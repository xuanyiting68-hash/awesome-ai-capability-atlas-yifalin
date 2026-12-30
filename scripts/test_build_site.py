import json
import tempfile
import unittest
from pathlib import Path
from scripts.build_site import build, ROOT

class PublishBoundaryTests(unittest.TestCase):
    def test_only_public_assets_are_published_with_manifest(self):
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory) / 'site'
            manifest = build(destination, commit='a' * 40)
            self.assertEqual(set(p.name for p in destination.iterdir()),
                             {'index.html', '404.html', 'top30.html', 'project.html', 'blueprints.html', 'network.html', 'adoption.html', 'pilot-lab.html', 'recipes.html', 'demos.html', 'mission-studio.html', 'mission-engine.js', 'semantic-studio.html', 'semantic-core.js', 'semantic-worker.js', 'runtime-evidence.html', 'data', 'docs', 'examples', 'industry-atlas', 'LICENSE', 'README.md', 'deployment.json'})
            self.assertEqual(json.loads((destination / 'deployment.json').read_text()), manifest)
            self.assertEqual(manifest['source_commit'], 'a' * 40)
            self.assertEqual(manifest['catalog_count'], 5000)
            self.assertEqual(manifest['research_project_count'], 30)
            self.assertEqual(manifest['blueprint_count'], 10)
            self.assertEqual(manifest['research_briefs_count'],30)
            self.assertEqual(manifest['research_reviewed_count'],0)
            self.assertEqual(manifest['recipe_count'],6)
            self.assertEqual(manifest['recipe_curated_tool_count'],20)
            self.assertEqual(manifest['recipe_verified_integrations'],0)
            self.assertEqual(manifest['recipe_demo_count'],3)
            self.assertIs(manifest['recipe_demo_contract_passed'],True)
            self.assertEqual(manifest['recipe_demo_upstream_integrations'],0)
            self.assertEqual(manifest['interactive_demo_count'],3)
            self.assertEqual(manifest['interactive_demo_third_party_integrations'],0)
            self.assertTrue(manifest['mission_studio_enabled'])
            self.assertEqual(manifest['mission_studio_curated_candidates'],133)
            self.assertEqual(manifest['mission_studio_source_briefs'],30)
            self.assertEqual(manifest['mission_studio_verified_integrations'],0)
            self.assertIn('browser-local',manifest['mission_studio_runtime'])
            self.assertTrue((destination/'mission-studio.html').is_file())
            self.assertTrue(manifest['semantic_studio_enabled'])
            self.assertEqual(manifest['semantic_studio_candidate_cap'],32)
            self.assertTrue(manifest['semantic_studio_user_model_consent_required'])
            self.assertEqual(manifest['semantic_studio_remote_inference_calls'],0)
            self.assertEqual(manifest['semantic_studio_verified_agent_integrations'],0)
            self.assertTrue((destination/'semantic-studio.html').is_file())
            self.assertTrue((destination/'semantic-core.js').is_file())
            self.assertTrue((destination/'semantic-worker.js').is_file())
            self.assertTrue((destination/'runtime-evidence.html').is_file())
            self.assertTrue(manifest['agent_runtime_local_actual_model_and_graph'])
            self.assertTrue(manifest['agent_runtime_published_exhibit_not_live'])
            self.assertEqual(manifest['agent_runtime_verified_external_business_actions'],0)
            self.assertEqual(manifest['agent_runtime_published_approved_sample_count'],1)
            self.assertEqual(manifest['agent_runtime_published_denied_sample_count'],1)
            case=json.loads((destination/'data/agent_runtime_public_case_v20.json').read_text('utf-8'))
            denied=json.loads((destination/'data/agent_runtime_public_denial_v20.json').read_text('utf-8'))
            self.assertEqual(len(case['selected']),4)
            self.assertEqual(denied['generated_reports'],0)
            self.assertTrue((destination/'mission-engine.js').is_file())
            self.assertIn('client-side',manifest['interactive_demo_runtime'])
            self.assertTrue((destination/'demos.html').is_file())
            self.assertIn('立即进入 AI 体验中心',(destination/'index.html').read_text('utf-8'))
            demo=json.loads((destination/'data/recipe_demo_results.json').read_text('utf-8'))
            self.assertEqual(set(demo['scenarios']),{'leads','education','finance'})
            self.assertEqual(demo['scenarios']['finance']['net_bps_sum'],'-133.79')
            self.assertTrue((destination/'examples/recipe_demos/run_demo.py').is_file())
            self.assertTrue((destination/'examples/consent_lead_triage/synthetic_leads.json').is_file())
            self.assertTrue((destination / 'data/capability_recipes.json').is_file())
            self.assertTrue((destination / 'recipes.html').is_file())
            self.assertEqual(manifest['star_shortlist_count'],30)
            self.assertEqual(manifest['pilot_contract_cases'],24)
            self.assertEqual(manifest['pilot_contract_passed'],24)
            self.assertIs(manifest['pilot_upstream_packages_executed'],False)
            result=json.loads((destination/'data/pilot_lab_results.json').read_text('utf-8'))
            self.assertTrue(result['all_expected_met'])
            self.assertFalse(result['upstream_code_executed'])
            self.assertEqual(len(result['cases']),24)
            self.assertEqual(manifest['priority_integration_candidates'],8)
            self.assertEqual(manifest['fork_approved_count'],0)
            self.assertEqual(manifest['star_actions_executed_by_atlas'],0)
            self.assertTrue((destination / 'data/adoption_plan.json').is_file())
            self.assertTrue((destination / 'data/research_briefs.json').is_file())
            self.assertTrue((destination / 'data/business_use_cases.json').is_file())
            self.assertIn('project.html', (destination / 'top30.html').read_text())
            self.assertIn('blueprints.html', (destination / 'index.html').read_text())
            self.assertIn('network.html', (destination / 'index.html').read_text())
            self.assertIn('adoption.html', (destination / 'index.html').read_text())
            self.assertIn('pilot-lab.html', (destination / 'index.html').read_text())
            self.assertIn('data/top30_evaluation.csv', (destination / 'network.html').read_text())

    def test_industry_atlas_publishes_pages_and_runtime_data_only(self):
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory) / 'site'
            manifest = build(destination, commit='a' * 40)
            atlas = destination / 'industry-atlas'
            files = {p.relative_to(atlas).as_posix() for p in atlas.rglob('*') if p.is_file()}
            pages = {p.name for p in (ROOT / 'industry-atlas').glob('*.html') if not p.name.endswith('_template.html')}
            skills = {p.relative_to(ROOT / 'industry-atlas').as_posix() for p in (ROOT / 'industry-atlas').glob('skills/*/SKILL.md')}
            self.assertEqual(files, pages | skills | {'task_journey.css', 'task_guide.js', 'task_saved.js', 'task_journey_core.js', 'task_journey_ui.js',
                             'task_solution_ui.js', 'advisor_v16_data.json', 'discovery_seed.json',
                             'news.css', 'news.js', 'news_data.json'})
            self.assertEqual(set(manifest['industry_atlas_pages']), {'industry-atlas/' + p for p in pages})
            self.assertEqual(manifest['industry_atlas_skill_templates'], 14)
            for name in files:
                self.assertEqual((atlas / name).read_bytes(), (ROOT / 'industry-atlas' / name).read_bytes(), name)

    def test_unpublished_atlas_reference_preserves_previous_site(self):
        breaks = {
            'start.html': lambda t: t + '<a href="advisor_v17_template.html">x</a>',
            'task_solution_ui.js': lambda t: t.replace('../data/curated.json', '../data/absent.json'),
            'task_journey.html': lambda t: t.replace('src="task_journey_ui.js"', 'src="absent.js"'),
        }
        for name, change in breaks.items():
            with self.subTest(name), tempfile.TemporaryDirectory() as directory:
                source = Path(directory) / 'source'
                build(source, commit='a' * 40)
                target = Path(directory) / 'previous'
                target.mkdir()
                (target / 'marker').write_text('keep last good')
                path = source / 'industry-atlas' / name
                before = path.read_text('utf-8')
                self.assertNotEqual(before, change(before))
                path.write_text(change(before), encoding='utf-8')
                with self.assertRaisesRegex(ValueError, 'refers to unpublished'):
                    build(target, source=source, commit='b' * 40)
                self.assertEqual((target / 'marker').read_text(), 'keep last good')

    def test_missing_atlas_page_preserves_previous_site(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / 'source'
            build(source, commit='a' * 40)
            target = Path(directory) / 'previous'
            target.mkdir()
            (target / 'marker').write_text('keep last good')
            (source / 'industry-atlas/task_solution.html').unlink()
            with self.assertRaisesRegex(ValueError, 'Missing site asset'):
                build(target, source=source, commit='b' * 40)
            self.assertEqual((target / 'marker').read_text(), 'keep last good')

    def test_pilot_failed_expectation_cannot_replace_previous_site(self):
        with tempfile.TemporaryDirectory() as directory:
            source=Path(directory)/'source'
            build(source,commit='a'*40)
            old=Path(directory)/'old'
            old.mkdir()
            (old/'marker').write_text('keep previous')
            path=source/'data/pilot_lab_cases.json'
            payload=json.loads(path.read_text('utf-8'))
            payload['cases'][0]['expected']='BLOCK'
            path.write_text(json.dumps(payload))
            with self.assertRaisesRegex(ValueError,'not reproducible'):
                build(old,source=source,commit='b'*40)
            self.assertEqual((old/'marker').read_text(),'keep previous')

    def test_forged_fork_clearance_preserves_previous_site(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / 'source'
            build(source, commit='a' * 40)
            target = Path(directory) / 'previous'
            target.mkdir()
            (target / 'marker').write_text('keep last good')
            path = source / 'data/adoption_plan.json'
            payload = json.loads(path.read_text('utf-8'))
            payload['items'][0]['fork'] = 'APPROVED'
            path.write_text(json.dumps(payload))
            with self.assertRaisesRegex(ValueError,'promotion'):
                build(target,source=source,commit='b'*40)
            self.assertEqual((target / 'marker').read_text(), 'keep last good')

    def test_forged_research_tier_preserves_previous_site(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / 'source'
            build(source,commit='a'*40)
            target = Path(directory) / 'previous'
            target.mkdir()
            (target / 'marker').write_text('keep last good')
            evidence = source / 'data/research_briefs.json'
            doc = json.loads(evidence.read_text())
            doc['entries'][0]['tier'] = 'Production Candidate'
            evidence.write_text(json.dumps(doc))
            with self.assertRaisesRegex(ValueError,'promotion'):
                build(target,source=source,commit='b'*40)
            self.assertEqual((target / 'marker').read_text(), 'keep last good')

    def test_refuses_repository_or_parent_as_destination(self):
        for destination in (ROOT, ROOT.parent):
            with self.assertRaises(ValueError):
                build(destination)

    def test_stale_evidence_preserves_previous_site(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / 'source'
            build(source, commit='a' * 40)
            # package.json is build input but is deliberately excluded from public output.
            (source / 'package.json').write_text('{"version":"test"}')
            destination = Path(directory) / 'previous'
            destination.mkdir()
            (destination / 'marker').write_text('last good build')
            evidence_path = source / 'data/top30_evidence.json'
            evidence = json.loads(evidence_path.read_text())
            evidence['generated_from_snapshot_utc'] = 'invalid'
            evidence_path.write_text(json.dumps(evidence))
            with self.assertRaises(ValueError):
                build(destination, source=source, commit='b' * 40)
            self.assertEqual((destination / 'marker').read_text(), 'last good build')

if __name__ == '__main__':
    unittest.main()
