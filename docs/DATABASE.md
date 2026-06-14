# Database Reference

Kivviq uses PostgreSQL with SQLAlchemy ORM and Alembic migrations.

---

## Tables

### `runs`

Represents one complete agent execution.

| Column | Type | Nullable | Description |
|--------|------|----------|-------------|
| `id` | UUID | No | Primary key |
| `api_key` | VARCHAR(255) | No | API key (indexed) |
| `name` | VARCHAR(255) | No | Agent or function name |
| `status` | ENUM | No | `running`, `success`, or `error` |
| `metadata` | JSONB | Yes | Any context data (model, env, etc.) |
| `started_at` | DATETIME | No | When the run started |
| `ended_at` | DATETIME | Yes | When the run ended (null if running) |
| `error_message` | TEXT | Yes | Error description if status is error |
| `created_at` | DATETIME | No | Record creation timestamp |

**Indexes:** `api_key`

---

### `events`

Represents one step inside a run.

| Column | Type | Nullable | Description |
|--------|------|----------|-------------|
| `id` | UUID | No | Primary key |
| `run_id` | UUID | No | Foreign key → `runs.id` |
| `type` | ENUM | No | Event type (see below) |
| `name` | VARCHAR(255) | No | Descriptive name |
| `payload` | JSONB | Yes | Event data |
| `timestamp` | DATETIME | No | When this event occurred (indexed) |

**Indexes:** `run_id`, `timestamp`

**Foreign key:** `run_id` → `runs.id` with `ON DELETE CASCADE`

---

## Event Types

| Type | Description |
|------|-------------|
| `LLM_CALL` | A language model was called |
| `TOOL_CALL` | An external tool was invoked |
| `USER_INPUT` | Input from a user |
| `OUTPUT` | Agent produced a response |
| `ERROR` | An error occurred |

---

## Relationships
Run (1)

└── Events (many)

ordered by timestamp ASC

Deleting a `Run` automatically deletes all its `Events`
via `ON DELETE CASCADE`.

---

## Migrations

Kivviq uses Alembic for database migrations.

### Apply migrations

```bash
cd backend
alembic upgrade head
```

### Check current migration

```bash
alembic current
```

### Create a new migration

```bash
alembic revision --autogenerate -m "description of change"
```

### Roll back one migration

```bash
alembic downgrade -1
```

---

## JSONB Payload Examples

The `payload` column is flexible JSONB. Common structures:

### LLM_CALL payload

```json
{
  "provider": "openai",
  "model": "gpt-4",
  "tokens_in": 125,
  "tokens_out": 302,
  "tokens_total": 427,
  "duration_ms": 2300,
  "messages": [
    {"role": "user", "content": "Find flights NYC to LA"}
  ],
  "response": "Here are the cheapest flights..."
}
```

### TOOL_CALL payload

```json
{
  "tool": "search_flights",
  "input": {"origin": "NYC", "destination": "LA"},
  "output": {"flights": 3, "cheapest": "$245"},
  "duration_ms": 800
}
```

### ERROR payload

```json
{
  "error_type": "TimeoutError",
  "message": "Tool timed out after 5s",
  "traceback": "Traceback (most recent call last):\n..."
}
```

---

## Run Metadata Examples

The `metadata` column on `runs` stores context:

```json
{
  "environment": "production",
  "model": "gpt-4o-mini",
  "agent_version": "2.1.0",
  "python_version": "3.11",
  "user_id": "user_123"
}
```