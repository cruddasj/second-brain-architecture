# Before adapter dispatch

1. Check the selected Plugin's `capabilities.json` against actual tools, scope,
   access and validation capability. Reject unknown versions and operations.
   Report missing capability as `unsupported`, unmet prerequisites as `blocked`
   and execution errors as `failed`. No model output authorises a tool.
2. Verify the full canonical commit. Follow [Core routes](../2.core/CONTRACT.md)
   including conditional references. Run `preflight` for routine operations.
   Reuse instructions with [visible receipts](../2.core/scripts/task-context.md#reuse-and-fallback)
   only while all earlier selected text remains available. Stop on missing or
   mismatched instructions. Use Core's manual routes for specialist tasks.
3. Before any model transfer, including manual paste or native sessions, apply
   [data handling](portability.md#data-handling-and-attribution). Check scope,
   current review and the complete payload budget. Never truncate to fit.
4. Verify evidence, claims and citations at the selected revision. For changes
   read complete destinations and follow the [save workflow](../2.core/system/operating-rules.md#authorised-save-workflow).
   For direct instance saves also follow [host checks](portability.md#direct-instance-saves).
   A proposal never proves persistence.

Consult [operation formats](portability.md#load-the-authoritative-instructions)
when constructing or interpreting an exchange.
