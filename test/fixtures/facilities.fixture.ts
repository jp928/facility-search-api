import { tokenizeName } from '../../src/facilities/tokenizer';

export interface FixtureFacility {
  id: string;
  name: string;
  address: string;
  location: { latitude: number; longitude: number };
  amenities: string[];
}

const RAW: FixtureFacility[] = [
  { id: 'fx-001', name: 'City Fitness Central', address: '123 Market St, Sydney', location: { latitude: -33.87, longitude: 151.2 }, amenities: ['Pool', 'Sauna', '24/7 Access'] },
  { id: 'fx-002', name: 'Suburban Strength', address: '456 High St, Parramatta', location: { latitude: -33.81, longitude: 151.0 }, amenities: ['Free Weights', '24/7 Access'] },
  { id: 'fx-003', name: 'Harbour View Wellness', address: '789 Beach Rd, Bondi', location: { latitude: -33.89, longitude: 151.27 }, amenities: ['Pool', 'Sauna', 'Pilates Studio'] },
  { id: 'fx-004', name: 'PowerLift Express', address: '321 Industrial Ave, Bankstown', location: { latitude: -33.91, longitude: 151.03 }, amenities: ['Free Weights', '24/7 Access'] },
  { id: 'fx-005', name: 'Zenith Health Club', address: '555 Main St, Chatswood', location: { latitude: -33.79, longitude: 151.18 }, amenities: ['Pool', 'Sauna', 'Yoga Classes', 'Spa'] },
  { id: 'fx-006', name: 'The Iron Den', address: '42 Smith St, Newtown', location: { latitude: -33.89, longitude: 151.17 }, amenities: ['Free Weights', 'Personal Training'] },
  { id: 'fx-007', name: 'FitLife 24/7', address: '100 George St, Penrith', location: { latitude: -33.75, longitude: 150.69 }, amenities: ['24/7 Access', 'Cardio Equipment'] },
  { id: 'fx-008', name: 'Aqua Fitness Centre', address: '88 Pool Lane, Manly', location: { latitude: -33.79, longitude: 151.28 }, amenities: ['Pool', 'Aqua Aerobics', 'Sauna'] },
  { id: 'fx-009', name: 'Surry Hills Boxing Club', address: '25 Crown St, Surry Hills', location: { latitude: -33.88, longitude: 151.21 }, amenities: ['Boxing Ring', 'Personal Training'] },
  { id: 'fx-010', name: 'CrossFit Sydney CBD', address: '301 Castlereagh St, Sydney', location: { latitude: -33.87, longitude: 151.21 }, amenities: ['CrossFit Equipment', 'Group Classes'] },
  { id: 'fx-011', name: 'Melbourne Central Fitness', address: '211 La Trobe St, Melbourne', location: { latitude: -37.81, longitude: 144.96 }, amenities: ['Pool', 'Sauna', '24/7 Access'] },
  { id: 'fx-012', name: 'Yarra Valley Yoga', address: '17 Vine St, Richmond', location: { latitude: -37.82, longitude: 144.99 }, amenities: ['Yoga Classes', 'Pilates Studio'] },
  { id: 'fx-013', name: 'St Kilda Beach Body', address: '5 Esplanade, St Kilda', location: { latitude: -37.86, longitude: 144.97 }, amenities: ['Pool', 'Cardio Equipment'] },
  { id: 'fx-014', name: 'Hardcore Lifters', address: '99 Workshop Rd, Footscray', location: { latitude: -37.8, longitude: 144.9 }, amenities: ['Free Weights', 'Powerlifting Equipment'] },
  { id: 'fx-015', name: 'CityClimb Indoor', address: '14 Block St, Sydney', location: { latitude: -33.87, longitude: 151.2 }, amenities: ['Climbing Wall', 'Group Classes'] },
  { id: 'fx-016', name: 'Northern Beaches Gym', address: '7 Pittwater Rd, Dee Why', location: { latitude: -33.75, longitude: 151.29 }, amenities: ['Pool', 'Sauna'] },
  { id: 'fx-017', name: 'Inner West Pilates', address: '120 King St, Newtown', location: { latitude: -33.89, longitude: 151.18 }, amenities: ['Pilates Studio', 'Yoga Classes'] },
  { id: 'fx-018', name: 'Southside Spin', address: '44 Cycle Lane, Brighton', location: { latitude: -37.92, longitude: 144.99 }, amenities: ['Spin Studio', 'Group Classes'] },
  { id: 'fx-019', name: 'Eastside Strength', address: '66 Oxford St, Paddington', location: { latitude: -33.88, longitude: 151.23 }, amenities: ['Free Weights', 'Personal Training'] },
  { id: 'fx-020', name: 'Western Suburbs Aquatic', address: '11 Olympic Way, Homebush', location: { latitude: -33.85, longitude: 151.07 }, amenities: ['Pool', 'Sauna', 'Aqua Aerobics'] },
];

export const facilityFixtures = RAW.map((f) => ({
  ...f,
  amenitiesLower: f.amenities.map((a) => a.toLowerCase()),
  searchTokens: tokenizeName(f.name),
}));
