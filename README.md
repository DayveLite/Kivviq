# Kivviq

**Execution observability for AI agents.**

Kivviq answers one question:

> What happened inside my AI agent?

---

## What is Kivviq?

Developers building AI agents have no visibility into what happens
during execution. They debug manually, cannot trace failures, and
cannot replay runs.

Kivviq solves this with a lightweight SDK that automatically captures
every step of your agent's execution and displays it in a clean
timeline dashboard.

---

## Quick Start

### 1. Install the SDK

```bash
pip install kivviq
```

### 2. Instrument your agent

```python
from kivviq import Kivviq

kivviq = Kivviq(api_key="your-api-key")

@kivviq.trace
def my_agent():
    response = openai_client.chat.completions.create(
        model="gpt-4",
        messages=[{"role": "user", "content": "Hello"}]
    )
    return response

my_agent()
```

### 3. Open the dashboard
http://localhost:3000

---

## Architecture
Python Agent
↓
Kivviq SDK  (pip install kivviq)
↓
Backend API  (FastAPI + PostgreSQL)
↓
Dashboard  (Next.js)

---

## Documentation

| Document | Description |
|----------|-------------|
| [Quick Start](docs/QUICKSTART.md) | Get running in 5 minutes |
| [SDK Reference](docs/SDK.md) | Full SDK documentation |
| [API Reference](docs/API.md) | REST API endpoints |
| [Architecture](docs/ARCHITECTURE.md) | System design |
| [Setup Guide](docs/SETUP.md) | Development setup |
| [Database](docs/DATABASE.md) | Schema reference |

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| SDK | Python 3.9+ |
| Backend | FastAPI + PostgreSQL |
| Dashboard | Next.js 14 + Tailwind CSS |
| Infrastructure | Docker Compose |

---

## Project Structure
kivviq/

├── sdk/          Python SDK (pip install kivviq)

├── backend/      FastAPI REST API

├── frontend/     Next.js dashboard

└── docs/         Documentation

---

## License

MIT