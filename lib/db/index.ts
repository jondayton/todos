import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from './schema';

// Placeholder URL lets `neon()` construct in environments without DATABASE_URL
// (e.g. `next build` in CI). The actual connection happens only on the first
// query, so a missing env var fails at runtime with a useful error rather than
// blocking the build.
const url =
  process.env.DATABASE_URL || 'postgresql://noop:noop@localhost:5432/noop';
const client = neon(url);
export const db = drizzle({ client, schema });
