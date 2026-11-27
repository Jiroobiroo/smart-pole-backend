import { AppError, ILogger, ValidationError } from '../../domain';
import {
  GetAlertsUseCase,
  GetAlertUseCase,
  GetCommandsUseCase,
  GetCommandUseCase,
  GetHealthUseCase,
  GetPolesUseCase,
  GetPoleUseCase,
  GetReadingsUseCase,
  SendCommandUseCase,
  UpdateAlertUseCase,
  DashboardMqttResult,
  IDashboardRequestHandler,
} from '../../application';
import {
  validateAlertStatusQuery,
  validateAlertUpdate,
  validateDateTimeQuery,
  validateIdempotencyKey,
  validateLcdPayload,
  validatePoleId,
  validatePositiveIntQuery,
  validateRelayPayload,
  validateResourceId,
} from '../../shared/validators/commandValidator';
import {
  toAlertDto,
  toCommandDto,
  toPoleDto,
  toReadingDto,
} from '../mappers/dtoMappers';

export class DashboardMqttController implements IDashboardRequestHandler {
  constructor(
    private readonly getHealth: GetHealthUseCase,
    private readonly getPoles: GetPolesUseCase,
    private readonly getPole: GetPoleUseCase,
    private readonly getReadings: GetReadingsUseCase,
    private readonly sendCommand: SendCommandUseCase,
    private readonly getCommands: GetCommandsUseCase,
    private readonly getCommand: GetCommandUseCase,
    private readonly getAlerts: GetAlertsUseCase,
    private readonly getAlert: GetAlertUseCase,
    private readonly updateAlert: UpdateAlertUseCase,
    private readonly logger: ILogger,
  ) {}

  async execute(action: unknown, rawPayload: unknown): Promise<DashboardMqttResult> {
    try {
      if (typeof action !== 'string' || !isRecord(rawPayload)) {
        throw new ValidationError('Request must contain an action and object payload');
      }

      return { ok: true, data: await this.executeAction(action, rawPayload) };
    } catch (error) {
      if (error instanceof AppError) {
        return { ok: false, error: { code: error.code, message: error.message } };
      }
      this.logger.error('Dashboard MQTT request failed', {
        action,
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        ok: false,
        error: { code: 'INTERNAL_ERROR', message: 'Unexpected backend error' },
      };
    }
  }

  private async executeAction(action: string, payload: Record<string, unknown>): Promise<unknown> {
    switch (action) {
      case 'health.get':
        return this.getHealth.execute();
      case 'poles.list': {
        const poles = await this.getPoles.execute();
        return { poles: poles.map(toPoleDto), count: poles.length };
      }
      case 'poles.get': {
        const pole = await this.getPole.execute(validatePoleId(payload['pole_id']));
        return { pole: toPoleDto(pole) };
      }
      case 'readings.list': {
        const poleId = validatePoleId(payload['pole_id']);
        const from = validateDateTimeQuery(payload['from'], 'from');
        const to = validateDateTimeQuery(payload['to'], 'to');
        if (from && to && from > to) {
          throw new ValidationError("'from' must be earlier than or equal to 'to'");
        }
        const readings = await this.getReadings.execute({
          poleId,
          from,
          to,
          limit: validatePositiveIntQuery(asQueryValue(payload['limit']), 'limit', 5000),
          bucketSeconds: validatePositiveIntQuery(
            asQueryValue(payload['bucket']),
            'bucket',
            86400,
          ),
        });
        return { readings: readings.map(toReadingDto), count: readings.length };
      }
      case 'commands.send': {
        const poleId = validatePoleId(payload['pole_id']);
        const type = payload['type'];
        const commandPayload =
          type === 'relay'
            ? validateRelayPayload(payload['command'])
            : type === 'lcd'
              ? validateLcdPayload(payload['command'])
              : null;
        if (!commandPayload || (type !== 'relay' && type !== 'lcd')) {
          throw new ValidationError("'type' must be 'relay' or 'lcd'");
        }
        const command = await this.sendCommand.execute({
          poleId,
          type,
          payload: commandPayload,
          idempotencyKey: validateIdempotencyKey(payload['idempotency_key']),
        });
        return { command: toCommandDto(command) };
      }
      case 'commands.list': {
        const poleId = validatePoleId(payload['pole_id']);
        const limit = validatePositiveIntQuery(asQueryValue(payload['limit']), 'limit', 500) ?? 50;
        const commands = await this.getCommands.execute(poleId, limit);
        return { commands: commands.map(toCommandDto), count: commands.length };
      }
      case 'commands.get': {
        const id = validateResourceId(payload['command_id'], 'command_id');
        return { command: toCommandDto(await this.getCommand.execute(id)) };
      }
      case 'alerts.list': {
        const status = validateAlertStatusQuery(payload['status']);
        const poleId =
          payload['pole_id'] === undefined || payload['pole_id'] === ''
            ? undefined
            : validatePoleId(payload['pole_id']);
        const limit = validatePositiveIntQuery(asQueryValue(payload['limit']), 'limit', 1000);
        const alerts = await this.getAlerts.execute({ status, poleId, limit });
        return { alerts: alerts.map(toAlertDto), count: alerts.length };
      }
      case 'alerts.get': {
        const id = validateResourceId(payload['alert_id'], 'alert_id');
        return { alert: toAlertDto(await this.getAlert.execute(id)) };
      }
      case 'alerts.update': {
        const id = validateResourceId(payload['alert_id'], 'alert_id');
        const { status } = validateAlertUpdate({ status: payload['status'] });
        const alert = await this.updateAlert.execute({ alertId: id, status });
        return { alert: toAlertDto(alert) };
      }
      default:
        throw new ValidationError(`Unknown action '${action}'`);
    }
  }
}

function asQueryValue(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  throw new ValidationError('Numeric filter values must be strings or numbers');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
