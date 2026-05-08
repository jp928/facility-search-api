import { Controller, Get, Redirect } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from './common/decorators/public.decorator';
import { SWAGGER_PATH } from './common/swagger/setup-swagger';

/**
 * Lands users on the Swagger playground when they hit the service root.
 * Excluded from the OpenAPI document — it has no API surface of its own.
 */
@ApiExcludeController()
@Controller()
export class AppController {
  @Public()
  @Get()
  @Redirect(`/${SWAGGER_PATH}`, 302)
  redirectToDocs(): void {}
}
