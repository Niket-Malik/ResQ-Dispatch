#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
.venv/bin/python cpp-engine/tests/test_engine.py
.venv/bin/python -m pytest tests/backend -q
npm --prefix frontend run test:unit
npm --prefix frontend run build
printf '\nAutomated engine/backend/frontend-unit/build checks passed. Browser workflows and Ubuntu portability require their own verification.\n'

