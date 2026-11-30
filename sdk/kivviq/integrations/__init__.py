"""
Integration hooks manager.

Discovers and installs available hooks based on what
packages are installed in the developer's environment.

If a package is not installed, its hook is silently skipped.
Developer code is never affected.
"""

import logging
from typing import List, TYPE_CHECKING

if TYPE_CHECKING:
    from kivviq.run import Run

logger = logging.getLogger("kivviq")


def install_hooks(run: "Run") -> List:
    """
    Install all available integration hooks for a run.

    Called at the start of every @trace execution.
    Each hook is tried independently — one failure does not block others.

    Returns:
        List of installed hook objects (passed to uninstall_hooks later)
    """
    installed = []

    # OpenAI hook
    try:
        from kivviq.integrations.openai.hook import OpenAIHook
        hook = OpenAIHook(run)
        if hook.install():
            installed.append(hook)
            logger.debug("Kivviq: OpenAI hook installed")
    except ImportError:
        pass  # OpenAI not installed — skip silently
    except Exception as e:
        logger.warning(f"Kivviq: failed to install OpenAI hook: {e}")

    # Anthropic hook
    try:
        from kivviq.integrations.anthropic.hook import AnthropicHook
        hook = AnthropicHook(run)
        if hook.install():
            installed.append(hook)
            logger.debug("Kivviq: Anthropic hook installed")
    except ImportError:
        pass  # anthropic not installed — skip silently
    except Exception as e:
        logger.warning(f"Kivviq: failed to install Anthropic hook: {e}")

    # Gemini hook (google-genai)
    try:
        from kivviq.integrations.gemini.hook import GeminiHook
        hook = GeminiHook(run)
        if hook.install():
            installed.append(hook)
            logger.debug("Kivviq: Gemini hook installed")
    except ImportError:
        pass  # google-genai not installed — skip silently
    except Exception as e:
        logger.warning(f"Kivviq: failed to install Gemini hook: {e}")

    return installed


def uninstall_hooks(hooks: List) -> None:
    """
    Uninstall all hooks after a run completes.

    Always called — even if the traced function raised an exception.
    Each hook is removed independently so one failure doesn't block others.
    """
    for hook in hooks:
        try:
            hook.uninstall()
        except Exception as e:
            logger.warning(f"Kivviq: failed to uninstall hook {hook}: {e}")