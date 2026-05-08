import { INestApplication, Logger } from '@nestjs/common';
import { DocumentBuilder, SwaggerCustomOptions, SwaggerModule } from '@nestjs/swagger';
import { ErrorResponseDto } from './error-response.dto';

export const SWAGGER_PATH = 'docs';
export const BEARER_AUTH_NAME = 'bearer';

/**
 * Single source of truth for whether the Swagger playground is exposed.
 * Disabled in production so we never leak the API surface, schema, or
 * "Try it out" form to public traffic. Read from `process.env` directly so
 * the predicate is usable at module-load time (before `ConfigService` is
 * instantiated by Nest).
 */
export const isSwaggerEnabled = (): boolean => process.env.NODE_ENV !== 'production';

const SWAGGER_DESCRIPTION = `
NestJS service that searches and retrieves fitness facilities at scale.

## Authentication

Every endpoint except \`GET /health\` requires a bearer JWT.
Generate a development token with:

\`\`\`bash
TOKEN=$(node -e "
  const u={id:'u-1',email:'a@b.c',name:'X',membershipType:'premium',memberSince:'2024-01-01'};
  const h=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64');
  const p=Buffer.from(JSON.stringify({user:u,exp:Date.now()+3600000})).toString('base64');
  console.log(h+'.'+p+'.sig');
")
echo $TOKEN
\`\`\`

Click **Authorize** above and paste the token to authenticate every request below.
The session persists across page reloads.
`.trim();

/**
 * Mounts the Swagger UI playground at \`/docs\` plus machine-readable
 * \`docs/openapi.json\` and \`docs/openapi.yaml\`.
 *
 * UI options follow Swagger UI best practice for an interactive playground:
 * - \`persistAuthorization\`: bearer token survives reload
 * - \`displayRequestDuration\`: shows ms latency next to "Try it out" responses
 * - \`filter\`: enables the operations search box
 * - \`tryItOutEnabled\`: opens "Try it out" by default
 * - \`tagsSorter\`/\`operationsSorter\`: deterministic ordering
 */
export function setupSwagger(app: INestApplication): void {
  if (!isSwaggerEnabled()) {
    new Logger('Swagger').log(
      `Swagger UI disabled (NODE_ENV=${process.env.NODE_ENV ?? 'unset'}); /${SWAGGER_PATH} not mounted`,
    );
    return;
  }

  const config = new DocumentBuilder()
    .setTitle('Facility Search API')
    .setDescription(SWAGGER_DESCRIPTION)
    .setVersion('0.1.0')
    .setContact('Facility Search API', '', '')
    .setLicense('MIT', 'https://opensource.org/licenses/MIT')
    .addServer('http://localhost:3000', 'Local')
    .addTag('facilities', 'Search and read fitness facilities')
    .addTag('health', 'Liveness/readiness probes (no auth)')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Paste a JWT minted using the snippet in the description.',
      },
      BEARER_AUTH_NAME,
    )
    .build();

  const document = SwaggerModule.createDocument(app, config, {
    extraModels: [ErrorResponseDto],
  });

  const options: SwaggerCustomOptions = {
    customSiteTitle: 'Facility Search API · Playground',
    jsonDocumentUrl: `${SWAGGER_PATH}/openapi.json`,
    yamlDocumentUrl: `${SWAGGER_PATH}/openapi.yaml`,
    swaggerOptions: {
      persistAuthorization: true,
      displayRequestDuration: true,
      filter: true,
      docExpansion: 'list',
      tagsSorter: 'alpha',
      operationsSorter: 'alpha',
      tryItOutEnabled: true,
      defaultModelsExpandDepth: 1,
      defaultModelExpandDepth: 2,
      syntaxHighlight: { activate: true, theme: 'monokai' },
    },
  };

  SwaggerModule.setup(SWAGGER_PATH, app, document, options);
}
