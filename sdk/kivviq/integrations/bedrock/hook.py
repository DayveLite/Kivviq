"""
Amazon Bedrock hook — records the Converse API (boto3 "bedrock-runtime").

Wraps botocore's BaseClient._make_api_call while a run is active and records
only operation "Converse"; every other AWS call passes straight through.
Records the model id, token counts, stop reason and tool counts only.
Not covered yet: ConverseStream and InvokeModel.
"""

from typing import Any, Dict, Optional, Tuple

from kivviq.integrations.base import ProviderHook
from kivviq.integrations.normalize import count_items, get_field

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
        return {
            "model": params.get("modelId"),
            "tools_available_count": count_items(get_field(params.get("toolConfig"), "tools")),
        }

    def extract_response(self, response: Any) -> Dict[str, Any]:
        message = get_field(get_field(response, "output"), "message")
        requested = sum(
            1 for block in (get_field(message, "content") or [])
            if get_field(block, "toolUse")
        )
        usage = get_field(response, "usage")
        return {
            "tool_calls_requested_count": requested,
            "tokens_in": get_field(usage, "inputTokens"),
            "tokens_out": get_field(usage, "outputTokens"),
            "stop_reason": get_field(response, "stopReason"),
        }
