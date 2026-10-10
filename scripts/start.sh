#!/bin/bash

# ─────────────────────────────────────────
# Kivviq Start Script — Mac/Linux
# Starts all services in the correct order
# Usage: bash scripts/start.sh
# ─────────────────────────────────────────

echo ""
echo "================================================"
echo " KIVVIQ — Starting Services"
echo "================================================"
echo ""

# ── Start database ─────────────────────────────────

echo "Starting PostgreSQL..."
docker-compose up -d db

echo "Waiting for database..."
sleep 4

# ── Start backend ──────────────────────────────────

echo "Starting backend API..."
source venv/bin/activate
cd backend
alembic upgrade head > /dev/null 2>&1
python main.py &
BACKEND_PID=$!
cd ..

echo "  Backend PID: $BACKEND_PID"
sleep 2

# Verify backend is up
if curl -s http://localhost:8000/health > /dev/null 2>&1; then
    echo "  ✅  Backend running on http://localhost:8000"
else
    echo "  ⚠️   Backend may still be starting..."
fi

# ── Start frontend ─────────────────────────────────

echo ""
echo "Starting frontend dashboard..."
cd frontend
npm run dev &
FRONTEND_PID=$!
cd ..

echo "  Frontend PID: $FRONTEND_PID"

echo ""
echo "================================================"
echo " KIVVIQ IS RUNNING"
echo "================================================"
echo ""
echo "  API:       http://localhost:8000"
echo "  API Docs:  http://localhost:8000/docs"
echo "  Dashboard: http://localhost:3000"
echo ""
echo "Press Ctrl+C to stop all services."
echo ""

# Wait and clean up on exit
cleanup() {
    echo ""
    echo "Stopping services..."
    kill $BACKEND_PID 2>/dev/null
    kill $FRONTEND_PID 2>/dev/null
    echo "Done."
}

trap cleanup EXIT
wait