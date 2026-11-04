import os
from dotenv import load_dotenv

load_dotenv()

# Database
DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL:
    raise RuntimeError(
        "DATABASE_URL is missing. Configure your production database."
    )

# Handle PostgreSQL URL formats if necessary
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace(
        "postgres://", "postgresql://", 1
    )

# API
API_PORT = int(os.getenv("PORT", os.getenv("API_PORT", 8000)))
API_HOST = "0.0.0.0"

# Security
SECRET_KEY = os.getenv("SECRET_KEY")

if not SECRET_KEY:
    raise RuntimeError("SECRET_KEY is missing.")

# Environment
ENV = os.getenv("ENV", "production")
DEBUG = ENV == "development"

