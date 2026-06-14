"""
Configuration management for Kivviq backend
"""

import os
from dotenv import load_dotenv

load_dotenv()

# Database
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://kivviq_user:kivviq_password@localhost:5432/kivviq"
)

# API
API_PORT = int(os.getenv("API_PORT", 8000))
API_HOST = "0.0.0.0"

# Security
SECRET_KEY = os.getenv("SECRET_KEY", "change-me-in-production")

# Environment
ENV = os.getenv("ENV", "development")
DEBUG = ENV == "development"