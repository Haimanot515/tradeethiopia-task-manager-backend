const nodeEnv = process.env.NODE_ENV || 'development';
const port = Number(process.env.PORT) || 4000;

export default () => ({
  app: {
    env: nodeEnv,
    port,
    url: process.env.APP_URL || `http://localhost:${port}`,
    frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
    // Fixed time zone for dashboard/week/year views and reminder emails (180 = Africa/Addis_Ababa, UTC+3)
    utcOffsetMinutes: parseInt(process.env.APP_UTC_OFFSET_MINUTES ?? '180', 10),
    // Reverse-proxy hops to trust (Render/Railway/Vercel = 1). 0 = none.
    trustProxyHops: parseInt(process.env.TRUST_PROXY_HOPS ?? '0', 10),
  },

  database: {
    uri: process.env.MONGODB_URI,
  },

  cors: {
    origins: (process.env.FRONTEND_URL || 'http://localhost:3000')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  },

  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET,
    accessTtlSeconds: parseInt(process.env.JWT_ACCESS_TTL_SECONDS ?? '900', 10),
    refreshTtlDays: parseInt(process.env.REFRESH_TOKEN_TTL_DAYS ?? '7', 10),
  },

  otp: {
    ttlSeconds: parseInt(process.env.OTP_TTL_SECONDS ?? '300', 10),
    maxAttempts: parseInt(process.env.OTP_MAX_ATTEMPTS ?? '5', 10),
    resendCooldownSeconds: parseInt(process.env.OTP_RESEND_COOLDOWN_SECONDS ?? '60', 10),
  },

  security: {
    bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS ?? '10', 10),
  },

  rateLimit: {
    ttlSeconds: parseInt(process.env.RATE_LIMIT_TTL_SECONDS ?? '60', 10),
    limit: parseInt(process.env.RATE_LIMIT_LIMIT ?? '30', 10),
  },

  email: {
    host: process.env.SMTP_HOST || '',
    port: parseInt(process.env.SMTP_PORT ?? '587', 10),
    secure: String(process.env.SMTP_SECURE ?? 'false').toLowerCase() === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'TradeEthiopia Tasks <no-reply@example.com>',
  },

  reminder: {
    enabled: String(process.env.REMINDER_ENABLED ?? 'true').toLowerCase() !== 'false',
    // Lower this (e.g. 10) when demonstrating reminders
    intervalSeconds: parseInt(process.env.REMINDER_INTERVAL_SECONDS ?? '300', 10),
    windowHours: parseInt(process.env.REMINDER_WINDOW_HOURS ?? '24', 10),
  },

  swagger: {
    enabled: String(process.env.SWAGGER_ENABLED ?? 'true').toLowerCase() === 'true',
    user: process.env.SWAGGER_USER || undefined,
    password: process.env.SWAGGER_PASSWORD || undefined,
  },
});
