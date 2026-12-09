import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  PORT: Joi.number().port().default(4000),
  APP_URL: Joi.string().uri().optional().allow(''),
  FRONTEND_URL: Joi.string().required(),
  APP_UTC_OFFSET_MINUTES: Joi.number().integer().min(-720).max(840).default(180),
  TRUST_PROXY_HOPS: Joi.number().integer().min(0).default(0),

  MONGODB_URI: Joi.string()
    .pattern(/^mongodb(\+srv)?:\/\//)
    .required()
    .messages({ 'string.pattern.base': 'MONGODB_URI must start with mongodb:// or mongodb+srv://' }),

  JWT_ACCESS_SECRET: Joi.string().min(32).required(),
  JWT_ACCESS_TTL_SECONDS: Joi.number().integer().min(60).default(900),
  REFRESH_TOKEN_TTL_DAYS: Joi.number().integer().min(1).default(7),

  // Exam rule: OTP codes expire after 5 minutes at most
  OTP_TTL_SECONDS: Joi.number().integer().min(30).max(300).default(300),
  OTP_MAX_ATTEMPTS: Joi.number().integer().min(1).max(10).default(5),
  OTP_RESEND_COOLDOWN_SECONDS: Joi.number().integer().min(1).default(60),
  BCRYPT_ROUNDS: Joi.number().integer().min(4).max(15).default(10),

  RATE_LIMIT_TTL_SECONDS: Joi.number().integer().min(1).default(60),
  RATE_LIMIT_LIMIT: Joi.number().integer().min(1).default(30),

  // Email: set BREVO_API_KEY (HTTP API, works on Render free) OR SMTP_HOST. One is required in production.
  BREVO_API_KEY: Joi.string().allow('').optional(),
  SMTP_HOST: Joi.string().when('BREVO_API_KEY', {
    is: Joi.string().min(1).required(),
    then: Joi.string().allow('').optional(),
    otherwise: Joi.string().when('NODE_ENV', {
      is: 'production',
      then: Joi.required(),
      otherwise: Joi.string().allow('').optional(),
    }),
  }),
  SMTP_PORT: Joi.number().port().default(587),
  SMTP_SECURE: Joi.boolean().default(false),
  SMTP_USER: Joi.string().allow('').optional(),
  SMTP_PASS: Joi.string().allow('').optional(),
  MAIL_FROM: Joi.string().optional().allow(''),

  REMINDER_ENABLED: Joi.boolean().default(true),
  REMINDER_INTERVAL_SECONDS: Joi.number().integer().min(5).default(300),
  REMINDER_WINDOW_HOURS: Joi.number().min(1).default(24),

  SWAGGER_ENABLED: Joi.boolean().default(true),
  SWAGGER_USER: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.when('SWAGGER_ENABLED', {
      is: true,
      then: Joi.required(),
      otherwise: Joi.optional().allow(''),
    }),
    otherwise: Joi.optional().allow(''),
  }),
  SWAGGER_PASSWORD: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.when('SWAGGER_ENABLED', {
      is: true,
      then: Joi.required(),
      otherwise: Joi.optional().allow(''),
    }),
    otherwise: Joi.optional().allow(''),
  }),
});
