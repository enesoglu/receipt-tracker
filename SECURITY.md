# Security policy

## Supported versions

Only the latest commit on `main` and the most recent `v*` release receive
security fixes. Images are published to
`ghcr.io/enesoglu/receipt-tracker`; update to the newest tag before reporting.

## Reporting a vulnerability

Please do **not** open a public issue, pull request or discussion for a
security problem.

Report it privately through GitHub:
[**Report a vulnerability**](https://github.com/enesoglu/receipt-tracker/security/advisories/new)
(repository **Security** tab → **Advisories** → **Report a vulnerability**).

Include, where you can:

- the affected component (sign-in and sessions, OAuth server, MCP tools,
  uploads and image processing, storage, backups, web client);
- the version or commit you tested;
- steps to reproduce, or a proof of concept against your own instance;
- the impact you expect, for example access to another user's receipts.

You should receive an acknowledgement within 7 days. Once the problem is
confirmed, a fix is prepared in a private advisory and released before the
details are published. Reporters are credited in the advisory unless they
prefer otherwise.

## Scope

In scope: the code in this repository and the published container image.

Out of scope: third-party services the app talks to (Google, Azure Document
Intelligence, LLM providers), denial-of-service by volume, and findings that
need an administrator's own credentials or host access.

Test only against an instance you run yourself. Never access data that
belongs to somebody else.
