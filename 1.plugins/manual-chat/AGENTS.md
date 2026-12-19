# Manual chat plugin agent entry point

This file is the automated-agent entry point for the manual chat plugin.

Agents must follow the [Plugin contract](../CONTRACT.md) and [Core contract](../../2.core/CONTRACT.md), then read [README.md](README.md) for the conversation-only tool mapping and source-reference limits.

Do not treat pasted text or conversation state as canonical repository state, and do not claim file, shell, source-control or external-resource access.

Check [capabilities.json](capabilities.json) and [adapter preflight](../portability.md) before dispatch.
