import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Facility, FacilityDocument } from './schemas/facility.schema';
import { SEARCH } from './facilities.constants';

// Mongoose 9 no longer exports `FilterQuery`; the equivalent internal type
// is `QueryFilter<T>` and is not part of the public surface. Using a plain
// record keeps the local clause typing simple while still being accepted by
// `Model.find()`'s filter parameter.
type FacilityFilterClause = Record<string, unknown>;

export interface SearchCriteria {
  nameTerms: string[];
  amenitiesLower: string[];
}

export interface SearchOptions {
  maxCandidates?: number;
}

export interface CandidateProjection {
  id: string;
  name: string;
  address: string;
  searchTokens: string[];
}

@Injectable()
export class FacilityRepository {
  constructor(
    @InjectModel(Facility.name) private readonly model: Model<FacilityDocument>,
  ) {}

  async findById(id: string): Promise<Facility | null> {
    return this.model.findOne({ id }).lean<Facility>().exec();
  }

  async searchCandidates(
    criteria: SearchCriteria,
    options: SearchOptions = {},
  ): Promise<CandidateProjection[]> {
    const { nameTerms, amenitiesLower } = criteria;
    if (nameTerms.length === 0 && amenitiesLower.length === 0) return [];

    const clauses: FacilityFilterClause[] = [];
    if (nameTerms.length > 0) clauses.push({ searchTokens: { $in: nameTerms } });
    if (amenitiesLower.length > 0) clauses.push({ amenitiesLower: { $all: amenitiesLower } });

    const filter: FacilityFilterClause = clauses.length === 1 ? clauses[0] : { $and: clauses };
    const max = options.maxCandidates ?? SEARCH.MAX_CANDIDATES;

    return this.model
      .find(filter, { _id: 0, id: 1, name: 1, address: 1, searchTokens: 1 })
      .limit(max)
      .lean<CandidateProjection[]>()
      .exec();
  }
}
