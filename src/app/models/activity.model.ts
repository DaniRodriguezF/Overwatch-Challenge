import type { HeroRole } from './user.model';

export interface RouletteConfig {
  wildcardChance: number; // Decimal entre 0 y 1 (ej. 0.04 = 4%)
  trapChance: number;     // Decimal entre 0 y 1 (ej. 0.06 = 6%)
}

export const DEFAULT_ROULETTE_CONFIG: RouletteConfig = {
  wildcardChance: 0.04,
  trapChance: 0.06,
};

export type ActivityType =
  | 'HERO_COMPLETED'
  | 'ROLE_COMPLETED'
  | 'WILDCARD_USED'
  | 'TRAP_TRIGGERED';

export interface ActivityEvent {
  id?: string;
  type: ActivityType;
  uid: string;
  displayName: string;
  heroId?: string;
  heroName?: string;
  heroRole?: HeroRole;
  secondaryHeroName?: string; // Para Engaño (el personaje falso inicial)
  message: string;
  createdAt?: unknown;
}
