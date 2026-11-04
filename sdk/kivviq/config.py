"""
SDK configuration constants.
"""

import os
from dotenv import load_dotenv

load_dotenv()

# Backend connection
DEFAULT_BACKEND_URL = os.getenv(
    "KIVVIQ_BACKEND_URL",
    "https://kivviq.ethiodeploy.app"
)

DEFAULT_API_KEY = os.getenv("KIVVIQ_API_KEY", "")

# HTTP settings
REQUEST_TIMEOUT_SECONDS = 5

# Retry settings
MAX_RETRIES = 1
RETRY_DELAY_SECONDS = 0.5

# SDK metadata
SDK_NAME = "kivviq"
SDK_VERSION = "0.1.0"