import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Facility, FacilitySchema } from './schemas/facility.schema';
import { FacilityRepository } from './facilities.repository';
import { FacilitiesService } from './facilities.service';
import { FacilitiesController } from './facilities.controller';

@Module({
  imports: [MongooseModule.forFeature([{ name: Facility.name, schema: FacilitySchema }])],
  controllers: [FacilitiesController],
  providers: [FacilityRepository, FacilitiesService],
  exports: [FacilitiesService, FacilityRepository],
})
export class FacilitiesModule {}
