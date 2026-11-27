const mqtt = require('mqtt');

function option(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const host = option('--host', process.env.MQTT_HOST || 'localhost');
const port = Number(option('--port', process.env.MQTT_PORT || '1883'));

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('MQTT port must be an integer between 1 and 65535.');
  process.exit(2);
}

const clientId = `health-${Date.now()}`;
const requestId = `check-${Date.now()}`;
const requestTopic = `dashboard/${clientId}/request`;
const responseTopic = `dashboard/${clientId}/response`;
const client = mqtt.connect(`mqtt://${host}:${port}`, {
  clientId,
  clean: true,
  connectTimeout: 5000,
  reconnectPeriod: 0,
});

let finished = false;
const timer = setTimeout(() => finish(1, 'Timed out waiting for the backend health response.'), 10000);

client.on('connect', () => {
  client.subscribe(responseTopic, { qos: 1 }, error => {
    if (error) {
      finish(1, `Could not subscribe to the health response: ${error.message}`);
      return;
    }

    client.publish(
      requestTopic,
      JSON.stringify({ request_id: requestId, action: 'health.get', payload: {} }),
      { qos: 1 },
      publishError => {
        if (publishError) finish(1, `Could not publish the health request: ${publishError.message}`);
      },
    );
  });
});

client.on('message', (topic, message) => {
  if (topic !== responseTopic) return;

  let response;
  try {
    response = JSON.parse(message.toString());
  } catch {
    finish(1, 'Received an invalid health response.');
    return;
  }

  if (response.request_id !== requestId) return;
  if (!response.ok) {
    finish(1, `Health request failed: ${response.error?.message || 'Unknown error'}`);
    return;
  }

  const health = response.data;
  console.log(`Status: ${health.healthy ? 'healthy' : 'degraded'}`);
  console.log(`Database: ${health.database}`);
  console.log(`MQTT: ${health.mqtt}`);
  console.log(`Checked at: ${health.timestamp}`);
  finish(health.healthy ? 0 : 1);
});

client.on('error', error => {
  if (!finished) finish(1, `MQTT connection error: ${error.message}`);
});

function finish(exitCode, message) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  if (message) console.error(message);
  client.end(false, {}, () => process.exit(exitCode));
  setTimeout(() => process.exit(exitCode), 1000).unref();
}
