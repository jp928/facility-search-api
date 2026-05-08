import { Injectable, NotFoundException } from '@nestjs/common';
import { FacilityRepository, CandidateProjection } from './facilities.repository';
import { CacheService } from '../cache/cache.service';
import { tokenizeQuery } from './tokenizer';
import { CACHE_KEY_PREFIX, CACHE_TTL_SECONDS, SEARCH } from './facilities.constants';
import { FacilitySummaryDto } from './dto/facility-summary.dto';
import { FacilityDetailDto } from './dto/facility-detail.dto';
import { PaginatedResponseDto } from './dto/paginated-response.dto';

export interface SearchInput {
  q: string | undefined;
  amenities: string[];
  page?: number;
  limit?: number;
}

type ResolvedSearchInput = SearchInput & { page: number; limit: number };

@Injectable()
export class FacilitiesService {
  constructor(
    private readonly repo: FacilityRepository,
    private readonly cache: CacheService,
  ) {}

  async search(input: SearchInput): Promise<PaginatedResponseDto<FacilitySummaryDto>> {
    const resolved: ResolvedSearchInput = {
      ...input,
      page: input.page ?? SEARCH.DEFAULT_PAGE,
      limit: input.limit ?? SEARCH.DEFAULT_LIMIT,
    };
    const key = `${CACHE_KEY_PREFIX.SEARCH}:${this.cache.hashSearchKey(resolved)}`;
    return this.cache.wrap(key, () => this.searchUncached(resolved), CACHE_TTL_SECONDS.SEARCH);
  }

  async findById(id: string): Promise<FacilityDetailDto> {
    const key = `${CACHE_KEY_PREFIX.DETAIL}:${id}`;
    return this.cache.wrap(key, () => this.findByIdUncached(id), CACHE_TTL_SECONDS.DETAIL);
  }

  private async searchUncached(
    input: ResolvedSearchInput,
  ): Promise<PaginatedResponseDto<FacilitySummaryDto>> {
    const nameTerms = tokenizeQuery(input.q);
    const amenitiesLower = input.amenities.map((a) => a.toLowerCase()).sort();

    const candidates = await this.repo.searchCandidates(
      { nameTerms, amenitiesLower },
      { maxCandidates: SEARCH.MAX_CANDIDATES },
    );

    const scored = candidates
      .map((c) => ({ candidate: c, score: this.scoreCandidate(c, nameTerms) }))
      .sort((a, b) => b.score - a.score || a.candidate.name.localeCompare(b.candidate.name));

    const total = scored.length;
    const offset = (input.page - 1) * input.limit;
    const page = scored.slice(offset, offset + input.limit);

    return {
      data: page.map(({ candidate, score }) => ({
        id: candidate.id,
        name: candidate.name,
        address: candidate.address,
        score,
      })),
      page: input.page,
      pageSize: input.limit,
      total,
      hasMore: offset + input.limit < total,
    };
  }

  private async findByIdUncached(id: string): Promise<FacilityDetailDto> {
    const found = await this.repo.findById(id);
    if (!found) {
      throw new NotFoundException(`Facility ${id} not found`);
    }
    return {
      id: found.id,
      name: found.name,
      address: found.address,
      location: found.location,
      amenities: found.amenities,
    };
  }

  private scoreCandidate(candidate: CandidateProjection, nameTerms: string[]): number {
    if (nameTerms.length === 0) return 0;
    const tokens = new Set(candidate.searchTokens);
    let score = 0;
    for (const term of nameTerms) {
      if (tokens.has(term)) score += 1;
    }
    return score;
  }
}
