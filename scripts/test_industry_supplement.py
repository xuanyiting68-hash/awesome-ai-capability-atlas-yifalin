"""Contract for the industry supplement: same row format as curated.json, separate from it, no invented numbers."""
from datetime import date
from pathlib import Path
import json
import re
import unittest

DATA = Path(__file__).resolve().parents[1] / "data"
load = lambda name: json.loads((DATA / name).read_text("utf-8"))
CURATED, ROWS, META = load("curated.json"), load("industry_supplement.json"), load("industry_supplement_metadata.json")


class IndustrySupplement(unittest.TestCase):
    def test_same_fields_as_curated_and_no_overlap(self):
        for row in ROWS:
            self.assertEqual(list(row), list(CURATED[0]), row["repo"])
            self.assertEqual(row["url"], "https://github.com/" + row["repo"])
            self.assertEqual(row["id"], "repo:" + row["repo"].lower())
        urls = [r["url"].lower() for r in CURATED + ROWS]
        self.assertEqual(len(urls), len(set(urls)))
        self.assertFalse({r["topic"] for r in ROWS} & {r["topic"] for r in CURATED})

    def test_nothing_is_presented_as_audited_or_scored(self):
        for row in ROWS:
            self.assertEqual((row["verification"], row["safety_review"], row["fork_status"]),
                             ("repository-exists", "not-audited", "check-license-before-fork"))
            self.assertIsNone(row["score"])
            self.assertIn(row["risk"], {"low", "medium", "high"})
            self.assertRegex(row["source"], r"20\d\d-\d\d-\d\d")

    def test_metadata_covers_every_row_and_states_its_basis(self):
        repos = META["repositories"]
        self.assertEqual(set(repos), {r["repo"].lower() for r in ROWS})
        self.assertEqual((META["coverage_count"], META["expected_count"]), (len(ROWS), len(ROWS)))
        taken = date.fromisoformat(META["generated_at_utc"][:10])
        for item in repos.values():
            self.assertEqual(item["last_activity"] is None, item["last_activity_basis"] is None)
            self.assertIsNot(item["archived"], True)
            self.assertTrue(item["last_activity"] or item["github_page_retrieved"])
            for key in ("last_activity", "github_page_retrieved"):
                if item[key]:
                    self.assertTrue(re.fullmatch(r"\d{4}-\d\d-\d\d", item[key]))
                    self.assertLessEqual(date.fromisoformat(item[key]), taken)


if __name__ == "__main__":
    unittest.main()
