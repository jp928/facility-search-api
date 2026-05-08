import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type FacilityDocument = HydratedDocument<Facility>;

@Schema({ _id: false })
export class FacilityLocation {
  @Prop({ required: true, type: Number })
  latitude!: number;

  @Prop({ required: true, type: Number })
  longitude!: number;
}

const FacilityLocationSchema = SchemaFactory.createForClass(FacilityLocation);

@Schema({
  collection: 'facilities',
  timestamps: false,
  versionKey: false,
  toJSON: { virtuals: false },
  toObject: { virtuals: false },
})
export class Facility {
  @Prop({ required: true, unique: true, index: true })
  id!: string;

  @Prop({ required: true })
  name!: string;

  @Prop({ required: true })
  address!: string;

  @Prop({ required: true, type: FacilityLocationSchema })
  location!: FacilityLocation;

  @Prop({ required: true, type: [String], default: [] })
  amenities!: string[];

  @Prop({ required: true, type: [String], default: [] })
  amenitiesLower!: string[];

  @Prop({ required: true, type: [String], default: [] })
  searchTokens!: string[];
}

export const FacilitySchema = SchemaFactory.createForClass(Facility);

// Indexes are declared here (not via inline `index: true`) to avoid Mongoose's "duplicate
// schema index" runtime warning, and to make the multikey intent explicit.
FacilitySchema.index({ searchTokens: 1 });
FacilitySchema.index({ amenitiesLower: 1 });
