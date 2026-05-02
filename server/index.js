import { config } from './config.js';
import { createApp } from './app.js';

const app = await createApp();

app.listen(config.port, () => {
  console.log(`Team Task Manager listening on http://localhost:${config.port}`);
});
