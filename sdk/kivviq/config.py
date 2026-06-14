"""
SDK configuration constants.
Reads from environment variables with safe defaults.
"""

import os
from dotenv import load_dotenv

load_dotenv()

# Backend connection
DEFAULT_BACKEND_URL = os.getenv("KIVVIQ_BACKEND_URL", "http://localhost:8000")
DEFAULT_API_KEY = os.getenv("KIVVIQ_API_KEY", "")

# HTTP settings
REQUEST_TIMEOUT_SECONDS = 5

# Retry settings
# SDK retries once before giving up and returning None.
# Developer code always continues even if all retries fail.
MAX_RETRIES = 1
RETRY_DELAY_SECONDS = 0.5

# SDK metadata
SDK_NAME = "kivviq"
SDK_VERSION = "0.1.0"