# Seeing who signs up (works today, no code changes)

1. Render dashboard -> your Postgres database -> **Connect** -> copy the *External Database URL*.
2. Run:  psql "<that url>"
3. Paste:

    SELECT email, created_at FROM users ORDER BY created_at DESC;

Signups with real usage (run counts per person):

    SELECT u.email, u.created_at, COUNT(r.id) AS runs
    FROM users u
    LEFT JOIN api_keys k ON k.user_id = u.id
    LEFT JOIN runs r ON r.api_key_id = k.id
    GROUP BY u.email, u.created_at
    ORDER BY u.created_at DESC;

Runs created before API keys were hashed (legacy `runs.api_key`) are not counted.
No psql? Render's database page also has a web "Connect" shell.

# Using the admin endpoint and page

1. Already registered in backend/app/main.py.
2. Render -> your API service -> Environment -> ADMIN_EMAILS = you@yourdomain.com
3. Log in, take your JWT, then:
   curl -H "Authorization: Bearer <jwt>" https://<your-api>/api/v1/admin/users
   Or open /admin on your dashboard while signed in as that email.
