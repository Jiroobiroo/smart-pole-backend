# Contributing Guide

## Development Workflow
1. Fork or branch from `main` using descriptive branch names (`feat/...`, `fix/...`, `docs/...`).
2. Follow Clean Architecture boundaries (`domain` <- `application` <- `infrastructure` / `presentation`).
3. Keep functions focused, single-purpose, and covered by unit/integration tests.
4. Run all verification checks before opening a Pull Request:
   ```bash
   npm run lint
   npx tsc --noEmit
   npm run build
   npm test
   ```
5. Ensure any new MQTT request action, topic, or error code is documented in `docs/API.md`.
6. Never commit `.env`, `logs/`, `dist/`, or hardware credentials.
