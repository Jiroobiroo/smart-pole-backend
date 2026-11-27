# Repository Agent Instructions (AGENTS.md)

## Architecture Rules (Strict)
This project uses **Clean Architecture** and **SOLID Principles** in TypeScript (`src/`):

1. `src/domain/`: Entities, value objects, errors, and repository/service **interfaces** (`IPoleRepository`, `IMqttPublisher`, `ILogger`, `IDatabaseHealthChecker`, `IDebounceTracker`).
   - **NEVER** import `express`, `mongodb`, `mqtt`, `fs`, or any infrastructure package inside `src/domain/`.
2. `src/application/`: Use cases and application helpers.
   - **MAY ONLY** import from `src/domain/` and pure helpers (`uuid`, `MqttTopics`).
   - Depend on abstractions (interfaces), never concrete MongoDB/MQTT implementations.
3. `src/infrastructure/`: Concrete adapters (`Mongo*Repository`, `InMemory*Repository`, `SmartPoleMqttClient`, `MonitorService`, `config`).
   - Translate MongoDB errors into `DatabaseUnavailableError` using `withMongoErrors`.
4. `src/presentation/`: Express controllers, DTO mappers, middleware, router, and app factory.
   - Map domain entities to snake_case UTC DTOs via `src/presentation/mappers/dtoMappers.ts`.
   - Never call repositories directly; always invoke Application Use Cases.
5. `src/main.ts`: The **only** composition root wiring all concrete dependencies together.

## Verification Commands
Always run after changes:
```bash
npm run lint
npx tsc --noEmit
npm test
```

## Coding Conventions
- Domain/Application TypeScript identifiers use `camelCase` / `PascalCase`.
- JSON HTTP & MQTT wire payloads use `snake_case` with physical units (`voltage_v`, `current_a`, `power_w`, `temperature_c`).
- All timestamps in JSON responses are ISO 8601 UTC (`toISOString()`).
- Adding a new fault rule must be done by adding a `FaultRule` to `ALL_FAULT_RULES` without modifying `IngestTelemetryUseCase` (Open/Closed Principle).
