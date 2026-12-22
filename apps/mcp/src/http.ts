import { createApp } from './app.js';
import { tryInitMonitoring } from './monitoring.js';

const PORT = Number(process.env['PORT'] ?? '8080');

const tracking = (await tryInitMonitoring()) ? ' (error tracking on)' : '';

createApp().listen(PORT, () => {
  console.log(`delvemoar-mcp (http) listening on :${String(PORT)}${tracking}`);
});
