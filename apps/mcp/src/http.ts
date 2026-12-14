import { createApp } from './app.js';
import { initMonitoring } from './monitoring.js';

const PORT = Number(process.env['PORT'] ?? '8080');

const tracking = (await initMonitoring()) ? ' (error tracking on)' : '';

createApp().listen(PORT, () => {
  console.log(`delve-moar-mcp (http) listening on :${String(PORT)}${tracking}`);
});
