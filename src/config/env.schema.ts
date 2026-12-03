import { z } from 'zod';

// Links to these end up in emails sent to real users, so a localhost default must never reach production.
const PUBLIC_FRONTEND_URLS = ['FRONTEND_RESET_PASSWORD_URL', 'FRONTEND_LETTERS_URL', 'FRONTEND_APP_URL'] as const;

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.string().url(),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRES_IN_SECONDS: z.coerce.number().int().positive().default(900),
  JWT_REFRESH_EXPIRES_IN_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(60 * 60 * 24 * 30),

  PASSWORD_RESET_TOKEN_EXPIRES_IN_SECONDS: z.coerce.number().int().positive().default(900),
  FRONTEND_RESET_PASSWORD_URL: z.string().url().default('http://localhost:3000/reset-password'),
  FRONTEND_LETTERS_URL: z.string().url().default('http://localhost:3000/letters'),
  FRONTEND_APP_URL: z.string().url().default('http://localhost:3000'),
  
  MAIL_FROM: z.string().default('no-reply@mood-diary.app'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  
  CLOUDINARY_CLOUD_NAME: z.string().min(1, 'CLOUDINARY_CLOUD_NAME is required'),
  CLOUDINARY_API_KEY: z.string().min(1, 'CLOUDINARY_API_KEY is required'),
  CLOUDINARY_API_SECRET: z.string().min(1, 'CLOUDINARY_API_SECRET is required'),

  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000,https://mood-diary-frontend.vercel.app')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
}).superRefine((env, ctx) => {
  if (env.NODE_ENV !== 'production') return;
  for (const key of PUBLIC_FRONTEND_URLS) {
    if (new URL(env[key]).hostname === 'localhost') {
      ctx.addIssue({
        code: 'custom',
        path: [key],
        message: 'must point at the deployed frontend in production, not localhost',
      });
    }
  }
});

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): EnvConfig {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `- ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${details}`);
  }
  return parsed.data;
}
