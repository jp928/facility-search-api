import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * RFC 7807 "Problem Details" envelope. Mirrors the shape produced by
 * `HttpExceptionFilter` so OpenAPI examples match runtime behaviour exactly.
 */
export class ErrorResponseDto {
  @ApiProperty({
    example: 'https://httpstatuses.io/404',
    description: 'A URI reference identifying the problem type.',
  })
  type!: string;

  @ApiProperty({ example: 'NOT_FOUND', description: 'Short, human-readable summary.' })
  title!: string;

  @ApiProperty({ example: 404, description: 'HTTP status code (duplicated for client convenience).' })
  status!: number;

  @ApiPropertyOptional({
    example: 'Facility facility-001 not found',
    description: 'Specific explanation of this occurrence of the problem.',
  })
  detail?: string;

  @ApiProperty({
    example: '/facilities/facility-001',
    description: 'Request path that produced the error.',
  })
  instance!: string;
}
