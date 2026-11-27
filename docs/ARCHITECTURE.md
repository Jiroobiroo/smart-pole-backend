# Smart Pole Backend Architecture

## 1. Clean Architecture Layers

Dependencies strictly point **inward** toward Domain abstractions:

```mermaid
flowchart LR
  P["Presentation<br/>(MQTT request handlers, DTOs)"] --> A["Application<br/>(Use Cases, Alert Lifecycle)"]
  I["Infrastructure<br/>(MongoDB, InMemory, MQTT, Monitor, Config)"] --> A
  I --> D["Domain<br/>(Entities, FaultRules, Errors, Port Interfaces)"]
  A --> D
  M["main.ts<br/>(Composition Root)"] --> P
  M --> I
  M --> A
```

| Layer | Directory | Responsibility |
|---|---|---|
| **Domain** | `src/domain/` | Entities (`Pole`, `Reading`, `Command`, `Alert`), pure `FaultRule` strategies, typed `AppError` hierarchy, and Port Interfaces (`IPoleRepository`, `IReadingRepository`, `ICommandRepository`, `IAlertRepository`, `IMqttPublisher`, `IDebounceTracker`, `ILogger`, `IDatabaseHealthChecker`). Zero framework imports. |
| **Application** | `src/application/` | Single-purpose Use Cases (`IngestTelemetryUseCase`, `SendCommandUseCase`, `AcknowledgeCommandUseCase`, `HandlePoleStatusUseCase`, `HandleLocalAlertUseCase`, `TimeoutStaleCommandsUseCase`, `DetectOfflinePolesUseCase`, `GetHealthUseCase`, query/update use cases). Depends only on Domain interfaces. |
| **Infrastructure** | `src/infrastructure/` | Concrete MongoDB and in-memory repositories, `SmartPoleMqttClient`, `MonitorService` scheduler, `InMemoryDebounceTracker`, and fail-fast `config.ts`. |
| **Presentation** | `src/presentation/` | MQTT dashboard request handling, snake_case UTC DTO mapping, HTTP dashboard hosting, health endpoint, and Swagger docs. |
| **Composition Root** | `src/main.ts` | Wires concrete repositories, logger, MQTT client, HTTP server, request handler, and monitor together. |

MQTT remains the device protocol and the dashboard's live request/response transport. Dashboard messages use client-specific `dashboard/<client_id>/request` and `dashboard/<client_id>/response` topics. An optional HTTP presentation adapter exposes the same application request handler for interactive testing through Swagger (`/api-docs`), including read operations, command submission, and alert updates. Both adapters invoke the same application use cases; neither accesses repositories directly. The HTTP listener binds to localhost by default.

## 2. SOLID Principles Applied

- **Single Responsibility (SRP)**: Each use case handles one workflow; `dtoMappers.ts` owns wire serialization; `MonitorService` only schedules ticks while `TimeoutStaleCommandsUseCase` and `DetectOfflinePolesUseCase` own timeout rules; `RotatingFileLogger` handles file rotation only.
- **Open/Closed (OCP)**: `FaultRule` strategies in `ALL_FAULT_RULES` are injected into `IngestTelemetryUseCase` — new fault rules can be added without modifying use-case loops. `ILogger` allows composing `ConsoleLogger` + `RotatingFileLogger` via `CompositeLogger`.
- **Liskov Substitution (LSP)**: `Mongo*Repository` and `InMemory*Repository` are 100% interchangeable and verified by the shared `repositoryContract.ts` suite.
- **Interface Segregation (ISP)**: Repositories and services are split by cohesive capability (`IPoleRepository`, `IReadingRepository`, `ICommandRepository`, `IAlertRepository`, `IMqttPublisher`, `IDatabaseHealthChecker`).
- **Dependency Inversion (DIP)**: Controllers and Use Cases never import `mongodb` or `mqtt`; `HealthController` uses `GetHealthUseCase` -> `IDatabaseHealthChecker`, not `MongoConnection`.

## 3. Command Lifecycle Sequence

```mermaid
sequenceDiagram
  actor Operator as Dashboard / Operator
  participant Browser as Dashboard MQTT Client
  participant Broker as Mosquitto Broker
  participant UC as SendCommandUseCase
  participant DB as CommandRepository
  participant Pole as ESP32 / Simulator

  Operator->>Browser: Click relay ON
  Browser->>Broker: dashboard/client/request commands.send
  Broker->>UC: Execute request
  UC->>DB: insert(PENDING)
  UC->>DB: updateStatus(SENT)
  UC->>Broker: Publish poles/POLE-001/cmd/relay (QoS 1, cmd_id)
  Broker-->>Browser: dashboard/client/response {status: "SENT"}
  Broker->>Pole: cmd/relay payload
  Pole->>Broker: poles/POLE-001/cmd/ack {"cmd_id": "...", "result": "ok"}
  Broker->>UC: AcknowledgeCommandUseCase
  UC->>DB: updateStatus(ACKED)
  Browser->>Broker: commands.get request
  Broker-->>Browser: command status / confirmed pole state
  Pole->>Broker: poles/POLE-001/telemetry (next cycle, relay: true)
```

## 4. MongoDB Data Model

```mermaid
erDiagram
  POLES ||--o{ READINGS : generates
  POLES ||--o{ COMMANDS : receives
  POLES ||--o{ ALERTS : triggers

  POLES {
    string _id PK
    string status
    date last_seen
    date offline_at
    date created_at
    object state
  }
  READINGS {
    date ts
    object meta
    number voltage_v
    number current_a
    number power_w
    number temperature_c
    boolean relay
  }
  COMMANDS {
    string _id PK
    string pole_id
    string type
    object payload
    string status
    date created_at
    date sent_at
    date acked_at
    string detail
  }
  ALERTS {
    string _id PK
    string pole_id
    string type
    string severity
    string message
    number value
    string status
    string source
    date created_at
    date acknowledged_at
    date resolved_at
  }
```
