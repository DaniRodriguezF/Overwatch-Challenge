export type HeroRole = 'TANK' | 'DAMAGE' | 'SUPPORT';
export type UserRole = 'admin' | 'player';

export interface CurrentHero {
  heroId: string;
  heroName: string;
  heroRole: HeroRole;
  imageUrl: string;
  rolledAt: unknown;
}

export interface UserProfile {
  uid: string;
  username: string;
  displayName: string;
  role: UserRole;
  progress: Record<string, number>;
  losses?: Record<string, number>;
  completedCount: number;
  currentHero: CurrentHero | null;
}
