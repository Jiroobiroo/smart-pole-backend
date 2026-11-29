/**
 * Serial Bridge - Connects Arduino via USB to MQTT Backend
 * Part of Infrastructure Layer
 */

import { SerialPort } from 'serialport';
import { ReadlineParser } from '@serialport/parser-readline';
import { ILogger } from '../../domain/services/ILogger';

export interface SerialBridgeMqttClient {
  publish(topic: string, payload: string, opts?: { retain?: boolean }): Promise<void>;
  subscribe(topic: string, callback: (payload: string) => void): void;
}

export interface SerialBridgeConfig {
  portPath: string;        // e.g., 'COM3' on Windows, '/dev/ttyACM0' on Linux
  baudRate: number;        // e.g., 9600
  poleId: string;          // e.g., 'POLE-001'
  enabled: boolean;        // Enable/disable serial bridge
}

interface SerialIncomingMessage {
  type?: string;
  status?: string;
  voltage_v?: number;
  current_a?: number;
  power_w?: number;
  temperature_c?: number | null;
  relay?: boolean;
  uptime_s?: number;
  sensor_errors?: string[];
  cmd_id?: string;
  cmd_type?: string;
  result?: string;
  detail?: string;
  alert_type?: string;
  message?: string;
  value?: number;
}

export class SerialBridge {
  private port: SerialPort | null = null;
  private parser: ReadlineParser | null = null;
  private isConnected = false;

  constructor(
    private readonly config: SerialBridgeConfig,
    private readonly mqttPublisher: SerialBridgeMqttClient,
    private readonly logger: ILogger
  ) {}

  /**
   * Start the serial bridge
   */
  async start(): Promise<void> {
    if (!this.config.enabled) {
      this.logger.info('Serial bridge is disabled');
      return;
    }

    try {
      this.logger.info(`Starting serial bridge on ${this.config.portPath} @ ${this.config.baudRate} baud`);

      // Open serial port
      this.port = new SerialPort({
        path: this.config.portPath,
        baudRate: this.config.baudRate,
        autoOpen: false
      });

      // Setup line parser
      this.parser = this.port.pipe(new ReadlineParser({ delimiter: '\n' }));

      // Handle incoming data from Arduino
      this.parser.on('data', (line: string) => this.handleSerialData(line));

      // Handle errors
      this.port.on('error', (err) => {
        this.logger.error(`Serial port error: ${err.message}`);
        this.isConnected = false;
      });

      // Open the port
      await new Promise<void>((resolve, reject) => {
        this.port!.open((err) => {
          if (err) {
            reject(new Error(`Failed to open serial port: ${err.message}`));
          } else {
            this.isConnected = true;
            this.logger.info(`✅ Serial bridge connected to ${this.config.portPath}`);
            resolve();
          }
        });
      });

      // Subscribe to command topics
      this.subscribeToCommands();

    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Failed to start serial bridge: ${message}`);
      throw error;
    }
  }

  /**
   * Stop the serial bridge
   */
  async stop(): Promise<void> {
    if (!this.port || !this.isConnected) {
      return;
    }

    this.logger.info('Stopping serial bridge...');

    // Publish offline status
    await this.mqttPublisher.publish(
      `poles/${this.config.poleId}/status`,
      'offline',
      { retain: true }
    );

    // Close serial port
    return new Promise<void>((resolve) => {
      this.port!.close((err) => {
        if (err) {
          this.logger.error(`Error closing serial port: ${err.message}`);
        } else {
          this.logger.info('✅ Serial bridge stopped');
        }
        this.isConnected = false;
        resolve();
      });
    });
  }

  /**
   * Handle incoming data from Arduino serial port
   */
  private handleSerialData(line: string): void {
    const trimmed = line.trim();
    if (!trimmed) return;

    try {
      const data = JSON.parse(trimmed) as SerialIncomingMessage;

      // Handle different message types from Arduino
      switch (data.type) {
        case 'telemetry':
          void this.handleTelemetry(data);
          break;

        case 'ack':
          void this.handleCommandAck(data);
          break;

        case 'alert':
          void this.handleLocalAlert(data);
          break;

        default:
          // Status or other messages
          if (data.status) {
            void this.handleStatus(data);
          } else {
            this.logger.debug(`Unknown message type from Arduino: ${trimmed}`);
          }
      }
    } catch {
      // Not JSON, probably debug message
      this.logger.debug(`Arduino: ${trimmed}`);
    }
  }

  /**
   * Forward telemetry to MQTT
   */
  private async handleTelemetry(data: SerialIncomingMessage): Promise<void> {
    const telemetry = {
      voltage_v: data.voltage_v,
      current_a: data.current_a,
      power_w: data.power_w,
      temperature_c: data.temperature_c,
      relay: data.relay,
      uptime_s: data.uptime_s,
      sensor_errors: data.sensor_errors || []
    };

    await this.mqttPublisher.publish(
      `poles/${this.config.poleId}/telemetry`,
      JSON.stringify(telemetry)
    );

    this.logger.debug(
      `📤 Telemetry: V=${data.voltage_v}V, I=${data.current_a}A, T=${data.temperature_c}°C, Relay=${data.relay ? 'ON' : 'OFF'}`
    );
  }

  /**
   * Forward command acknowledgment to MQTT
   */
  private async handleCommandAck(data: SerialIncomingMessage): Promise<void> {
    const ack = {
      cmd_id: data.cmd_id,
      result: data.result,
      detail: data.detail
    };

    await this.mqttPublisher.publish(
      `poles/${this.config.poleId}/cmd/ack`,
      JSON.stringify(ack)
    );

    this.logger.info(`📤 ACK: ${data.cmd_type} command ${data.result} - ${data.detail}`);
  }

  /**
   * Forward local alert to MQTT
   */
  private async handleLocalAlert(data: SerialIncomingMessage): Promise<void> {
    const alert = {
      alert_type: data.alert_type,
      message: data.message,
      value: data.value
    };

    await this.mqttPublisher.publish(
      `poles/${this.config.poleId}/alerts/local`,
      JSON.stringify(alert)
    );

    this.logger.warn(`⚠️  Local alert: ${data.alert_type} - ${data.message}`);
  }

  /**
   * Handle status messages
   */
  private async handleStatus(data: SerialIncomingMessage): Promise<void> {
    if (!data.status) return;
    await this.mqttPublisher.publish(
      `poles/${this.config.poleId}/status`,
      data.status,
      { retain: true }
    );

    this.logger.info(`ℹ️  Arduino status: ${data.status}`);
  }

  /**
   * Subscribe to MQTT command topics and forward to Arduino
   */
  private subscribeToCommands(): void {
    // Subscribe to relay commands
    this.mqttPublisher.subscribe(
      `poles/${this.config.poleId}/cmd/relay`,
      (payload: string) => this.forwardCommandToArduino('relay', payload)
    );

    // Subscribe to LCD commands
    this.mqttPublisher.subscribe(
      `poles/${this.config.poleId}/cmd/lcd`,
      (payload: string) => this.forwardCommandToArduino('lcd', payload)
    );

    this.logger.info(`✅ Subscribed to command topics for ${this.config.poleId}`);
  }

  /**
   * Forward MQTT command to Arduino via serial
   */
  private forwardCommandToArduino(type: string, payload: string): void {
    if (!this.isConnected || !this.port) {
      this.logger.error('Cannot send command: Serial port not connected');
      return;
    }

    try {
      const command = JSON.parse(payload);
      
      // Add command type to payload
      const arduinoCommand = {
        type,
        cmd_id: command.cmd_id,
        ...command
      };

      const commandJson = JSON.stringify(arduinoCommand) + '\n';

      this.port.write(commandJson, (err) => {
        if (err) {
          this.logger.error(`Error writing to serial: ${err.message}`);
        } else {
          this.logger.info(`📥 Command sent to Arduino: ${type} (${command.cmd_id})`);
        }
      });
    } catch (error) {
      this.logger.error(`Error forwarding command: ${error}`);
    }
  }

  /**
   * Check if bridge is connected
   */
  isSerialConnected(): boolean {
    return this.isConnected;
  }

  /**
   * Get configuration
   */
  getConfig(): SerialBridgeConfig {
    return { ...this.config };
  }
}
