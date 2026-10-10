# ─────────────────────────────────────────
# Kivviq Start Script — Windows PowerShell
# Usage: powershell -File scripts/start.ps1
# ─────────────────────────────────────────

Write-Host ""
Write-Host "================================================" -ForegroundColor Cyan
Write-Host " KIVVIQ — Starting Services" -ForegroundColor Cyan
Write-Host "================================================" -ForegroundColor Cyan
Write-Host ""

# ── Start database ─────────────────────────────────

Write-Host "Starting PostgreSQL..." -ForegroundColor Yellow
docker-compose up -d db
Start-Sleep -Seconds 5
Write-Host "  OK  PostgreSQL running on port 5432" -ForegroundColor Green

Write-Host ""

# ── Instructions (Windows needs separate terminals) ────

Write-Host "Windows requires separate terminals for each service." -ForegroundColor Yellow
Write-Host ""
Write-Host "Open 2 new PowerShell terminals and run:" -ForegroundColor White
Write-Host ""
Write-Host "  Terminal 1 (Backend):" -ForegroundColor Cyan
Write-Host "    venv\Scripts\activate" -ForegroundColor Gray
Write-Host "    cd backend" -ForegroundColor Gray
Write-Host "    alembic upgrade head" -ForegroundColor Gray
Write-Host "    python main.py" -ForegroundColor Gray
Write-Host ""
Write-Host "  Terminal 2 (Frontend):" -ForegroundColor Cyan
Write-Host "    cd frontend" -ForegroundColor Gray
Write-Host "    npm run dev" -ForegroundColor Gray
Write-Host ""
Write-Host "================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "  API:       http://localhost:8000" -ForegroundColor White
Write-Host "  API Docs:  http://localhost:8000/docs" -ForegroundColor White
Write-Host "  Dashboard: http://localhost:3000" -ForegroundColor White
Write-Host ""