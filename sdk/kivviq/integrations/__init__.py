"""
Integration hooks manager.

Discovers and installs available hooks based on what
packages are installed in the developer's environment.

If a package is not installed, its hook is silently skipped.
Developer code is never affected.
"""

import importlib
import logging
from typing import List, TYPE_CHECKING

if TYPE_CHECKING:
    from kivviq.run import Run

from kivviq.integrations.context import clear_current_run, set_current_run

logger = logging.getLogger("kivviq")

_EXTRA_HOOKS = [
    ("kivviq.integrations.anthropic.hook", "AnthropicHook", "Anthropic"),
    ("kivviq.integrations.gemini.hook",    "GeminiHook",    "Gemini"),
    ("kivviq.integrations.mistral.hook",   "MistralHook",   "Mistral"),
    ("kivviq.integrations.ollama.hook",    "OllamaHook",    "Ollama"),
    ("kivviq.integrations.bedrock.hook",   "BedrockHook",   "Bedrock"),
]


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

    # Other providers. Each is skipped silently when its package is missing.
    for module, cls_name, label in _EXTRA_HOOKS:
        try:
            module_obj = importlib.import_module(module)
            hook = getattr(module_obj, cls_name)(run)
            if hook.install():
                installed.append(hook)
                logger.debug(f"Kivviq: {label} hook installed")
        except ImportError:
            pass
        except Exception as e:
            logger.warning(f"Kivviq: failed to install {label} hook: {e}")

    set_current_run(run)
    return installed


def uninstall_hooks(hooks: List) -> None:
    """
    Uninstall all hooks after a run completes.

    Always called — even if the traced function raised an exception.
    Each hook is removed independently so one failure doesn't block others.
    """
    clear_current_run()
    for hook in hooks:
        try:
            hook.uninstall()
        except Exception as e:
            logger.warning(f"Kivviq: failed to uninstall hook {hook}: {e}")