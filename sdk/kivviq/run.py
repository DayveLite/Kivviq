"""
Run: one execution of an agent.

A Run collects typed, metadata-only events in memory and sends them to Kivviq
in batches. It records when things happened, how long they took, which model
and tool names were involved, token counts and error categories. It never
sees, and has no way to record, prompts, responses, tool arguments or results.

Telemetry must never break the developer's code: every method here swallows
its own failures.
"""

import contextlib
import contextvars
import logging
import threading
import time
from typing import Any, Dict, Iterator, List, Optional

from kivviq import sanitize
from kivviq.config import FLUSH_AT_EVENTS, MAX_BATCH_EVENTS, TELEMETRY_PATH
from kivviq.event import (
    EventType,
    SCHEMA_VERSION,
    TelemetryError,
    build_event,
    new_id,
    new_span_id,
    utc_now_iso,
)

logger = logging.getLogger("kivviq")

# The span that new LLM calls and tool calls should hang under.
_current_span: contextvars.ContextVar = contextvars.ContextVar("kivviq_current_span", default=None)


class Run:
    """
    Created by Kivviq.start_run(). Used by @trace and by the provider hooks.

    Usage:
        run = kivviq.start_run("support-agent")
        with run.tool("search"):
            ...
        run.end(status="success")
    """

    def __init__(
        self,
        http_client: Any,
        agent_name: str = "unknown",
        environment: Optional[str] = None,
    ):
        self._http = http_client
        self.run_id = new_id()
        self.trace_id = new_id()
        self.root_span_id = new_span_id()
        self._ended = False
        self._buffer: List[Dict[str, Any]] = []
        self._lock = threading.Lock()
        self._started_perf = time.perf_counter()
        self._first_error_category: Optional[str] = None

        self._emit(
            EventType.AGENT_START,
            span_id=self.root_span_id,
            agent_name=sanitize.clean_label(agent_name, "agent name"),
            environment=sanitize.clean_environment(environment),
        )

    # ── Public API ──────────────────────────────────────

    def tool(self, name: str):
        """
        Record a tool call. Only the tool's name, how long it took and whether
        it failed are recorded. What went in and what came out is never seen.

            with run.tool("search"):
                results = search(query)
        """
        return self._tool_context(name)

    def retry(
        self,
        attempt: int,
        error: Optional[BaseException] = None,
        delay_ms: Optional[int] = None,
    ) -> bool:
        """Record that an operation is being tried again."""
        category = "unknown"
        if error is not None:
            category = sanitize.categorize_exception(error)["category"]
        return self._emit(
            EventType.RETRY,
            span_id=_current_span.get() or self.root_span_id,
            attempt=attempt,
            reason_category=category,
            delay_ms=delay_ms,
        )

    def end(
        self,
        status: str = "success",
        error: Optional[BaseException] = None,
        error_message: Optional[str] = None,
    ) -> bool:
        """
        End the run and send whatever is still buffered.

        status is "success", "error" or "cancelled". Pass the exception as
        `error` and Kivviq records its category and class name. The message is
        never read. `error_message` is accepted for older code and ignored.

        Returns True if Kivviq accepted the final batch.
        """
        if self._ended:
            logger.warning("Kivviq: run %s has already been ended.", self.run_id)
            return False
        self._ended = True

        if error_message is not None:
            _warn_removed("error_message", "Run.end(error_message=...) is ignored: Kivviq no longer records error text. Pass the exception as error= instead.")

        if status not in ("success", "error", "cancelled"):
            status = "error"

        category = None
        if error is not None and status != "success":
            info = sanitize.categorize_exception(error)
            category = info["category"]
            self._emit(EventType.ERROR, span_id=self.root_span_id, **info)
        elif status == "error":
            category = self._first_error_category or "unknown"

        self._emit(
            EventType.AGENT_END,
            span_id=self.root_span_id,
            status=status,
            duration_ms=int((time.perf_counter() - self._started_perf) * 1000),
            error_category=category,
        )
        return self.flush()

    def flush(self) -> bool:
        """Send buffered events now. Returns True if nothing was lost."""
        with self._lock:
            pending, self._buffer = self._buffer, []
        ok = True
        for start in range(0, len(pending), MAX_BATCH_EVENTS):
            chunk = pending[start:start + MAX_BATCH_EVENTS]
            try:
                response = self._http.post(
                    TELEMETRY_PATH,
                    {"schema_version": SCHEMA_VERSION, "events": chunk},
                    idempotent=True,
                )
            except Exception as exc:  # the HTTP client already swallows; this is a second net
                logger.debug("Kivviq: could not send events: %s", type(exc).__name__)
                response = None
            if response is None:
                ok = False
        return ok

    # ── Removed in 0.3.0: kept so old code keeps running ──

    def log(self, message: Any = None, metadata: Any = None) -> bool:
        """Removed. Kivviq no longer records free text. Does nothing."""
        _warn_removed("log", "Run.log() was removed: Kivviq no longer records free text, so the call does nothing.")
        return False

    # ── Used by the hooks ───────────────────────────────

    def record_llm_call(
        self,
        provider: str,
        model: Any,
        started_epoch: float,
        started_perf: float,
        error: Optional[BaseException] = None,
        operation: str = "chat",
        tools_available_count: Optional[int] = None,
        tokens_in: Any = None,
        tokens_out: Any = None,
        stop_reason: Any = None,
        tool_calls_requested_count: Optional[int] = None,
    ) -> None:
        """Record one model call as an LLM_REQUEST / LLM_RESPONSE pair. Never raises."""
        try:
            span = new_span_id()
            parent = _current_span.get() or self.root_span_id
            duration_ms = int((time.perf_counter() - started_perf) * 1000)
            t_in = sanitize.safe_int(tokens_in, 10 ** 9)
            t_out = sanitize.safe_int(tokens_out, 10 ** 9)
            t_total = (t_in or 0) + (t_out or 0) if (t_in is not None or t_out is not None) else None

            self._emit(
                EventType.LLM_REQUEST,
                span_id=span,
                parent_span_id=parent,
                timestamp=utc_now_iso(started_epoch),
                provider=sanitize.clean_provider(provider),
                model=sanitize.clean_label(model, "model name"),
                operation=operation,
                tools_available_count=tools_available_count,
            )

            failure = sanitize.categorize_exception(error, "llm") if error is not None else None
            self._emit(
                EventType.LLM_RESPONSE,
                span_id=span,
                parent_span_id=parent,
                status="error" if failure else "success",
                duration_ms=duration_ms,
                tokens_in=t_in,
                tokens_out=t_out,
                tokens_total=t_total,
                stop_reason=sanitize.normalize_stop_reason(stop_reason),
                tool_calls_requested_count=tool_calls_requested_count,
                error_category=failure["category"] if failure else None,
                error_code=failure.get("code") if failure else None,
            )
            if failure:
                self._note_error(failure["category"])
                self._emit(EventType.ERROR, span_id=span, parent_span_id=parent, **failure)
        except Exception as exc:
            logger.debug("Kivviq: could not record an LLM call: %s", type(exc).__name__)

    def record_tool_call(
        self,
        tool_name: Any,
        started_epoch: float,
        started_perf: float,
        error: Optional[BaseException] = None,
    ) -> None:
        """Record one tool call as a TOOL_START / TOOL_END pair. Never raises."""
        self._record_tool_with_span(new_span_id(), tool_name, started_epoch, started_perf, error)

    # ── Internals ───────────────────────────────────────

    @contextlib.contextmanager
    def _tool_context(self, name: str) -> Iterator[None]:
        started_epoch, started_perf = time.time(), time.perf_counter()
        # Model calls made while the tool runs are children of the tool's span.
        span = new_span_id()
        token = _current_span.set(span)
        error: Optional[BaseException] = None
        try:
            yield
        except BaseException as exc:
            error = exc
            raise
        finally:
            _current_span.reset(token)
            self._record_tool_with_span(span, name, started_epoch, started_perf, error)

    def _record_tool_with_span(self, span, name, started_epoch, started_perf, error) -> None:
        try:
            parent = _current_span.get() or self.root_span_id
            clean = sanitize.clean_label(name, "tool name")
            self._emit(EventType.TOOL_START, span_id=span, parent_span_id=parent,
                       timestamp=utc_now_iso(started_epoch), tool_name=clean)
            failure = None
            if error is not None and not isinstance(error, (GeneratorExit, KeyboardInterrupt)):
                failure = sanitize.categorize_exception(error, "tool")
            self._emit(
                EventType.TOOL_END, span_id=span, parent_span_id=parent, tool_name=clean,
                status="error" if failure else "success",
                duration_ms=int((time.perf_counter() - started_perf) * 1000),
                error_category=failure["category"] if failure else None,
                error_code=failure.get("code") if failure else None,
            )
            if failure:
                self._note_error(failure["category"])
                self._emit(EventType.ERROR, span_id=span, parent_span_id=parent, **failure)
        except Exception as exc:
            logger.debug("Kivviq: could not record a tool call: %s", type(exc).__name__)

    def _note_error(self, category: str) -> None:
        if self._first_error_category is None:
            self._first_error_category = category

    def _emit(self, event_type: str, **kwargs: Any) -> bool:
        """Build, validate and buffer one event. Never raises."""
        if self._ended and event_type not in (EventType.AGENT_END, EventType.ERROR):
            return False
        try:
            event = build_event(
                event_type,
                run_id=self.run_id,
                trace_id=self.trace_id,
                **kwargs,
            )
        except TelemetryError as exc:
            logger.debug("Kivviq: dropped a %s event: %s", event_type, exc)
            return False

        with self._lock:
            self._buffer.append(event)
            should_flush = len(self._buffer) >= FLUSH_AT_EVENTS
        if should_flush:
            self.flush()
        return True

    def __repr__(self) -> str:
        return "<Run id=%s ended=%s>" % (self.run_id, self._ended)


_removed_warned = set()


def _warn_removed(key: str, message: str) -> None:
    if key not in _removed_warned:
        _removed_warned.add(key)
        logger.warning("Kivviq: %s", message)
