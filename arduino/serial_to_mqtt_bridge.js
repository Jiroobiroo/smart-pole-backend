/**
 * Serial to MQTT Bridge
 * Connects Arduino (via USB) to MQTT Backend
 * 
 * Install required packages:
 * npm install serialport mqtt
 */

const { SerialPort } = require('serialport');
const { ReadlineParser } = require('@serialport/parser-readline');
const mqtt = require('mqtt');

// ==================== CONFIGURATION ====================
const SERIAL_PORT = 'COM3';  // Change to your Arduino port (COM3, COM4, etc.)
const SERIAL_BAUD = 115200;

const MQTT_BROKER = 'mqtt://localhost:1883';
const POLE_ID = 'POLE-001';  // Must match Arduino POLE_ID

// ==================== CONNECT TO SERIAL PORT ====================
console.log(`Connecting to Arduino on ${SERIAL_PORT}...`);

const port = new SerialPort({
  path: SERIAL_PORT,
  baudRate: SERIAL_BAUD,
  autoOpen: false
});

const parser = port.pipe(new ReadlineParser({ delimiter: '\n' }));

// ==================== CONNECT TO MQTT ====================
console.log(`Connecting to MQTT broker at ${MQTT_BROKER}...`);

const client = mqtt.connect(MQTT_BROKER, {
  clientId: `serial-bridge-${POLE_ID}`,
  will: {
    topic: `poles/${POLE_ID}/status`,
    payload: 'offline',
    qos: 1,
    retain: true
  }
});

// ==================== MQTT EVENT HANDLERS ====================
client.on('connect', () => {
  console.log('✅ Connected to MQTT broker');
  
  // Publish online status
  client.publish(`poles/${POLE_ID}/status`, 'online', { retain: true });
  
  // Subscribe to command topics
  client.subscribe(`poles/${POLE_ID}/cmd/relay`, (err) => {
    if (!err) console.log('✅ Subscribed to relay commands');
  });
  
  client.subscribe(`poles/${POLE_ID}/cmd/lcd`, (err) => {
    if (!err) console.log('✅ Subscribed to LCD commands');
  });
  
  console.log('\n🚀 Bridge is running! Press Ctrl+C to stop.\n');
});

client.on('error', (err) => {
  console.error('❌ MQTT error:', err.message);
});

// ==================== HANDLE INCOMING MQTT COMMANDS ====================
client.on('message', (topic, message) => {
  try {
    const payload = JSON.parse(message.toString());
    console.log(`📥 MQTT Command received on ${topic}:`, payload);
    
    // Determine command type from topic
    let commandType = '';
    if (topic.includes('/cmd/relay')) {
      commandType = 'relay';
    } else if (topic.includes('/cmd/lcd')) {
      commandType = 'lcd';
    }
    
    // Forward command to Arduino via serial
    const command = {
      type: commandType,
      cmd_id: payload.cmd_id,
      ...payload
    };
    
    const commandJson = JSON.stringify(command) + '\n';
    port.write(commandJson, (err) => {
      if (err) {
        console.error('❌ Error writing to serial:', err.message);
      } else {
        console.log(`📤 Sent to Arduino: ${commandJson.trim()}`);
      }
    });
    
  } catch (error) {
    console.error('❌ Error processing MQTT message:', error.message);
  }
});

// ==================== OPEN SERIAL PORT ====================
port.open((err) => {
  if (err) {
    console.error(`❌ Error opening serial port ${SERIAL_PORT}:`, err.message);
    console.log('\n💡 Available ports:');
    SerialPort.list().then(ports => {
      ports.forEach(p => {
        console.log(`   - ${p.path}${p.manufacturer ? ` (${p.manufacturer})` : ''}`);
      });
      console.log('\nUpdate SERIAL_PORT in this script to the correct port.');
      process.exit(1);
    });
    return;
  }
  
  console.log(`✅ Connected to Arduino on ${SERIAL_PORT}`);
});

// ==================== HANDLE INCOMING SERIAL DATA ====================
parser.on('data', (line) => {
  try {
    const data = JSON.parse(line);
    
    // Handle different message types
    if (data.type === 'telemetry') {
      // Forward telemetry to MQTT
      const telemetry = {
        voltage_v: data.voltage_v,
        current_a: data.current_a,
        power_w: data.power_w,
        temperature_c: data.temperature_c,
        relay: data.relay,
        uptime_s: data.uptime_s,
        sensor_errors: data.sensor_errors || []
      };
      
      client.publish(`poles/${POLE_ID}/telemetry`, JSON.stringify(telemetry));
      console.log(`📤 Telemetry: V=${data.voltage_v}V, I=${data.current_a}A, T=${data.temperature_c}°C, Relay=${data.relay ? 'ON' : 'OFF'}`);
      
    } else if (data.type === 'ack') {
      // Forward command acknowledgment to MQTT
      const ack = {
        cmd_id: data.cmd_id,
        result: data.result,
        detail: data.detail
      };
      
      client.publish(`poles/${POLE_ID}/cmd/ack`, JSON.stringify(ack));
      console.log(`📤 ACK: ${data.cmd_type} command ${data.result} - ${data.detail}`);
      
    } else if (data.status) {
      // Handle status messages
      console.log(`ℹ️  Arduino status: ${data.status}`);
      client.publish(`poles/${POLE_ID}/status`, data.status, { retain: true });
    }
    
  } catch (error) {
    // Not JSON, probably debug message
    if (line.trim().length > 0) {
      console.log(`📋 Arduino: ${line.trim()}`);
    }
  }
});

// ==================== ERROR HANDLING ====================
port.on('error', (err) => {
  console.error('❌ Serial port error:', err.message);
});

parser.on('error', (err) => {
  console.error('❌ Parser error:', err.message);
});

// ==================== GRACEFUL SHUTDOWN ====================
process.on('SIGINT', () => {
  console.log('\n\n🛑 Shutting down...');
  
  // Publish offline status
  client.publish(`poles/${POLE_ID}/status`, 'offline', { retain: true }, () => {
    client.end(true, () => {
      console.log('✅ MQTT disconnected');
      
      port.close((err) => {
        if (err) {
          console.error('❌ Error closing serial port:', err.message);
        } else {
          console.log('✅ Serial port closed');
        }
        process.exit(0);
      });
    });
  });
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
    }
    process.exit(0);
  });
}
