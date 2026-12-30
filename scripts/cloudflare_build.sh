#!/bin/sh
# Build command for Cloudflare Pages (output directory: _site).
# Same gates as .github/workflows/pages.yml: a failing check stops the deployment.
set -eu
cd "$(dirname "$0")/.."
python scripts/check_site.py
python -m unittest discover -s scripts -p 'test_*.py'
python scripts/build_site.py
