---
title: Source title
type: source-note
record_id: <generate-a-UUIDv4>
aliases: []
updated: YYYY-MM-DD
---

# Source title

Use the [record structure policy](../system/record-structure-policy.md) for identity, headings and context placement. Replace the ID placeholder once; remove these authoring instructions and empty optional sections when saving.

## Source record

- Source kind: direct | plugin
- Original source: <!-- required for direct sources; otherwise omit -->
- Plugin ID: <!-- required for Plugin-backed sources; lowercase UUIDv4; otherwise omit -->
- Plugin provider resource ID: <!-- required for Plugin-backed sources; otherwise omit -->
<!-- For reference-only saves add the following line without the comment markers. -->
<!-- - Storage mode: reference -->
- Author or organisation:
- Publication date:
- Captured:
- Source Register status:
- Approved scope:
- Evidence date or period:

For a Plugin-backed source, resolve the Plugin ID through
`1.plugins/plugin-registry.json`. Keep provider names, provider-specific
field labels, resource URLs and resolution instructions out of Core. See the
[source reference policy](../system/source-reference-policy.md).

## When to consult

For [reference mode](../system/source-reference-policy.md#reference-mode),
describe relevant questions here. Omit summaries, claims and extracts.
For ordinary ingestion remove this section and the storage mode line.

## Summary

## Limits or uncertainty

State whether the material describes a dated event, a claim that was current only at publication, or a claim expected to remain stable. A newer publication is evidence, not automatic authority.

## Contradictions

## Claims and evidence

## Connections

## Potential updates to curated knowledge

List proposed updates only. Do not make those updates until the user explicitly approves saving them.

## Source-note event log

Append later capture, correction and review events. Do not silently rewrite the original source record.
