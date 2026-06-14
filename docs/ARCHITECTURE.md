# Architecture

How Kivviq works end to end.

---

## Overview
Developer's Python Code

↓

Kivviq SDK

(pip install kivviq)

↓

HTTP POST (JSON)

↓

FastAPI Backend

↓

PostgreSQL

↓

Next.js Dashboard

↓

Browser

---

## Components

### 1. Python SDK (`sdk/`)

The SDK is what developers install and use.

**Entry points:**
- `Kivviq(api_key)` — initializes the client
- `@kivviq.trace` — decorator that wraps any function
- `@trace` — standalone decorator (uses env var)

**How `@trace` works:**
Function called

↓

POST /api/v1/runs → get run_id

↓

Install hooks (OpenAI, etc.)

↓

Execute the function

↓

Uninstall hooks (always, even on exception)

↓

PATCH /api/v1/runs/{run_id} → end run

↓

Return result (or re-raise exception)

**How OpenAI hook works:**
@trace wraps function

↓

OpenAI hook patches Completions.create at class level

↓

Developer calls client.chat.completions.create(...)

↓

Patched method intercepts the call

↓

Original method executes (real API call)

↓

Response captured (tokens, model, content)

↓

LLM_CALL event logged to backend

↓

Original response returned to developer

↓

Hook uninstalled after function completes

**Error safety rules:**
- HTTP client never raises exceptions
- SDK retries once before giving up
- If backend is unreachable, function still executes
- Exceptions in traced functions are always re-raised

---

### 2. Backend API (`backend/`)

FastAPI REST API with 5 endpoints.

**Request lifecycle:**
HTTP Request

↓

CORSMiddleware

↓

RequestLoggerMiddleware (logs method + path + status + ms)

↓

Route handler (thin — no business logic)

↓

Service layer (all business logic lives here)

↓

SQLAlchemy ORM

↓

PostgreSQL

↓

Response → run_processor (builds timeline)

↓

JSON Response

**File structure:**
backend/app/

├── api/v1/

│   ├── runs.py      Thin route handlers

│   └── events.py    Thin route handlers

├── services/

│   ├── run_service.py    Business logic for runs

│   └── event_service.py  Business logic for events

├── processors/

│   └── run_processor.py  Transforms DB data → timeline

├── models/

│   ├── run.py       SQLAlchemy Run model

│   └── event.py     SQLAlchemy Event model

└── middleware/

├── error_handler.py  Global exception handlers

└── logger.py         Request logging

---

### 3. Database (PostgreSQL)

Two tables. That is all.

**`runs` table:**
id            UUID PRIMARY KEY

api_key       STRING INDEX

name          STRING

status        ENUM(running, success, error)

run_metadata  JSONB

started_at    DATETIME

ended_at      DATETIME nullable

error_message TEXT nullable

created_at    DATETIME

**`events` table:**
id          UUID PRIMARY KEY

run_id      UUID → runs.id CASCADE DELETE

type        ENUM(LLM_CALL, TOOL_CALL, USER_INPUT, OUTPUT, ERROR)

name        STRING

payload     JSONB

timestamp   DATETIME INDEX

**Relationships:**
- One Run → many Events
- Deleting a Run deletes all its Events (cascade)
- Events are always returned ordered by `timestamp ASC`

---

### 4. Dashboard (`frontend/`)

Next.js 14 with App Router.

**Pages:**
/            → redirects to /runs

/runs        → list of all runs

/runs/[id]   → single run with full event timeline

**Data flow:**
useRuns hook

↓

fetch GET /api/v1/runs every 5s

↓

RunsList component renders table

↓

User clicks run

↓

useRun hook

↓

fetch GET /api/v1/runs/{id} every 2s (while running)

↓

RunTimeline renders events

↓

EventCard renders each event

---

## Design Decisions

### Why is SDK validation so lenient?

The SDK exists to help developers, not block them.
If the backend is down or the API key is wrong, the
developer's agent should still run. Tracing is silently
disabled. Never crash the developer's code.

### Why two tables only?

V1 answers "what happened?" — that needs only runs and events.
V2 (why did it fail?) will add AI summaries stored in the same
runs table via the `run_metadata` JSONB column — no schema change.

### Why JSONB for payload and metadata?

Flexibility. The SDK can log any event data without schema
migrations. The dashboard reads whatever is in the payload
and displays it. New event fields appear automatically.

### Why is the API key stored on the Run?

V1 has no user accounts. The API key IS the identity.
When V2 adds users, the `User` model will be added and
`api_key` on `Run` will become a foreign key reference.

### Why poll instead of WebSockets?

Simplicity. WebSockets add significant complexity for V1.
Polling every 2-5 seconds is sufficient for the "what
happened?" use case. WebSockets are planned for V2.