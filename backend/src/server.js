import app from './app.js';
import { env } from './config/env.js';

const server = app.listen(env.port, () => {
  console.log(
    `FindIt backend running at http://localhost:${env.port} (${env.nodeEnv})`
  );
});

function shutdown(signal) {
  console.log(`\nReceived ${signal}. Closing FindIt backend server...`);
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

