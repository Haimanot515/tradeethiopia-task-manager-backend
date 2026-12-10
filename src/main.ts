import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerCustomOptions, SwaggerModule } from '@nestjs/swagger';
import basicAuth from 'express-basic-auth';
import helmet from 'helmet';

import { AppModule } from './app.module';
import { requestContext } from './common/context/request-context';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);

  const port = config.getOrThrow<number>('app.port');
  const nodeEnv = config.getOrThrow<string>('app.env');
  const publicUrl = config.get<string>('app.url');

  app.set('trust proxy', config.get<number>('app.trustProxyHops', 0));
  app.enableShutdownHooks();

  // Security headers. CSP is relaxed only when the Swagger UI is on (it needs inline scripts).
  app.use(
    helmet({
      contentSecurityPolicy: config.get<boolean>('swagger.enabled') ? false : undefined,
      crossOriginResourcePolicy: { policy: 'cross-origin' }, // the frontend lives on another origin
    }),
  );

  app.use(requestContext);
  app.setGlobalPrefix('api');
  app.enableCors({
    origin: config.getOrThrow<string[]>('cors.origins'),
    credentials: true,
  });

  // Request validation: strip unknown fields, reject extras, auto-transform types
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const swaggerEnabled = config.get<boolean>('swagger.enabled') ?? false;
  const swaggerUser = config.get<string>('swagger.user');
  const swaggerPassword = config.get<string>('swagger.password');

  if (swaggerEnabled) {
    if (swaggerUser && swaggerPassword) {
      app.use(['/docs', '/docs-json', '/docs-yaml'], basicAuth({ challenge: true, users: { [swaggerUser]: swaggerPassword } }));
    } else if (nodeEnv === 'production') {
      throw new Error('SWAGGER_USER and SWAGGER_PASSWORD are required when Swagger is enabled in production');
    }

    const builder = new DocumentBuilder()
      .setTitle('TradeEthiopia Task Manager API')
      .setDescription(
        [
          '**Smart Task Management Application**',
          '',
          'APIs for authentication with email OTP, password reset, tasks, categories, subtasks, dashboard and reminders.',
          '',
          '## Authentication',
          '',
          '1. Call `POST /api/auth/login` with email and password to receive a `verificationId`.',
          '2. Call `POST /api/auth/login/verify` with the `verificationId` and the emailed 6-digit code.',
          '3. Click **Authorize** and paste the `accessToken` (no "Bearer" prefix needed).',
        ].join('\n'),
      )
      .setVersion('1.0.0')
      .addBearerAuth(
        {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Enter your JWT access token',
        },
        'access-token',
      );

    if (publicUrl && publicUrl !== `http://localhost:${port}`) builder.addServer(publicUrl, 'Deployed');
    builder.addServer(`http://localhost:${port}`, 'Local Development');

    builder.addTag('Authentication');

    const document = SwaggerModule.createDocument(app, builder.build());

    const options: SwaggerCustomOptions = {
      customSiteTitle: 'TradeEthiopia API Documentation',
      swaggerOptions: {
        docExpansion: 'none',
        filter: true,
        persistAuthorization: true,
        displayRequestDuration: true,
        deepLinking: true,
        defaultModelsExpandDepth: 1,
        defaultModelExpandDepth: 2,
        operationsSorter: 'alpha',
      },
    };

    SwaggerModule.setup('docs', app, document, options);
  }

  await app.listen(port);
  console.log(
    `API running on http://localhost:${port}/api [env: ${nodeEnv}]` + (swaggerEnabled ? ' | docs: /docs' : ''),
  );
}

bootstrap().catch((error) => {
  console.error('Fatal error during bootstrap:', error);
  process.exit(1);
});
