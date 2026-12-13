# Skill workspace

This provider-neutral Add-on stores reusable workflow definitions and their lifecycle records.

- [`drafts/`](drafts/): explicitly saved skill drafts that are not installed.
- [`catalogue/`](catalogue/): complete generic source copies and manifests for bundled, installed or adopted skills.
- [`catalogue/work-with-second-brain-architecture/`](catalogue/work-with-second-brain-architecture/): bundled skill for operating, maintaining and extending this architecture safely.
- [`register.md`](register.md): current generic skill lifecycle.
- [`CONTRACT.md`](CONTRACT.md): authoring, installation and composition rules.

`SKILL.md` and `manifest.json` are architecture-owned cross-provider package conventions for the generic catalogue source. Provider-specific discovery and installation packaging belongs under `1.plugins/<plugin>/skills/<name>/`, not inside catalogue definitions.
