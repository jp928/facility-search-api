export type MembershipType = 'basic' | 'premium' | 'elite';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  membershipType: MembershipType;
  memberSince: string;
}
