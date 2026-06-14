import { config } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

// Loads DATABASE_URL from .env.local (populated by `vercel env pull`).
config({ path: '.env.local' });

export default defineConfig({
  schema: './lib/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
