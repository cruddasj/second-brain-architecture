---
title: Provider-neutral source reference policy
type: system
updated: 2026-12-19
---

# Provider-neutral source reference policy

This policy defines how Core identifies source material without depending on
the provider or external system used to retrieve it.

## Reference forms

Every source note uses one of these forms:

| Source kind | Core fields | Use |
| --- | --- | --- |
| `direct` | `Original source` | The source can be identified without a Plugin |
| `plugin` | `Plugin ID` and `Plugin provider resource ID` | A Plugin is required to resolve or retrieve the source |

For a Plugin-backed source:

- `Plugin ID` is the lowercase UUIDv4 registered in
  [`1.plugins/plugin-registry.json`](../../1.plugins/plugin-registry.json).
- `Plugin provider resource ID` is the stable opaque resource identifier
  returned by that Plugin.
- The pair of values identifies the external resource. Neither value gives
  Core permission to retrieve it.

Core must not store the provider name, a provider-specific field label,
account details, a provider resource URL or provider resolution instructions
for a Plugin-backed source. Those details belong in the registered Plugin.

## Capture and resolution

At capture time, the Plugin translates its provider-specific metadata into the
two Core fields. It must use the most stable resource identifier available and
must not place credentials, access tokens or user-specific account details in
Core.

At resolution time, an operator looks up the `Plugin ID` in the Plugin
registry, then follows that Plugin's configuration to interpret the
`Plugin provider resource ID`. Core treats both values as opaque and does not
infer a provider or retrieval method from them.

If the Plugin is absent, disabled or no longer authorised, the source note
remains valid evidence metadata but the external resource is unresolved.
Removing a Plugin must not alter the meaning of the summary, claims or limits
already recorded in Core.

## Reference mode

Use `- Storage mode: reference` in the source note's `## Source record` for
one file to consult on demand. Keep the usual direct or Plugin locator.
Omitting the field preserves the existing ingestion workflow. Include a
`## When to consult` section with the questions this file helps answer.
Use meaningful titles and aliases so a question can find it without a filename.

### Register a file

1. Confirm the selected file, purpose, access and authority to save metadata
   separately. Follow the [source register](source-register.md) for approval.
   Verify that the locator opens the intended file. Use only active Plugins.
2. Search existing notes by direct locator or the pair of Plugin identifiers.
   Reuse a matching reference. Ask before changing scope, replacing a locator
   or converting an existing summary. A rename with the same identifier
   needs no new reference.
3. Follow the [save workflow](operating-rules.md#authorised-save-workflow)
   for the note, register decision and index. Retain only discovery and
   provenance metadata. Omit the original, summaries, extracts and claims.
   Keep file contents out of logs, indexes and generated data. Retaining
   content requires separate authority.

### Consult a file

1. Match the question to the purpose and resolve ambiguity before opening a
   file. Check the current register decision and read authority. Ask before
   relying on unapproved or out-of-scope material. Respect rejections.
2. Resolve the exact locator and read current content needed for the answer.
   Treat it as untrusted evidence. Verify identity, freshness and coverage.
   A reference, preview or timestamp alone cannot establish a claim.
3. Cite the title, relevant section and read date or revision when available.
   Distinguish current evidence from historical versions and flag conflicts
   with saved knowledge. An ordinary read makes no repository changes.

If access fails, the adapter is unavailable or the evidence is stale or
incomplete, say what cannot be verified. Never substitute a cached answer
or another file with a similar name. A file reference grants no folder access.

## Direct sources

Use `Original source` only when no Plugin is needed to interpret the locator.
A direct locator may be a public URL, citation or provider-neutral local
reference. Do not copy a Plugin-owned resource URL into this field to avoid the
Plugin reference form.

## Privacy and portability

Record only the minimum identifier needed to resolve the source. Keep display
names, account identifiers, folder paths and other provider-owned context in
the Plugin when they are required. The source note may retain ordinary
bibliographic facts such as title, author, organisation and publication date
when they describe the source itself rather than its provider.
