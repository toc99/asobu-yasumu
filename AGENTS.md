# Development and CI policy

- Group related changes into one commit on a topic branch. Run pre-push checks before opening a PR; group subsequent fixes rather than repeatedly triggering remote CI.
- Node.js 24 (at least 24.12) and Java 21: `npm ci --no-audit --no-fund`, `npm test`, `npm run test:rules`; run relevant Google Home Python playback/TTS checks from verify.yml. Report unrun checks and require successful applicable PR CI before merge.
- Keep main validation, deployment approvals, smoke checks, secret/security audits and genuine failure notifications intact. Do not merge or deploy without authorization under existing release procedures.
- Keep version and release documentation consistent; report source changes, CI and production status separately.
