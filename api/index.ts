import { anthropicFromEnv, createApp } from '../server/app.js';
import { database } from '../server/database.js';

const app = createApp({ db: database, password: process.env.APP_PASSWORD, production: true, anthropic: anthropicFromEnv() });
const handle = (request: Request) => app.fetch(request);

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const DELETE = handle;
