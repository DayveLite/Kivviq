# ─────────────────────────────────────────
# Kivviq Setup Script — Windows PowerShell
# Run once to set up the full development environment
# Usage: powershell -ExecutionPolicy Bypass -File scripts/setup.ps1
# ─────────────────────────────────────────

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "================================================" -ForegroundColor Cyan
Write-Host " KIVVIQ — Development Setup" -ForegroundColor Cyan
Write-Host "================================================" -ForegroundColor Cyan
Write-Host ""

# ── Check prerequisites ────────────────────────────

Write-Host "Checking prerequisites..." -ForegroundColor Yellow

# Python
try {
    $pythonVersion = python --version 2>&1
    Write-Host "  OK  $pythonVersion" -ForegroundColor Green
} catch {
    Write-Host "  FAIL  Python not found. Install from https://python.org" -ForegroundColor Red
    exit 1
}

# Node.js
try {
    $nodeVersion = node --version 2>&1
    Write-Host "  OK  Node.js $nodeVersion" -ForegroundColor Green
} catch {
    Write-Host "  FAIL  Node.js not found. Install from https://nodejs.org" -ForegroundColor Red
    exit 1
}

# Docker
try {
    docker --version | Out-Null
    Write-Host "  OK  Docker found" -ForegroundColor Green
} catch {
    Write-Host "  FAIL  Docker not found. Install from https://docker.com" -ForegroundColor Red
    exit 1
}

Write-Host ""

# ── Create .env ────────────────────────────────────

Write-Host "Setting up environment..." -ForegroundColor Yellow

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "  OK  Created .env from .env.example" -ForegroundColor Green
} else {
    Write-Host "  INFO  .env already exists — skipping" -ForegroundColor Gray
}

if (-not (Test-Path "frontend\.env.local")) {
    Copy-Item "frontend\.env.example" "frontend\.env.local"
    Write-Host "  OK  Created frontend\.env.local" -ForegroundColor Green
} else {
    Write-Host "  INFO  frontend\.env.local already exists — skipping" -ForegroundColor Gray
}

Write-Host ""

# ── Python virtual environment ─────────────────────

Write-Host "Setting up Python virtual environment..." -ForegroundColor Yellow

if (-not (Test-Path "venv")) {
    python -m venv venv
    Write-Host "  OK  Created venv\" -ForegroundColor Green
} else {
    Write-Host "  INFO  venv\ already exists — skipping" -ForegroundColor Gray
}

& "venv\Scripts\activate.ps1"
Write-Host "  OK  Activated venv" -ForegroundColor Green

Write-Host ""

# ── Install Python dependencies ────────────────────

Write-Host "Installing Python dependencies..." -ForegroundColor Yellow

pip install --quiet --upgrade pip
pip install --quiet -r backend\requirements.txt
Write-Host "  OK  Backend requirements installed" -ForegroundColor Green

pip install --quiet -e "sdk/[dev]"
Write-Host "  OK  SDK installed in dev mode" -ForegroundColor Green

Write-Host ""

# ── Install Node dependencies ──────────────────────

Write-Host "Installing Node dependencies..." -ForegroundColor Yellow
Set-Location frontend
npm install --silent
Set-Location ..
Write-Host "  OK  Frontend dependencies installed" -ForegroundColor Green

Write-Host ""

# ── Start database ─────────────────────────────────

Write-Host "Starting PostgreSQL..." -ForegroundColor Yellow
docker-compose up -d db

Write-Host "  Waiting for database to be ready..."
Start-Sleep -Seconds 6

# ── Run migrations ─────────────────────────────────

Write-Host ""
Write-Host "Running database migrations..." -ForegroundColor Yellow
Set-Location backend
& "..\venv\Scripts\python.exe" -m alembic upgrade head
Set-Location ..
Write-Host "  OK  Migrations complete" -ForegroundColor Green

Write-Host ""

# ── Verify setup ───────────────────────────────────

Write-Host "Verifying setup..." -ForegroundColor Yellow

python -c "from kivviq import Kivviq, trace; print('  OK  SDK imports work')"

Write-Host ""
Write-Host "================================================" -ForegroundColor Cyan
Write-Host " SETUP COMPLETE" -ForegroundColor Green
Write-Host "================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "To start Kivviq:" -ForegroundColor White
Write-Host "  powershell -File scripts/start.ps1" -ForegroundColor Gray
Write-Host ""
Write-Host "Or manually:" -ForegroundColor White
Write-Host "  Terminal 1: venv\Scripts\activate && cd backend && python main.py" -ForegroundColor Gray
Write-Host "  Terminal 2: cd frontend && npm run dev" -ForegroundColor Gray
Write-Host ""