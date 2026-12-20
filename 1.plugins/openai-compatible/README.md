# OpenAI-compatible service plugin

- Plugin ID: `41ba55c4-e389-4708-b851-48d9632cbf0a`

## Purpose

Exercise three cited tasks through an approved HTTPS chat completions endpoint.

## Core authority

Follow the [Core contract](../../2.core/CONTRACT.md) and its read route.

## Approved scope

Only the fixed synthetic [switch test](../portability.md) after explicit opt-in.

## Provider configuration

Configure an approved HTTPS chat completions endpoint and model outside Git as described in the switch test.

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
