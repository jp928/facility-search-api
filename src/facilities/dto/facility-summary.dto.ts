import { ApiProperty } from '@nestjs/swagger';

export class FacilitySummaryDto {
  @ApiProperty({ example: 'facility-001' })
  id!: string;

  @ApiProperty({ example: 'City Fitness Central' })
  name!: string;

  @ApiProperty({ example: '123 Market St, Sydney, NSW 2000' })
  address!: string;

  @ApiProperty({ example: 1, description: 'Number of query terms matched (0 when no q)' })
  score!: number;
}
