/**
 * Serial Bridge - Standalone Script
 * Run with: node src/infrastructure/serialBridge.js
 * 
 * Requirements:
 * - Mosquitto running
 * - Arduino connected via USB
 * - npm install serialport mqtt
 */

const { SerialPort } = require('serialport');
const { ReadlineParser } = require('@serialport/parser-readline');
const mqtt = require('mqtt');

// ==================== CONFIGURATION ====================
const SERIAL_PORT = 'COM8';           // Change to your Arduino port
const SERIAL_BAUD = 115200;            // Must match Arduino (MEGA2 SERIAL_BAUD = 115200)
const MQTT_BROKER = 'mqtt://localhost:1883';
const POLE_ID = 'POLE-001';           // Must match Arduino POLE_ID

// ==================== CONNECT TO SERIAL PORT ====================
console.log(`[INFO] Connecting to Arduino on ${SERIAL_PORT} @ ${SERIAL_BAUD} baud...`);

const port = new SerialPort({
  path: SERIAL_PORT,
  baudRate: SERIAL_BAUD,
  autoOpen: false
});

const parser = port.pipe(new ReadlineParser({ delimiter: '\n' }));

// ==================== CONNECT TO MQTT ====================
console.log(`[INFO] Connecting to MQTT broker at ${MQTT_BROKER}...`);

const client = mqtt.connect(MQTT_BROKER, {
  clientId: `serial-bridge-${POLE_ID}-${Date.now()}`,
  will: {
    topic: `poles/${POLE_ID}/status`,
    payload: 'offline',
    qos: 1,
    retain: true
  }
});

// ==================== MQTT EVENT HANDLERS ====================
client.on('connect', () => {
  console.log('[INFO] ✅ Connected to MQTT broker');
  
  // Publish online status
  client.publish(`poles/${POLE_ID}/status`, 'online', { retain: true }, (err) => {
    if (err) {
      console.error('[ERROR] Failed to publish online status:', err.message);
    }
  });
  
  // Subscribe to command topics
  const relayTopic = `poles/${POLE_ID}/cmd/relay`;
  const lcdTopic = `poles/${POLE_ID}/cmd/lcd`;
  
  client.subscribe(relayTopic, (err) => {
    if (!err) {
      console.log(`[INFO] ✅ Subscribed to ${relayTopic}`);
    } else {
      console.error('[ERROR] Failed to subscribe to relay commands:', err.message);
    }
  });
  
  client.subscribe(lcdTopic, (err) => {
    if (!err) {
      console.log(`[INFO] ✅ Subscribed to ${lcdTopic}`);
    } else {
      console.error('[ERROR] Failed to subscribe to LCD commands:', err.message);
    }
  });
  
  console.log('\n[INFO] 🚀 Bridge is running! Press Ctrl+C to stop.\n');
});

client.on('error', (err) => {
  console.error('[ERROR] MQTT error:', err.message);
});

client.on('close', () => {
  console.log('[INFO] MQTT connection closed');
});

// ==================== HANDLE INCOMING MQTT COMMANDS ====================
client.on('message', (topic, message) => {
  try {
    const payload = JSON.parse(message.toString());
    console.log(`[INFO] 📥 MQTT command received on ${topic}`);
    console.log(`      Payload: ${JSON.stringify(payload)}`);
    
    // Determine command type from topic
    let commandType = '';
    if (topic.includes('/cmd/relay')) {
      commandType = 'relay';
    } else if (topic.includes('/cmd/lcd')) {
      commandType = 'lcd';
    } else {
      console.warn(`[WARN] Unknown command topic: ${topic}`);
      return;
    }
    
    // Forward command to Arduino via serial
    const command = {
      type: commandType,
      cmd_id: payload.cmd_id,
      ...payload
    };
    
    const commandJson = JSON.stringify(command) + '\n';
    
    if (!port.isOpen) {
      console.error('[ERROR] Cannot send command: Serial port not open');
      return;
    }
    
    port.write(commandJson, (err) => {
      if (err) {
        console.error('[ERROR] Error writing to serial:', err.message);
      } else {
        console.log(`[INFO] 📤 Sent to Arduino: ${commandJson.trim()}`);
      }
    });
    
  } catch (error) {
    console.error('[ERROR] Error processing MQTT message:', error.message);
  }
});

// ==================== OPEN SERIAL PORT ====================
port.open((err) => {
  if (err) {
    console.error(`[ERROR] ❌ Failed to open serial port ${SERIAL_PORT}:`);
    console.error(`       ${err.message}`);
    console.log('\n[HELP] Common problems:');
    console.log('  • "Access denied" or "port busy": Close Arduino Serial Monitor');
    console.log('  • Wrong port: Check Device Manager (Windows) or ls /dev/tty* (Linux)');
    console.log('  • No permission (Linux): sudo usermod -a -G dialout $USER');
    console.log('\n[INFO] 💡 Available ports:');
    
    SerialPort.list().then(ports => {
      if (ports.length === 0) {
        console.log('       No ports found. Is Arduino connected?');
      } else {
        ports.forEach(p => {
          console.log(`       - ${p.path}${p.manufacturer ? ` (${p.manufacturer})` : ''}`);
        });
        console.log(`\n[INFO] Update SERIAL_PORT in this script to the correct port.`);
      }
      process.exit(1);
    });
    return;
  }
  
  console.log(`[INFO] ✅ Serial port opened: ${SERIAL_PORT}`);
});

// ==================== HANDLE INCOMING SERIAL DATA ====================
parser.on('data', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  
  try {
    const data = JSON.parse(trimmed);
    
    // Handle different message types from Arduino (MEGA2 firmware)
    if (data.type === 'command_ack' || data.type === 'ack') {
      // Forward command acknowledgment to MQTT (backend expects cmd_id + result ok|error)
      const ack = {
        cmd_id: data.cmd_id,
        result: data.result,
        detail: data.detail
      };

      client.publish(`poles/${POLE_ID}/cmd/ack`, JSON.stringify(ack), (err) => {
        if (err) {
          console.error('[ERROR] Failed to publish ACK:', err.message);
        }
      });

      console.log(`[INFO] 📤 ACK: ${data.cmd_id} -> ${data.result}${data.detail ? ' (' + data.detail + ')' : ''}`);

    } else if (data.type === 'alert') {
      // Forward local alert to MQTT
      const alert = {
        alert_type: data.alert_type,
        message: data.message,
        value: data.value
      };

      client.publish(`poles/${POLE_ID}/alerts/local`, JSON.stringify(alert), (err) => {
        if (err) {
          console.error('[ERROR] Failed to publish alert:', err.message);
        }
      });

      console.log(`[WARN] ⚠️  Local alert: ${data.alert_type} - ${data.message}`);

    } else if (data.status) {
      // Handle status messages
      client.publish(`poles/${POLE_ID}/status`, data.status, { retain: true }, (err) => {
        if (err) {
          console.error('[ERROR] Failed to publish status:', err.message);
        }
      });

      console.log(`[INFO] ℹ️  Arduino status: ${data.status}`);

    } else if (data.voltage_v !== undefined || data.current_a !== undefined) {
      // Telemetry from MEGA2 has no "type" field; detect by payload shape.
      // Forward the full payload so the backend validator receives all fields.
      const telemetry = {
        voltage_v: data.voltage_v,
        current_a: data.current_a,
        power_w: data.power_w,
        temperature_c: data.temperature_c,
        relay: data.relay,
        lcd_text: data.lcd_text,
        sensor_errors: data.sensor_errors || [],
        rssi: data.rssi,
        fw: data.fw
      };

      client.publish(`poles/${POLE_ID}/telemetry`, JSON.stringify(telemetry), (err) => {
        if (err) {
          console.error('[ERROR] Failed to publish telemetry:', err.message);
        }
      });

      console.log(`[DATA] 📊 Telemetry: V=${data.voltage_v}V, I=${data.current_a}A, T=${data.temperature_c}°C, Relay=${data.relay ? 'ON' : 'OFF'}`);

    } else {
      // Unknown message type
      console.log(`[DEBUG] Unknown message: ${trimmed}`);
    }
    
  } catch (error) {
    // Not JSON, probably debug message from Arduino
    if (trimmed.length > 0) {
      console.log(`[DEBUG] Arduino: ${trimmed}`);
    }
  }
});

// ==================== ERROR HANDLING ====================
port.on('error', (err) => {
  console.error('[ERROR] Serial port error:', err.message);
  console.log('[HELP] Common problems:');
  console.log('  • Strange characters: Baud rate mismatch (check it\'s 115200)');
  console.log('  • Nothing arrives: Arduino not sending newline (\\n) at end of messages');
  console.log('  • Port closed unexpectedly: USB cable loose or Arduino reset');
});

parser.on('error', (err) => {
  console.error('[ERROR] Parser error:', err.message);
});

// ==================== GRACEFUL SHUTDOWN ====================
process.on('SIGINT', () => {
  console.log('\n\n[INFO] 🛑 Shutting down gracefully...');
  
  // Publish offline status
  client.publish(`poles/${POLE_ID}/status`, 'offline', { retain: true }, () => {
    console.log('[INFO] Published offline status');
    
    client.end(false, () => {
      console.log('[INFO] ✅ MQTT disconnected');
      
      port.close((err) => {
        if (err) {
          console.error('[ERROR] Error closing serial port:', err.message);
        } else {
          console.log('[INFO] ✅ Serial port closed');
        }
        
        console.log('[INFO] Goodbye! 👋\n');
        process.exit(0);
      });
    });
  });
  
  // Force exit after 3 seconds if graceful shutdown fails
  setTimeout(() => {
    console.error('[ERROR] Forced exit (graceful shutdown timeout)');
    process.exit(1);
  }, 3000);
});

// ==================== HELPER: LIST AVAILABLE PORTS ====================
if (process.argv.includes('--list-ports')) {
  console.log('📋 Available serial ports:\n');
  SerialPort.list().then(ports => {
    if (ports.length === 0) {
      console.log('   No ports found. Make sure Arduino is connected via USB.');
    } else {
      ports.forEach(p => {
        console.log(`   ${p.path}`);
        if (p.manufacturer) console.log(`      Manufacturer: ${p.manufacturer}`);
        if (p.serialNumber) console.log(`      Serial: ${p.serialNumber}`);
        if (p.pnpId) console.log(`      PnP ID: ${p.pnpId}`);
        console.log('');
      });
      console.log('Update SERIAL_PORT in src/infrastructure/serialBridge.js to the correct port.');
    }
    process.exit(0);
  }).catch(err => {
    console.error('Error listing ports:', err.message);
    process.exit(1);
  });
}

// ==================== STARTUP INFO ====================
console.log('═══════════════════════════════════════════════════════');
console.log('  SERIAL TO MQTT BRIDGE');
console.log('═══════════════════════════════════════════════════════');
console.log(`  Serial Port: ${SERIAL_PORT}`);
console.log(`  Baud Rate:   ${SERIAL_BAUD}`);
console.log(`  MQTT Broker: ${MQTT_BROKER}`);
console.log(`  Pole ID:     ${POLE_ID}`);
console.log('═══════════════════════════════════════════════════════\n');
