# GitHub plugin

- Plugin ID: `befe7498-69c4-4f09-913d-9b36830a9882`

## Purpose

Optional GitHub repository hosting for Core.

## Core authority

Follow the [Core contract](../../2.core/CONTRACT.md) and
[source-control policy](../../2.core/system/source-control-policy.md)
for the authorised operation.

## Approved scope

The scaffold grants no access. Configure [repository.md](repository.md)
before use. Access only the selected repository and mechanisms authorised
for the operation.

## Provider configuration

[repository.md](repository.md) owns the remote, default branch and supported
mechanisms. Root `.github/` files only activate GitHub features.

For source lookups, map `Plugin provider resource ID` to the stable GitHub
repository resource identifier used by the authorised lookup. Keep native
labels, API URLs and account details out of Core.

## Tool mapping

| Core operation | GitHub mechanism |
| --- | --- |
| Read | Configured default branch |
| Persist | Direct update or pull request as selected by Core |
| Validate | Configured Actions checks when available |

For browser access or deployment, see the [read-only adapter](browser-explorer/README.md)
or [Pages workflow](browser-explorer/pages.md).

## Allowed actions

Read, persist, validate and maintain GitHub configuration and activation
files within the authorised scope.

## Prohibited actions

Never override Core, infer access from installation or store credentials,
secrets or live tokens.

## Provider-owned state

Branches, pull requests and checks stay on GitHub. For
[save step 11](../../2.core/system/operating-rules.md#authorised-save-workflow),
verify through GitHub or the connected repository that the push destination
or PR base is the public `cruddasj/second-brain-architecture` before confirming
the public exception. A baseline cannot establish this. The
[validation workflow](../../.github/workflows/second-brain-check.yml) enables
[public checks](../../2.core/system/public-release-policy.md) only there while public.

For setup, sync or baseline automation, read the [baseline instructions](architecture-sync.md).
The optional [architecture-sync.json](architecture-sync.json) belongs to the instance.

- `upstream_repository` identifies the public source as `owner/repository`,
  separate from the canonical repository in [repository.md](repository.md).
- `last_synced_commit` is null until established, then the full reconciled
  upstream commit ID. Start with the exact public revision copied.

## Failure behaviour

Report access, permission, branch, pull request and workflow failures to
the invoking Core operation for handling.

## Removal

Removal disables GitHub hosting and dependent shims. Replacing the provider
must preserve Core and the meaning of saved records.
