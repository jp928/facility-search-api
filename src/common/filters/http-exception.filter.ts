import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

interface ErrorBody {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance: string;
}

// Terminus emits a domain payload with per-indicator diagnostics. We must not
// rewrite it into an RFC 7807 envelope — operators rely on the `info`/`error`/
// `details` fields to identify which dependency is degraded.
function isTerminusHealthPayload(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.status === 'string' && typeof v.details === 'object' && v.details !== null;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    const isHttp = exception instanceof HttpException;
    const status = isHttp ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const httpResponse = isHttp ? exception.getResponse() : undefined;

    if (isTerminusHealthPayload(httpResponse)) {
      res.status(status).json(httpResponse);
      return;
    }

    const detail =
      typeof httpResponse === 'string'
        ? httpResponse
        : typeof httpResponse === 'object' && httpResponse !== null && 'message' in httpResponse
          ? String((httpResponse as { message: unknown }).message)
          : exception instanceof Error
            ? exception.message
            : 'Unexpected error';

    if (status >= 500) {
      this.logger.error({ err: exception, path: req.url }, 'Unhandled error');
    }

    const body: ErrorBody = {
      type: `https://httpstatuses.io/${status}`,
      title: HttpStatus[status] ?? 'Error',
      status,
      detail,
      instance: req.url,
    };
    res.status(status).json(body);
  }
}
