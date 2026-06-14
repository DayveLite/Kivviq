# Development Setup

Complete guide for setting up Kivviq for local development.

---

## Prerequisites

| Tool | Version | Check |
|------|---------|-------|
| Python | 3.9+ | `python --version` |
| Node.js | 18+ | `node --version` |
| npm | 9+ | `npm --version` |
| Docker Desktop | Latest | `docker --version` |
| Git | Latest | `git --version` |

---

## Initial Setup

### 1. Clone the repository

```bash
git clone https://github.com/yourusername/kivviq.git
cd kivviq
```

### 2. Create environment file

```bash
cp .env.example .env
```

The default `.env` values work for local development.
No changes needed to get started.

### 3. Create Python virtual environment

```bash
# From kivviq/ root
python -m venv venv

# Activate (Mac/Linux)
source venv/bin/activate

# Activate (Windows)
venv\Scripts\activate
```

**Important:** Always activate the venv before running
any Python commands. Every new terminal session requires
reactivation.

How to verify venv is active:
```bash
# Look for (venv) at the start of your prompt
(venv) user@machine kivviq %

# Or check which python is used
which python
# Should show: kivviq/venv/bin/python
```

---

## Database Setup

### Start PostgreSQL

```bash
docker-compose up -d
```

### Verify it is running

```bash
docker ps | grep postgres
# Should show: kivviq-postgres  Up
```

### Run migrations

```bash
cd backend
alembic upgrade head
```

### Verify tables exist

```bash
# Mac/Linux
psql -h localhost -U kivviq_user -d kivviq -c "\dt"

# Should show:
#  Schema |  Name  | Type
# --------+--------+------
#  public | events | table
#  public | runs   | table
```

---

## Backend Setup

```bash
cd backend
pip install -r requirements.txt
python main.py
```

**Verify:**

```bash
# Mac/Linux
curl http://localhost:8000/health

# Windows PowerShell
Invoke-WebRequest -Uri "http://localhost:8000/health" | Select-Object -ExpandProperty Content
```

Expected: `{"status":"healthy","service":"kivviq-api","version":"0.1.0"}`

**Swagger docs:** http://localhost:8000/docs

---

## Frontend Setup

```bash
cd frontend
npm install

# Create local env file
cp .env.example .env.local

npm run dev
```

**Verify:** Open http://localhost:3000

---

## SDK Setup

```bash
# From root with venv active
pip install -e sdk/

# With OpenAI support
pip install -e "sdk/[dev]"
```

**Verify:**
```bash
python -c "from kivviq import Kivviq, trace; print('SDK works')"
```

---

## Running Tests

### Backend tests

```bash
cd backend
pytest tests/ -v
```

### SDK tests

```bash
cd sdk
pytest tests/ -v
```

### Frontend build check

```bash
cd frontend
npm run build
```

---

## Daily Development Workflow

```bash
# Terminal 1: Database (if not already running)
docker-compose up -d

# Terminal 2: Backend
source venv/bin/activate  # or venv\Scripts\activate on Windows
cd backend && python main.py

# Terminal 3: Frontend
cd frontend && npm run dev

# Terminal 4: Your work
source venv/bin/activate
# Edit files, run SDK examples, run tests
```

---

## Common Issues

### Port already in use

```bash
# Backend port 8000
# Mac/Linux
lsof -ti:8000 | xargs kill

# Windows PowerShell
Get-NetTCPConnection -LocalPort 8000 | Stop-Process -Id {$_.OwningProcess}
```

```bash
# Frontend port 3000
# Mac/Linux
lsof -ti:3000 | xargs kill

# Windows PowerShell
Get-NetTCPConnection -LocalPort 3000 | Stop-Process -Id {$_.OwningProcess}
```

### PostgreSQL connection refused

```bash
# Check if Docker is running
docker ps

# Restart PostgreSQL
docker-compose down
docker-compose up -d
```

### ModuleNotFoundError (Python)

```bash
# Venv not activated
source venv/bin/activate  # Mac/Linux
venv\Scripts\activate     # Windows

# Or SDK not installed
pip install -e sdk/
```

### npm run dev fails

```bash
# Dependencies not installed
cd frontend
npm install
```