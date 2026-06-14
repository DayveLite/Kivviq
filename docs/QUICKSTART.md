# Quick Start

Get Kivviq running in under 5 minutes.

---

## Prerequisites

- Python 3.9+
- Node.js 18+
- Docker Desktop

---

## Step 1: Clone and set up

```bash
git clone https://github.com/yourusername/kivviq.git
cd kivviq

# Copy environment file
cp .env.example .env

# Create Python virtual environment
python -m venv venv

# Activate (Mac/Linux)
source venv/bin/activate

# Activate (Windows)
venv\Scripts\activate
```

---

## Step 2: Start the database

```bash
docker-compose up -d
```

Verify it is running:

```bash
docker ps | grep postgres
# Should show: kivviq-postgres  Up
```

---

## Step 3: Start the backend

```bash
cd backend
pip install -r requirements.txt
alembic upgrade head
python main.py
```

Verify it is running:

```bash
# Mac/Linux
curl http://localhost:8000/health

# Windows PowerShell
Invoke-WebRequest -Uri "http://localhost:8000/health" | Select-Object -ExpandProperty Content
```

Expected:
```json
{"status": "healthy", "service": "kivviq-api", "version": "0.1.0"}
```

---

## Step 4: Start the dashboard

```bash
cd frontend
npm install
npm run dev
```

Open: http://localhost:3000

---

## Step 5: Install the SDK

```bash
# From root directory with venv active
pip install -e sdk/
```

---

## Step 6: Run your first trace

Create a file `test_agent.py`:

```python
import os
from kivviq import Kivviq

kivviq = Kivviq(
    api_key=os.getenv("KIVVIQ_API_KEY", "kvq_test_123456"),
    backend_url="http://localhost:8000"
)

@kivviq.trace
def my_first_agent():
    return "Hello from Kivviq!"

result = my_first_agent()
print(f"Result: {result}")
print("Open http://localhost:3000 to see the trace.")
```

Run it:

```bash
python test_agent.py
```

---

## Step 7: See the trace

Open http://localhost:3000/runs

You should see your first run. Click it to see the timeline.

---

## Next Steps

- [SDK Reference](SDK.md) — learn all SDK features
- [API Reference](API.md) — REST API documentation
- [Architecture](ARCHITECTURE.md) — understand how it works