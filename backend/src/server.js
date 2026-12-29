import app from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { env, validateProductionConfig } from './config/env.js';
import { User } from './models/User.js';
import { Item } from './models/Item.js';
import { Conversation } from './models/Conversation.js';
import { Message } from './models/Message.js';
import { UserBlock } from './models/UserBlock.js';
import { AbuseReport } from './models/AbuseReport.js';
import { Notification } from './models/Notification.js';
import { Session } from './models/Session.js';
import { EmailVerification } from './models/EmailVerification.js';
import { PasswordResetToken } from './models/PasswordResetToken.js';
import { UploadAuthorization } from './models/UploadAuthorization.js';
import { IdempotencyKey } from './models/IdempotencyKey.js';
import { AuditLog } from './models/AuditLog.js';
import { RateLimitBucket } from './models/RateLimitBucket.js';

const MODELS = [
  User,
  Item,
  Conversation,
  Message,
  UserBlock,
  AbuseReport,
  Notification,
  Session,
  EmailVerification,
  PasswordResetToken,
  UploadAuthorization,
  IdempotencyKey,
  AuditLog,
  RateLimitBucket,
];

let server = null;

async function initializeModels() {
  await Promise.all(MODELS.map((Model) => Model.init()));
}

async function startServer() {
  try {
    if (env.isProduction) {
      validateProductionConfig();
    }
    await connectDatabase();
    await initializeModels();

    server = app.listen(env.port, () => {
      console.log(
        `FindIt backend running at http://localhost:${env.port} (${env.nodeEnv})`
      );
    });
  } catch (error) {
    console.error(`Startup failed: ${error.message}`);
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(`\nReceived ${signal}. Shutting down FindIt backend...`);

  try {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDatabase();
    process.exit(0);
  } catch (error) {
    console.error(`Error during shutdown: ${error.message}`);
    process.exit(1);
  }
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

void startServer();
