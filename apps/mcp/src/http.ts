import { createApp } from './app.js';

const PORT = Number(process.env['PORT'] ?? '8080');

createApp().listen(PORT, () => {
  console.log(`delve-moar-mcp (http) listening on :${String(PORT)}`);
});
