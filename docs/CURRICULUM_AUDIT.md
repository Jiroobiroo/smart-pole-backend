# Engineering Curriculum Crosswalk

This crosswalk compares the curriculum task list with the current Smart Pole backend. It is an evidence map, not a claim that external exercises or deployment tasks have been completed.

**Status:** `DONE` = present in the repository; `PARTIAL` = some implementation exists but the stated deliverable is incomplete; `GAP` = not implemented; `EXTERNAL` = requires a real collaborator, host, assessment, or operational event; `DEFERRED` = intentionally postponed by the user.

The project is not a Git repository in this workspace, so commit history, branches, and PR evidence cannot be verified here. The authentication/RBAC work in M5 was explicitly deferred.

## M0 — Engineering Environment

| ID | Status | Evidence / remaining work |
|---|---|---|
| 0.1 | PARTIAL | Node/npm and Docker setup are documented in [README.md](../README.md); no completed environment checklist. |
| 0.2 | EXTERNAL | Linux shell exercises and terminal log require the learner's environment. |
| 0.3 | EXTERNAL | Branching, merging, rebasing, and clean history require a Git repository and recorded exercises. |
| 0.4 | PARTIAL | README and CONTRIBUTING exist; repository history cannot be checked because this workspace has no `.git`. |
| 0.5 | EXTERNAL | Requires a collaborator and a merged peer-reviewed PR. |
| 0.6 | EXTERNAL | Requires a deliberate conflict exercise and recorded resolution. |
| 0.7 | GAP | No DNS or network connectivity troubleshooting report is present. |

## M1 — Programming & CS

| ID | Status | Evidence / remaining work |
|---|---|---|
| 1.1 | PARTIAL | TypeScript/Node stack is used; a language-tour and stack-justification memo are absent. |
| 1.2 | GAP | No from-scratch data-structures library. |
| 1.3 | GAP | No 10-problem algorithms portfolio with complexity notes. |
| 1.4 | PARTIAL | Shared validators and MQTT topic helpers have tests; they are not a separately packaged utility library. |
| 1.5 | PARTIAL | [simulator/runSimulator.ts](../simulator/runSimulator.ts) is a working CLI, but argument/interactive-input validation and a CLI-specific test suite are incomplete. |
| 1.6 | PARTIAL | MQTT dispatch and scheduled monitoring are asynchronous; no concurrency benchmark/deliverable exists. |
| 1.7 | PARTIAL | Clean Architecture refactoring is documented; no before/after PR or code-smell report exists. |
| AF.1 | EXTERNAL | Timed AI-free assessment must be completed and submitted by the learner. |

## M2 — SWE Principles

| ID | Status | Evidence / remaining work |
|---|---|---|
| 2.1 | PARTIAL | [Smart_Pole_System_Design.docx](../Smart_Pole_System_Design.docx) has system requirements, but not a standalone functional specification. |
| 2.2 | GAP | No explicit security/performance NFR specification. |
| 2.3 | DONE | [ARCHITECTURE.md](ARCHITECTURE.md) contains a component diagram and the domain ports define interfaces. |
| 2.4 | PARTIAL | Existing modularization/linting is present; no explicit code-smell audit. |
| 2.5 | PARTIAL | SOLID rationale is in [ARCHITECTURE.md](ARCHITECTURE.md) and ADRs; a trade-off writeup/PR is incomplete. |
| 2.6 | DONE | [ADR 001](adr/001-clean-architecture-and-solid.md) and [ADR 002](adr/002-mongodb-timeseries-and-mqtt.md). |
| 2.7 | EXTERNAL | Requires reviewing another intern's PR. |

## M3 — Backend & MQTT Interface

| ID | Status | Evidence / remaining work |
|---|---|---|
| 3.1 | DONE | [API.md](API.md) documents the MQTT request/response contract. |
| 3.2 | PARTIAL | MQTT actions support pole, command, alert, and reading queries; poles are discovered from telemetry. |
| 3.3 | DONE | MQTT payload validation and a standard response error envelope are implemented. |
| 3.4 | PARTIAL | List actions support limits/filters and readings support time ranges; page/offset pagination and selectable sorting are absent. |
| 3.5 | N/A | The backend has no web API or Swagger UI; MQTT actions are documented in [API.md](API.md). |
| 3.6 | N/A | No API request collection; requests can be sent with an MQTT client. |
| 3.7 | PARTIAL | Request IDs, structured logs, and payload validation exist; broker-level rate and payload limits need configuration. |
| 3.8 | GAP | No versioned MQTT action contract or idempotency-key behavior. |

## M4 — Database Engineering

| ID | Status | Evidence / remaining work |
|---|---|---|
| 4.1 | PARTIAL | [ARCHITECTURE.md](ARCHITECTURE.md) has a MongoDB ER-style diagram, not a relational ER design. |
| 4.2 | GAP | No normalized relational DDL/schema. |
| 4.3 | PARTIAL | MongoDB repositories persist the domain data; no SQL driver/query-builder/ORM implementation. |
| 4.4 | PARTIAL | Repository operations and indexes exist; no multi-document ACID workflow/rollback test. |
| 4.5 | GAP | No SQL joins/CTE/aggregation portfolio. |
| 4.6 | PARTIAL | MongoDB indexes are created; no `EXPLAIN ANALYZE` comparison report. |
| 4.7 | GAP | No versioned database migrations or seed command. |
| 4.8 | GAP | No Redis cache or invalidation benchmark. |
| 4.9 | PARTIAL | ADR 002 explains MongoDB time-series choice; no relational-vs-document schema comparison memo. |

## M5 — Auth & App Security

| ID | Status | Evidence / remaining work |
|---|---|---|
| 5.1 | DEFERRED | Registration/login/logout were intentionally deferred by the user. |
| 5.2 | DEFERRED | No password storage; implement only together with the agreed account policy. |
| 5.3 | DEFERRED | No access/refresh token or server-side session auth. |
| 5.4 | DEFERRED | No RBAC; control endpoints must remain restricted to a trusted demo network. |
| 5.5 | DEFERRED | No authenticated ownership model or BOLA test suite. |
| 5.6 | PARTIAL | This pass fixed dashboard HTML injection, tightened MQTT payload validation, bounded request IDs, sanitized DB errors, and upgraded vulnerable dependencies; a full OWASP assessment/remediation PR remains. |
| 5.7 | DONE | [THREAT_MODEL.md](THREAT_MODEL.md) records STRIDE threats, current controls, and outstanding risks. |
| 5.8 | PARTIAL | The last `npm audit` run was clean; there is no CI workflow or secrets scanning/published scan report. |
| AF.2 | EXTERNAL | Timed AI-free SQL/API/security checkpoint requires learner submission. |

## M6 — Architecture & System Design

| ID | Status | Evidence / remaining work |
|---|---|---|
| 6.1 | DONE | Domain/application/infrastructure/presentation modules are cohesive and tested. |
| 6.2 | DONE | Clean Architecture boundaries are documented in [ARCHITECTURE.md](ARCHITECTURE.md) and [AGENTS.md](../AGENTS.md). |
| 6.3 | GAP | No explicit bounded-context map. |
| 6.4 | PARTIAL | Component and command-sequence diagrams exist; a deployment/C4 set is incomplete. |
| 6.5 | PARTIAL | MQTT message schemas and command/telemetry flows are documented; no separate event catalog. |
| 6.6 | PARTIAL | MQTT provides asynchronous producer/consumer behavior; no independent durable queue worker. |
| 6.7 | PARTIAL | MQTT reconnect and command timeouts exist; no retry policy, dead-letter queue, or recovery report. |
| 6.8 | DONE | [Smart_Pole_System_Design.docx](../Smart_Pole_System_Design.docx) is the system design document. |

## M7 — Testing & QA

| ID | Status | Evidence / remaining work |
|---|---|---|
| 7.1 | PARTIAL | Unit tests cover core rules and use cases; no published coverage threshold/report. |
| 7.2 | PARTIAL | Mongo contract tests are conditional on `MONGO_TEST_URI`; no live MongoDB run was available for this audit. |
| 7.3 | DONE | In-memory adapters and an in-process MQTT bridge isolate external services in tests. |
| 7.4 | PARTIAL | [dashboardMqttController.test.ts](../src/__tests__/presentation/dashboardMqttController.test.ts) tests dashboard MQTT request handling; no broker-backed end-to-end suite. |
| 7.5 | GAP | No browser-driven Playwright E2E suite. |
| 7.6 | DONE | The command-ACK ordering regression has a focused test in [commandsAndMonitor.test.ts](../src/__tests__/application/commandsAndMonitor.test.ts). |
| 7.7 | GAP | No k6 load-test script or bottleneck report. |
| 7.8 | PARTIAL | ESLint and TypeScript checks are available to run locally; no CI workflow or formatter configuration. |

## M8 — DevOps & Production

| ID | Status | Evidence / remaining work |
|---|---|---|
| 8.1 | DONE | [Dockerfile](../Dockerfile) uses separate build and runtime stages. |
| 8.2 | PARTIAL | [docker-compose.yml](../docker-compose.yml) runs backend, MongoDB, and Mosquitto; Redis is absent. |
| 8.3 | EXTERNAL | Requires a user-approved remote Linux host and deployment URL. |
| 8.4 | GAP | No encrypted broker connection or broker certificate configuration. |
| 8.5 | GAP | The GitHub Actions workflow was removed at the user's request; CI checks must be run manually. |
| 8.6 | GAP | No CD/deployment workflow. |
| 8.7 | PARTIAL | Structured console/file logs exist; metrics and OpenTelemetry traces do not. |
| 8.8 | EXTERNAL | Rollback and incident drills require a deployment environment and operational log. |
| AF.3 | EXTERNAL | Production incident triage checkpoint requires a live drill and submission. |

## M9 — AI-Era Engineering

| ID | Status | Evidence / remaining work |
|---|---|---|
| 9.1 | EXTERNAL | Requires an exploration report for an unfamiliar upstream codebase. |
| 9.2 | EXTERNAL | Requires a spec-driven feature PR and workflow log. |
| 9.3 | PARTIAL | Automated tests exist, but no AI-generated suite or independent critique deliverable. |
| 9.4 | EXTERNAL | Requires an AI-authored PR review record. |
| 9.5 | DONE | Repository instructions are in [AGENTS.md](../AGENTS.md). |
| 9.6 | EXTERNAL | Requires a dedicated sandbox drill and mitigation evidence. |
| 9.7 | EXTERNAL | Requires approved MCP configuration and a custom skill demonstration. |
| 9.8 | EXTERNAL | No AI-vs-manual usage report. |
| 9.9 | GAP | No LLM API/streaming endpoint. |
| 9.10 | GAP | No structured-output LLM workflow. |
| 9.11 | GAP | No embeddings/vector store semantic search. |
| 9.12 | GAP | No grounded RAG endpoint. |
| 9.13 | GAP | No AI golden dataset/evaluation metrics. |
| 9.14 | GAP | No AI feature risk/limitations section; no AI feature is currently in scope. |

## M10 — Integrated Capstone

| ID | Status | Evidence / remaining work |
|---|---|---|
| 10.1 | PARTIAL | Smart Pole requirements/design exist; this is not a separate capstone technical specification. |
| 10.2 | PARTIAL | Architecture and ADRs exist; relational schema/complete diagram set is absent. |
| 10.3 | PARTIAL | Backend scaffold and OpenAPI exist; SQL migrations are absent. |
| 10.5 | GAP | Projects/tasks/comments/attachments is a separate product domain, not part of Smart Pole. |
| 10.6 | PARTIAL | MQTT workflows and monitor exist; Redis cache and independent background jobs are absent. |
| 10.7 | PARTIAL | Automated tests and dependency audit exist; load and complete security reports are absent. |
| 10.8 | EXTERNAL | Requires a user-approved deployment host, domain, and secure transport proof. |
| 10.9 | PARTIAL | CI and logs exist; CD, metrics, and tracing are absent. |
| 10.10 | GAP | No meaningful AI feature or evaluation. |
| 10.11 | EXTERNAL | Requires peer/mentor PR reviews and resolution records. |
| 10.12 | EXTERNAL | Requires a presentation deck and live technical demo. |
| AF.4 | EXTERNAL | The source title is cut off; live defense requires learner participation. |

The source list does not contain task **10.4**; it is intentionally not inferred or added here.

## Changes made during this audit

- Fixed command state ordering so a fast ACK cannot be overwritten by a delayed `SENT` update.
- Removed HTML-string rendering for untrusted alert data in the dashboard.
- Tightened MQTT telemetry/ACK/local-alert validation and ensured infrastructure failures are logged as failures instead of misclassified as bad payloads.
- Made unsupported time-series fallback explicit and fail startup if its collection/index setup fails.
- Bounded client-provided request IDs and validated MQTT timing configuration.
- Rejected invalid request filters and timezone-ambiguous date values.
- Kept database driver details out of MQTT error responses while retaining diagnostic logging.
- Upgraded vulnerable UUID/ESLint dependencies; the last `npm audit` run reported no vulnerabilities. The GitHub Actions workflow was later removed at the user's request, so automated CI is not configured.
