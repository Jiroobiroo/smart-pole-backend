# ADR 001: Clean Architecture and SOLID Principles in Node.js + TypeScript

## Status
Accepted

## Context
The Smart Pole system combines embedded hardware communication (MQTT), time-series persistence (MongoDB), background fault/timeout monitoring, and a browser dashboard. Coupling MQTT callbacks directly to MongoDB queries makes testing without hardware difficult and mixes domain rules with I/O.

## Decision
Structure the backend around Clean Architecture (`domain` <- `application` <- `infrastructure` / `presentation`) with strict SOLID boundaries:
- Domain defines pure entities, `FaultRule` strategies, typed `AppError`s, and Port Interfaces.
- Application implements single-purpose Use Cases accepting Ports via constructor injection.
- Infrastructure implements both MongoDB and In-Memory repositories matching identical contract tests.
- `src/main.ts` acts as the single Composition Root.

## Consequences
- All domain logic, fault rules, debouncing, command lifecycle, and MQTT request handling can be unit- and integration-tested without physical poles.
- Swapping storage or adding new fault rules requires zero edits to core use cases.
