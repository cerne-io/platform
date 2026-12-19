# Code Signing Policy

Free code signing provided by [SignPath.io](https://signpath.io/), certificate
by [SignPath Foundation](https://signpath.org/).

## Scope of Signed Artifacts

This policy applies to official Windows desktop installers published on the
[Cerne OSS GitHub Releases](https://github.com/Cerne-io/platform/releases) page
(specifically `Cerne-Windows-Setup.exe`).

## Build & Signing Process

- Signed Windows installers are built exclusively by automated GitHub Actions
  workflows (`.github/workflows/npm-publish.yml`) triggered from versioned `v*`
  git tags on the `Cerne-io/platform` repository.
- Artifacts are submitted directly from GitHub Actions to SignPath for signing;
  no local developer builds are signed with the release certificate.

## Team Roles

- **Author, Reviewer, and Approver:** Hosting Learning — maintainer of `Cerne-io/platform`.

## Privacy Policy

Cerne OSS is a local-first desktop and self-hosted application. It does **not**
collect telemetry, analytics, or personal data, and it does not transmit user
data or stories to external servers without explicit user action. All data is
stored locally in the embedded PGlite database unless the user explicitly
configures an optional OpenAI-compatible AI endpoint in `/settings` and
manually triggers an AI helper.
