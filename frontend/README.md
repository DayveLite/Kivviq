# Kivviq Dashboard

Next.js dashboard for Kivviq.

---

## Setup

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Dashboard runs on: http://localhost:3000

---

## Pages

| Path | Description |
|------|-------------|
| `/` | Redirects to `/runs` |
| `/runs` | List of all agent runs |
| `/runs/[id]` | Single run with event timeline |

---

## Environment Variables

| Variable | Description |
|----------|-------------|
| `NEXT_PUBLIC_API_URL` | Backend URL (default: `http://localhost:8000`) |
| `NEXT_PUBLIC_KIVVIQ_API_KEY` | API key for fetching runs |

---

## Structure
frontend/

├── app/              Pages (Next.js App Router)

├── components/       React components

├── hooks/            Data fetching hooks

└── lib/              API client, types, utilities

---

## Key Components

| Component | Description |
|-----------|-------------|
| `RunsList` | Table of all runs |
| `RunTimeline` | Heart of the product — event timeline |
| `EventCard` | Renders a single event |
| `StatusBadge` | Running / Success / Error badge |

---

## Building for Production

```bash
npm run build
```

---

## Running Tests

```bash
npm test
```