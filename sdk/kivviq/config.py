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

# Where telemetry goes. Batches are idempotent (every event has an id), so a
# failed batch may safely be sent a second time.
TELEMETRY_PATH = "/api/v1/telemetry/batch"
MAX_BATCH_EVENTS = 100
FLUSH_AT_EVENTS = 50

# Retry settings
MAX_RETRIES = 1
RETRY_DELAY_SECONDS = 0.5

# SDK metadata
SDK_NAME = "kivviq"
SDK_LANGUAGE = "python"
SDK_VERSION = "0.3.0"