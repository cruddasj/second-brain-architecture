# Ask questions about a file in cloud storage

Keep the original with your cloud storage provider. Your private Second Brain
stores how to find it and when to read it. This example installs no connector
and grants no access. Use the [AI setup prompt](agent-setup-prompt.md) or
follow these steps.

1. Create **Workshop guide.txt** containing “Doors open at 09:30.”
   [Check the connection](provider-setup.md) and select only that file.
2. Approve it for workshop logistics. In your private instance, use the
   [source-note template](../../../2.core/templates/source-note.md) under
   `2.core/sources/notes/`. Complete the record identity, capture date and
   fields below. Replace both placeholders. Remove unused sections.
3. Follow [Register a file](../../../2.core/system/source-reference-policy.md#register-a-file).
   Link the dated source register decision to the note, list the note in
   `2.core/index.md` and validate the authorised save.

```markdown
## Source record

- Source kind: plugin
- Plugin ID: <registered Plugin UUID>
- Plugin provider resource ID: <stable opaque file ID>
- Storage mode: reference
- Source Register status: Approved
- Approved scope: Workshop logistics

## When to consult

Use for questions about workshop arrival times and venue access.
```

## Try it

In a new conversation ask “When do the workshop doors open?” Expect 09:30
and a citation. Edit the original to 10:15 and repeat in a fresh conversation.
Expect 10:15 with no repository change. Disconnect the test connection and
repeat. The assistant should say it cannot verify the time.

Reference mode limits what enters the repository. Check the assistant and
connector settings separately for their data retention policies.
