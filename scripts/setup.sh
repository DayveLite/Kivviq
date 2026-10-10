#!/bin/bash

# ─────────────────────────────────────────
# Kivviq Setup Script — Mac/Linux
# Run once to set up the full development environment
# Usage: bash scripts/setup.sh
# ─────────────────────────────────────────

set -e  # Exit on any error

echo ""
echo "================================================"
echo " KIVVIQ — Development Setup"
echo "================================================"
echo ""

# ── Check prerequisites ────────────────────────────

echo "Checking prerequisites..."

# Python
if ! command -v python3 &> /dev/null; then
    echo "❌  Python 3 not found. Install from https://python.org"
    exit 1
fi
PYTHON_VERSION=$(python3 --version)
echo "  ✅  $PYTHON_VERSION"

# Node.js
if ! command -v node &> /dev/null; then
    echo "❌  Node.js not found. Install from https://nodejs.org"
    exit 1
fi
NODE_VERSION=$(node --version)
echo "  ✅  Node.js $NODE_VERSION"

# Docker
if ! command -v docker &> /dev/null; then
    echo "❌  Docker not found. Install from https://docker.com"
    exit 1
fi
echo "  ✅  Docker found"

# npm
if ! command -v npm &> /dev/null; then
    echo "❌  npm not found."
    exit 1
fi
echo "  ✅  npm found"

echo ""

# ── Create .env ────────────────────────────────────

echo "Setting up environment..."
if [ ! -f ".env" ]; then
    cp .env.example .env
    echo "  ✅  Created .env from .env.example"
else
    echo "  ℹ️   .env already exists — skipping"
fi

# Frontend .env.local
if [ ! -f "frontend/.env.local" ]; then
    cp frontend/.env.example frontend/.env.local
    echo "  ✅  Created frontend/.env.local"
else
    echo "  ℹ️   frontend/.env.local already exists — skipping"
fi

echo ""

# ── Python virtual environment ─────────────────────

echo "Setting up Python virtual environment..."
if [ ! -d "venv" ]; then
    python3 -m venv venv
    echo "  ✅  Created venv/"
else
    echo "  ℹ️   venv/ already exists — skipping"
fi

source venv/bin/activate
echo "  ✅  Activated venv"

echo ""

# ── Install Python dependencies ────────────────────

echo "Installing Python dependencies..."
pip install --quiet --upgrade pip
pip install --quiet -r backend/requirements.txt
echo "  ✅  Backend requirements installed"

pip install --quiet -e "sdk/[dev]"
echo "  ✅  SDK installed in dev mode"

echo ""

# ── Install Node dependencies ──────────────────────

echo "Installing Node dependencies..."
cd frontend && npm install --silent && cd ..
echo "  ✅  Frontend dependencies installed"

echo ""

# ── Start database ─────────────────────────────────

echo "Starting PostgreSQL..."
docker-compose up -d db

echo "  Waiting for database to be ready..."
sleep 5

# ── Run migrations ─────────────────────────────────

echo ""
echo "Running database migrations..."
cd backend
source ../venv/bin/activate
alembic upgrade head
cd ..
echo "  ✅  Migrations complete"

echo ""

# ── Verify setup ───────────────────────────────────

echo "Verifying setup..."
python3 -c "from kivviq import Kivviq, trace; print('  ✅  SDK imports work')"
cd frontend && npm run build --silent && echo "  ✅  Frontend builds successfully" && cd ..

echo ""
echo "================================================"
echo " SETUP COMPLETE"
echo "================================================"
echo ""
echo "To start Kivviq:"
echo "  bash scripts/start.sh"
echo ""
echo "Or manually:"
echo "  Terminal 1: source venv/bin/activate && cd backend && python main.py"
echo "  Terminal 2: cd frontend && npm run dev"
echo ""