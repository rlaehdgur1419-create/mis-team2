import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().default(9532),
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().default(3306),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  DB_NAME: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  ENCRYPTION_KEY: z.string().length(64),
  CORS_ORIGIN: z.string().default('http://localhost:9512'),
  ANTHROPIC_API_KEY: z.string().optional().default(''),
  COLLECT_CRON: z.string().default('0 */6 * * *'),
});

export const env = schema.parse(process.env);
