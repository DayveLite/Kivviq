#!/usr/bin/env python3
"""
Run every SDK's conformance harness and check what it sent on the wire.

    python3 schemas/conformance/run.py            # every SDK whose toolchain is installed
    python3 schemas/conformance/run.py python go  # only these

Exit code 0 only if every SDK that was run conforms. A missing toolchain is reported
as SKIPPED, never as a pass.
"""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCHEMA = json.loads((ROOT / "schemas" / "telemetry-v1.schema.json").read_text())

CANARIES = {
    "prompt": "CANARY-PROMPT-7f3a91",
    "system": "CANARY-SYSTEM-2b8c44",
    "response": "CANARY-RESPONSE-91d0e5",
    "tool_arg": "CANARY-TOOLARG-5a6f12",
    "tool_result": "CANARY-TOOLRESULT-c3e870",
    "exception": "CANARY-EXCEPTION-48b2d9",
    "email": "jane.doe.CANARY@example.com",
    "label": "CANARY customer Jane Doe",
}

# language -> (script, toolchain binary that must exist)
SDKS = {
    "python": ("sdk/conformance.sh", "python3"),
    "typescript": ("sdk-typescript/conformance.sh", "node"),
    "go": ("sdk-go/conformance.sh", "go"),
    "java": ("sdk-java/conformance.sh", "javac"),
    "dotnet": ("sdk-dotnet/conformance.sh", "dotnet"),
}
SDK_NAME = {"python": "python", "typescript": "typescript", "go": "go", "java": "java", "dotnet": "dotnet"}
REQUIRED = {"AGENT_START", "AGENT_END", "LLM_REQUEST", "LLM_RESPONSE", "TOOL_START", "TOOL_END", "RETRY", "ERROR"}


def check(lang, stdout):
    import jsonschema
    problems = []
    lines = [l for l in stdout.splitlines() if l.strip()]
    if not lines:
        return ["no output"]
    for canary in CANARIES.values():
        if canary in stdout:
            problems.append("canary leaked: %s" % canary)
    validator = jsonschema.Draft202012Validator(SCHEMA)
    events = []
    for n, line in enumerate(lines, 1):
        try:
            req = json.loads(line)
        except ValueError:
            problems.append("line %d is not JSON" % n)
            continue
        if req.get("path") != "/api/v1/telemetry/batch":
            problems.append("line %d: wrong path %r" % (n, req.get("path")))
        if req.get("authorization") != "Bearer kvq_conformance":
            problems.append("line %d: wrong authorization" % n)
        body = req.get("body")
        errs = sorted(validator.iter_errors(body), key=lambda e: list(e.path))
        for e in errs[:3]:
            problems.append("line %d: schema: %s at %s" % (n, e.message[:120], list(e.path)))
        if isinstance(body, dict):
            events.extend(body.get("events", []))
    if not events:
        return problems + ["no events"]
    types = {e.get("type") for e in events}
    missing = REQUIRED - types
    if missing:
        problems.append("missing event types: %s" % sorted(missing))
    if len({e.get("run_id") for e in events}) != 1:
        problems.append("events span more than one run_id")
    if len({e.get("trace_id") for e in events}) != 1:
        problems.append("events span more than one trace_id")
    ids = [e.get("event_id") for e in events]
    if len(ids) != len(set(ids)):
        problems.append("duplicate event_id")
    if {e.get("sdk_name") for e in events} != {SDK_NAME[lang]}:
        problems.append("wrong sdk_name: %s" % {e.get("sdk_name") for e in events})
    tools = [e for e in events if e.get("type") == "TOOL_START"]
    names = [t.get("tool_name") for t in tools]
    if "search_tool" not in names or "unknown" not in names:
        problems.append("tool names should be ['search_tool','unknown'], got %s" % names)
    search = next((t for t in tools if t.get("tool_name") == "search_tool"), None)
    inner = [e for e in events if e.get("type") == "LLM_REQUEST" and e.get("provider") == "openai"]
    if search and inner and inner[0].get("parent_span_id") != search.get("span_id"):
        problems.append("LLM call inside search_tool is not its child span")
    ends = [e for e in events if e.get("type") == "AGENT_END"]
    if len(ends) != 1 or ends[0].get("status") != "error":
        problems.append("AGENT_END should be exactly one with status error")
    return problems


def main(argv):
    wanted = argv or list(SDKS)
    failed = False
    for lang in wanted:
        script, binary = SDKS[lang]
        path = ROOT / script
        if not path.exists():
            print("%-11s MISSING   %s does not exist" % (lang, script))
            failed = True
            continue
        if shutil.which(binary) is None:
            print("%-11s SKIPPED   '%s' is not installed here" % (lang, binary))
            continue
        env = dict(os.environ, KIVVIQ_CANARIES=json.dumps(CANARIES))
        try:
            proc = subprocess.run(["bash", str(path)], capture_output=True, text=True, env=env, timeout=600, cwd=str(ROOT))
        except subprocess.TimeoutExpired:
            print("%-11s FAIL      timed out" % lang)
            failed = True
            continue
        if proc.returncode != 0:
            print("%-11s FAIL      harness exited %d\n%s" % (lang, proc.returncode, proc.stderr[-1500:]))
            failed = True
            continue
        problems = check(lang, proc.stdout)
        if problems:
            failed = True
            print("%-11s FAIL" % lang)
            for p in problems:
                print("    - " + p)
        else:
            n = sum(len(json.loads(l)["body"]["events"]) for l in proc.stdout.splitlines() if l.strip())
            print("%-11s PASS      %d events validated, no canaries" % (lang, n))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
