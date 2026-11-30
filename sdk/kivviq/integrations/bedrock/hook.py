"""
Amazon Bedrock hook — records the Converse API (boto3 "bedrock-runtime").

Wraps botocore's BaseClient._make_api_call while a run is active and records
only operation "Converse"; every other AWS call passes straight through.
Not covered yet: ConverseStream and InvokeModel.
"""

from typing import Any, Dict, Optional, Tuple

from kivviq.integrations.base import ProviderHook
from kivviq.integrations.normalize import get_field

_OPERATION = "Converse"


def _operation(args: tuple, kwargs: dict) -> Optional[str]:
    # args[0] is the client instance
    return kwargs.get("operation_name") or (args[1] if len(args) > 1 else None)


def _params(args: tuple, kwargs: dict) -> dict:
    return kwargs.get("api_params") or (args[2] if len(args) > 2 else None) or {}


class BedrockHook(ProviderHook):
    provider = "bedrock"

    def resolve(self) -> Optional[Tuple[Any, str]]:
        from botocore.client import BaseClient
        return BaseClient, "_make_api_call"

    def _record(self, args, kwargs, response, started, error) -> None:
        if _operation(args, kwargs) != _OPERATION:
            return
        super()._record(args, kwargs, response, started, error)

    def extract_request(self, args: tuple, kwargs: dict) -> Dict[str, Any]:
        params = _params(args, kwargs)
        system = params.get("system") or []
        tools = []
        for t in (get_field(params.get("toolConfig"), "tools") or []):
            spec = get_field(t, "toolSpec") or {}
            tools.append({"name": spec.get("name"), "description": spec.get("description")})
        return {
            "model": params.get("modelId"),
            "messages": params.get("messages"),
            "system_prompt": "\n".join(str(get_field(s, "text", "")) for s in system) or None,
            "tools": tools,
        }

    def extract_response(self, response: Any) -> Dict[str, Any]:
        message = get_field(get_field(response, "output"), "message")
        text, tool_calls = [], []
        for block in get_field(message, "content") or []:
            if get_field(block, "text") is not None:
                text.append(get_field(block, "text"))
            use = get_field(block, "toolUse")
            if use:
                tool_calls.append({
                    "id": get_field(use, "toolUseId"),
                    "name": get_field(use, "name"),
                    "arguments": get_field(use, "input"),
                })
        usage = get_field(response, "usage")
        return {
            "response": "".join(text) or None,
            "tool_calls": tool_calls,
            "tokens_in": get_field(usage, "inputTokens"),
            "tokens_out": get_field(usage, "outputTokens"),
            "stop_reason": get_field(response, "stopReason"),
        }
