import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsArray, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { SEARCH } from '../facilities.constants';

const splitCsv = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value !== 'string') return [];
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
};

export class SearchFacilitiesQueryDto {
  @ApiPropertyOptional({ description: 'Partial name search (1–100 chars)', example: 'city' })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  q?: string;

  @ApiPropertyOptional({
    description: 'CSV of required amenities (AND semantics)',
    example: 'Pool,Sauna',
    type: String,
  })
  @IsOptional()
  @Transform(({ value }) => splitCsv(value))
  @IsArray()
  @IsString({ each: true })
  amenities: string[] = [];

  @ApiPropertyOptional({
    description: `1-indexed page number. Omit to receive the first page (default: ${SEARCH.DEFAULT_PAGE}).`,
    default: SEARCH.DEFAULT_PAGE,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = SEARCH.DEFAULT_PAGE;

  @ApiPropertyOptional({
    description: `Page size. Omit to receive ${SEARCH.DEFAULT_LIMIT} results per page. Maximum ${SEARCH.MAX_LIMIT}.`,
    default: SEARCH.DEFAULT_LIMIT,
    minimum: 1,
    maximum: SEARCH.MAX_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(SEARCH.MAX_LIMIT)
  limit: number = SEARCH.DEFAULT_LIMIT;
}
