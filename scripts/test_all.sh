#!/bin/bash

# ─────────────────────────────────────────
# Kivviq — Run All Tests
# Usage: bash scripts/test_all.sh
# ─────────────────────────────────────────

set -e

echo ""
echo "================================================"
echo " KIVVIQ — Running All Tests"
echo "================================================"
echo ""

PASS=0
FAIL=0

run_suite() {
    local name=$1
    local cmd=$2
    local dir=$3

    echo "── $name ──────────────────────────────────────"
    if (cd "$dir" && eval "$cmd" > /tmp/kivviq_test_out.txt 2>&1); then
        echo "  ✅  PASSED"
        PASS=$((PASS + 1))
    else
        echo "  ❌  FAILED"
        cat /tmp/kivviq_test_out.txt
        FAIL=$((FAIL + 1))
    fi
    echo ""
}

# Activate venv
source venv/bin/activate

# Backend tests
run_suite "Backend Tests" "pytest tests/ -v --tb=short -q" "backend"

# SDK tests
run_suite "SDK Tests" "pytest tests/ -v --tb=short -q" "sdk"

# Frontend tests
run_suite "Frontend Tests" "npm test -- --watchAll=false" "frontend"

# Frontend build
run_suite "Frontend Build" "npm run build" "frontend"

# Summary
echo "================================================"
echo " RESULTS"
echo "================================================"
echo ""
echo "  Passed: $PASS"
echo "  Failed: $FAIL"
echo ""

if [ $FAIL -eq 0 ]; then
    echo "  ✅  ALL TEST SUITES PASSED"
    echo ""
    exit 0
else
    echo "  ❌  $FAIL SUITE(S) FAILED"
    echo ""
    exit 1
fi