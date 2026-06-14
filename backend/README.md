# Kivviq Backend

FastAPI REST API for Kivviq.

---

## Setup

```bash
# From root with venv active
cd backend
pip install -r requirements.txt

# Run database migrations
alembic upgrade head

# Start server
python main.py
```

Server runs on: http://localhost:8000

API docs: http://localhost:8000/docs

---

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/v1/runs` | Create a run |
| GET | `/api/v1/runs` | List runs |
| GET | `/api/v1/runs/{id}` | Get run + timeline |
| POST | `/api/v1/runs/{id}/events` | Log an event |
| PATCH | `/api/v1/runs/{id}` | End a run |

All endpoints require `Authorization: Bearer <api_key>` header.

---

## Structure
backend/app/

├── api/v1/           Route handlers (thin)

├── services/         Business logic

├── processors/       Data transformation

├── models/           SQLAlchemy models

├── schemas/          Pydantic schemas

├── middleware/       Error handling + logging

├── db/               Database session

└── config.py         Configuration

---

## Running Tests

```bash
pytest tests/ -v
```

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | `postgresql://...` | PostgreSQL connection string |
| `API_PORT` | `8000` | Server port |
| `ENV` | `development` | Environment name |

---

## Full Documentation

See [docs/API.md](../docs/API.md) for API reference.