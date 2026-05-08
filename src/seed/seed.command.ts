import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Logger } from '@nestjs/common';
import { Model } from 'mongoose';
import { readFile } from 'fs/promises';
import { resolve } from 'path';
import { SeedModule } from './seed.module';
import { Facility } from '../facilities/schemas/facility.schema';
import { tokenizeName } from '../facilities/tokenizer';

interface RawFacility {
  id: string;
  name: string;
  address: string;
  location: { latitude: number; longitude: number };
  facilities: string[];
}

const CHUNK_SIZE = 5000;
const ASSET_PATH = resolve(__dirname, '../../assets/facilities.json');

async function run(): Promise<void> {
  const logger = new Logger('Seed');
  const ctx = await NestFactory.createApplicationContext(SeedModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const model = ctx.get<Model<Facility>>(getModelToken(Facility.name));

    await model.syncIndexes();

    const raw = await readFile(ASSET_PATH, 'utf-8');
    const items: RawFacility[] = JSON.parse(raw);
    logger.log(`Loaded ${items.length} facilities from ${ASSET_PATH}`);

    let processed = 0;
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const chunk = items.slice(i, i + CHUNK_SIZE);
      const ops = chunk.map((f) => ({
        updateOne: {
          filter: { id: f.id },
          update: {
            $set: {
              id: f.id,
              name: f.name,
              address: f.address,
              location: f.location,
              amenities: f.facilities,
              amenitiesLower: f.facilities.map((a) => a.toLowerCase()),
              searchTokens: tokenizeName(f.name),
            },
          },
          upsert: true,
        },
      }));
      await model.bulkWrite(ops, { ordered: false });
      processed += chunk.length;
      logger.log(`Upserted ${processed}/${items.length}`);
    }

    logger.log('Seed complete');
  } finally {
    await ctx.close();
  }
}

run().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Seed failed:', err);
  process.exit(1);
});
