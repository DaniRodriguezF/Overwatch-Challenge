import type { HeroRole } from './user.model';

export interface Hero {
  id: string;
  name: string;
  role: HeroRole;
  imageUrl: string;
  active: boolean;
}