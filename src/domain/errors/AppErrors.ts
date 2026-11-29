// ─────────────────────────────────────────────────────────────────────────────
// Domain Errors
// Typed errors shared by application and presentation layers.
// ─────────────────────────────────────────────────────────────────────────────

export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string, id: string) {
    super('NOT_FOUND', `${resource} with id '${id}' not found`);
    this.name = 'NotFoundError';
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super('VALIDATION_ERROR', message);
    this.name = 'ValidationError';
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super('CONFLICT', message);
    this.name = 'ConflictError';
  }
}

export class MqttUnavailableError extends AppError {
  constructor() {
    super('MQTT_UNAVAILABLE', 'MQTT broker is not connected');
    this.name = 'MqttUnavailableError';
  }
}

export class DatabaseUnavailableError extends AppError {
  public readonly detail?: string;

  constructor(detail?: string) {
    super('DATABASE_UNAVAILABLE', 'Database unavailable');
    this.detail = detail;
    this.name = 'DatabaseUnavailableError';
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super('UNAUTHORIZED', message);
    this.name = 'UnauthorizedError';
  }
}
