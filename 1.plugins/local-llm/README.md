# Local model plugin

- Plugin ID: `68ddf434-6d60-4e47-ae0d-3fc5fb1a445c`

## Purpose

Exercise three cited tasks through a loopback Ollama chat endpoint.

## Core authority

Follow the [Core contract](../../2.core/CONTRACT.md) and its read route.

## Approved scope

Only the fixed synthetic [switch test](../portability.md) after explicit opt-in.

## Provider configuration

Configure a loopback Ollama chat endpoint and model outside Git as described in the switch test.

## Tool mapping

Map `answer`, `summarise` and `extract` to a user message and parse the returned JSON text and citations.
See [capabilities.json](capabilities.json).

## Allowed actions

Send the synthetic test question and evidence.

## Prohibited actions

No real records, tool execution or repository writes.

## Provider-owned state

Keep connection details and any runtime logs outside the repository.

## Failure behaviour

Stop on budget, transport, response or citation errors.

## Removal

Unset connection variables and follow [Plugin removal](../CONTRACT.md#removing-a-plugin).
