"""
@tool: record a function as a tool call.

Only the tool's name, how long it took and whether it failed are recorded.
The arguments it was called with and the value it returns are never seen.

    from kivviq import tool

    @tool("web_search")
    def search(query):
        ...

Works inside a traced function. Outside one, the function simply runs.
"""

import inspect
from functools import wraps
from typing import Callable, Optional

from kivviq.integrations.context import get_current_run


def tool(name: Optional[str] = None) -> Callable:
    def decorate(func: Callable) -> Callable:
        label = name or func.__name__

        if inspect.iscoroutinefunction(func):
            @wraps(func)
            async def async_wrapper(*args, **kwargs):
                run = get_current_run()
                if run is None:
                    return await func(*args, **kwargs)
                with run.tool(label):
                    return await func(*args, **kwargs)

            return async_wrapper

        @wraps(func)
        def wrapper(*args, **kwargs):
            run = get_current_run()
            if run is None:
                return func(*args, **kwargs)
            with run.tool(label):
                return func(*args, **kwargs)

        return wrapper

    # Allow bare @tool as well as @tool("name").
    if callable(name):
        func, name = name, None
        return decorate(func)
    return decorate
