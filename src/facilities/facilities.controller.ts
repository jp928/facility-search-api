import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiExtraModels,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { FacilitiesService } from './facilities.service';
import { SearchFacilitiesQueryDto } from './dto/search-facilities.query.dto';
import { FacilityDetailDto } from './dto/facility-detail.dto';
import { FacilitySummaryDto } from './dto/facility-summary.dto';
import { PaginatedResponseDto } from './dto/paginated-response.dto';
import { ErrorResponseDto } from '../common/swagger/error-response.dto';
import { BEARER_AUTH_NAME } from '../common/swagger/setup-swagger';

class FacilityIdParam {
  @Matches(/^[A-Za-z0-9_-]{1,64}$/)
  id!: string;
}

@ApiTags('facilities')
@ApiBearerAuth(BEARER_AUTH_NAME)
@ApiExtraModels(PaginatedResponseDto, FacilitySummaryDto, ErrorResponseDto)
@ApiBadRequestResponse({
  description: 'Invalid query or path parameters.',
  type: ErrorResponseDto,
})
@ApiUnauthorizedResponse({
  description: 'Missing or invalid bearer token.',
  type: ErrorResponseDto,
})
@ApiTooManyRequestsResponse({
  description: 'Per-bucket throttle limit exceeded.',
  type: ErrorResponseDto,
})
@Controller('facilities')
export class FacilitiesController {
  constructor(private readonly service: FacilitiesService) {}

  @Get('search')
  @ApiOperation({
    summary: 'Search facilities by name with optional amenity filter',
    description:
      'Edge-n-gram tokenized name search combined with AND-semantic amenity filter. ' +
      'Sorted by match score, then name. Sub-50 ms p95 at 100k+ records.',
  })
  @ApiOkResponse({
    description: 'Paginated facility summaries.',
    schema: {
      allOf: [
        { $ref: getSchemaPath(PaginatedResponseDto) },
        {
          properties: {
            data: { type: 'array', items: { $ref: getSchemaPath(FacilitySummaryDto) } },
          },
        },
      ],
    },
  })
  search(
    @Query() query: SearchFacilitiesQueryDto,
  ): Promise<PaginatedResponseDto<FacilitySummaryDto>> {
    return this.service.search({
      q: query.q,
      amenities: query.amenities,
      page: query.page,
      limit: query.limit,
    });
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get a single facility by id',
    description: 'Cached for 5 minutes via Redis (cache-aside).',
  })
  @ApiParam({
    name: 'id',
    example: 'facility-001',
    description: 'Slug-style identifier — alphanumeric, hyphen, or underscore (≤64 chars).',
  })
  @ApiOkResponse({ description: 'The full facility detail document.', type: FacilityDetailDto })
  @ApiNotFoundResponse({
    description: 'No facility matches the given id.',
    type: ErrorResponseDto,
  })
  findById(@Param() params: FacilityIdParam): Promise<FacilityDetailDto> {
    return this.service.findById(params.id);
  }
}
