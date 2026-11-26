# @neeravgoyal/tracepilot-sdk

Official Node.js and TypeScript client SDK for **TracePilot** — real-time error capture, distributed request tracing, and AI-assisted debugging.

## Features
- **Zero-Crash Host Isolation**: SDK network timeouts and API errors are isolated and never crash the host process.
- **Automatic Retries with Backoff**: Handles transient 5xx and network errors with exponential backoff.
- **Bounded Memory Buffering**: Capped in-memory breadcrumb buffer preventing memory leaks.
- **Express Integration**: Native `requestHandler()` and `errorHandler()` middlewares.
- **Graceful Flush**: Supports `flush(timeoutMs)` for serverless environments and clean shutdowns.

## Installation
```bash
npm install @neeravgoyal/tracepilot-sdk
# or
pnpm add @neeravgoyal/tracepilot-sdk
# or
yarn add @neeravgoyal/tracepilot-sdk
```

## Basic Usage
```typescript
import { init, captureException, flush } from '@neeravgoyal/tracepilot-sdk';

init({
  apiKey: process.env.TRACEPILOT_API_KEY,
  endpoint: process.env.TRACEPILOT_ENDPOINT || 'http://localhost:4000',
  serviceName: 'checkout-service',
  environment: 'production'
});

try {
  // Application code
} catch (err) {
  await captureException(err, {
    tags: { tenantId: 'tenant-45' },
    level: 'error'
  });
  await flush();
}
```

You can also use the `tracepilot` singleton directly:
```typescript
import { tracepilot } from '@neeravgoyal/tracepilot-sdk';

tracepilot.init({
  apiKey: process.env.TRACEPILOT_API_KEY,
  endpoint: process.env.TRACEPILOT_ENDPOINT || 'http://localhost:4000',
  environment: 'production'
});
```

## Express Middleware
```typescript
import express from 'express';
import { init, requestHandler, errorHandler } from '@neeravgoyal/tracepilot-sdk';

const app = express();

init({
  apiKey: process.env.TRACEPILOT_API_KEY,
  endpoint: process.env.TRACEPILOT_ENDPOINT || 'http://localhost:4000',
  serviceName: 'api-gateway'
});

app.use(requestHandler());

// Routes...

app.use(errorHandler());
```
