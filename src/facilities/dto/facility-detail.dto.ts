import { ApiProperty } from '@nestjs/swagger';

export class FacilityLocationDto {
  @ApiProperty({ example: -33.8703 })
  latitude!: number;

  @ApiProperty({ example: 151.208 })
  longitude!: number;
}

export class FacilityDetailDto {
  @ApiProperty({ example: 'facility-001' })
  id!: string;

  @ApiProperty({ example: 'City Fitness Central' })
  name!: string;

  @ApiProperty({ example: '123 Market St, Sydney, NSW 2000' })
  address!: string;

  @ApiProperty({ type: () => FacilityLocationDto })
  location!: FacilityLocationDto;

  @ApiProperty({ type: [String], example: ['Pool', 'Sauna', '24/7 Access'] })
  amenities!: string[];
}
