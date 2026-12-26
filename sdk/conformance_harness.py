"""Python side of the cross-language conformance scenario. See schemas/conformance/SCENARIO.md."""
import json
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import kivviq  # noqa: E402

CAN = json.loads(os.environ["KIVVIQ_CANARIES"])
captured = []


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        captured.append({"path": self.path, "authorization": self.headers.get("Authorization"), "body": json.loads(body)})
        out = json.dumps({"accepted": len(captured[-1]["body"].get("events", []))}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)

    def log_message(self, *a):
        pass


class ConformanceError(Exception):
    pass


server = HTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()

client = kivviq.Kivviq(api_key="kvq_conformance", backend_url="http://127.0.0.1:%d" % server.server_address[1], environment="test")
run = client.start_run("conformance-agent", metadata={"prompt": CAN["prompt"], "label": CAN["label"]})


def search(prompt, arg):
    return CAN["tool_result"]


with run.tool("search_tool"):
    search(CAN["prompt"], CAN["tool_arg"])
    t0, p0 = time.time(), time.perf_counter()
    run.record_llm_call("openai", "gpt-4o", t0, p0, tokens_in=11, tokens_out=7, stop_reason="stop")

err = None
try:
    with run.tool(CAN["email"]):
        raise ConformanceError(CAN["exception"])
except ConformanceError as exc:
    err = exc

run.retry(1, error=TimeoutError(CAN["exception"]), delay_ms=250)
t0, p0 = time.time(), time.perf_counter()
run.record_llm_call("anthropic", "claude-sonnet-5-5", t0, p0, error=TimeoutError(CAN["response"]))
run.end(status="error", error=err)
server.shutdown()

for req in captured:
    print(json.dumps(req))
