import { Injectable, NgZone, inject } from '@angular/core';
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Observable, shareReplay } from 'rxjs';
import { INITIAL_HEROES } from '../data/heroes-seed';
import { firebaseDb } from '../firebase';
import {
  DEFAULT_ROULETTE_CONFIG,
  type ActivityEvent,
  type RouletteConfig,
} from '../models/activity.model';
import type { Hero } from '../models/hero.model';
import type { CurrentHero, HeroRole } from '../models/user.model';

interface OverfastHero {
  key: string;
  name: string;
  portrait: string;
  role: string;
}

const OVERFAST_ROLE_MAP: Record<string, HeroRole> = {
  tank: 'TANK',
  damage: 'DAMAGE',
  support: 'SUPPORT',
};

@Injectable({
  providedIn: 'root',
})
export class HeroesService {
  private ngZone = inject(NgZone);

  private readonly rouletteConfig$ = new Observable<RouletteConfig>(
    (subscriber) => {
      const configRef = doc(firebaseDb, 'config/roulette');
      return onSnapshot(
        configRef,
        (snap) => {
          const data = snap.exists()
            ? (snap.data() as Partial<RouletteConfig>)
            : null;
          const config: RouletteConfig = {
            wildcardChance:
              typeof data?.wildcardChance === 'number'
                ? Math.max(0, Math.min(1, data.wildcardChance))
                : DEFAULT_ROULETTE_CONFIG.wildcardChance,
            trapChance:
              typeof data?.trapChance === 'number'
                ? Math.max(0, Math.min(1, data.trapChance))
                : DEFAULT_ROULETTE_CONFIG.trapChance,
          };
          this.ngZone.run(() => subscriber.next(config));
        },
        () => {
          this.ngZone.run(() => subscriber.next(DEFAULT_ROULETTE_CONFIG));
        }
      );
    }
  ).pipe(shareReplay({ bufferSize: 1, refCount: true }));

  getHeroes(): Observable<Hero[]> {
    return new Observable<Hero[]>((subscriber) => {
      const heroesCol = collection(firebaseDb, 'heroes');
      const q = query(heroesCol, orderBy('name', 'asc'));

      return onSnapshot(
        q,
        (snap) => {
          const heroes = snap.docs
            .map((d) => d.data() as Hero)
            .filter((h) => h.active !== false);
          this.ngZone.run(() => subscriber.next(heroes));
        },
        (error) => this.ngZone.run(() => subscriber.error(error))
      );
    });
  }

  getRouletteConfig(): Observable<RouletteConfig> {
    return this.rouletteConfig$;
  }

  async saveRouletteConfig(config: RouletteConfig): Promise<void> {
    const configRef = doc(firebaseDb, 'config/roulette');
    await setDoc(
      configRef,
      {
        wildcardChance: Math.max(0, Math.min(1, config.wildcardChance)),
        trapChance: Math.max(0, Math.min(1, config.trapChance)),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  getRecentActivity(maxItems = 10): Observable<ActivityEvent[]> {
    return new Observable<ActivityEvent[]>((subscriber) => {
      const activityCol = collection(firebaseDb, 'activity');
      const q = query(
        activityCol,
        orderBy('createdAt', 'desc'),
        limit(maxItems)
      );

      return onSnapshot(
        q,
        (snap) => {
          const events = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ActivityEvent, 'id'>),
          }));
          this.ngZone.run(() => subscriber.next(events));
        },
        () => this.ngZone.run(() => subscriber.next([]))
      );
    });
  }

  async logActivity(
    event: Omit<ActivityEvent, 'id' | 'createdAt'>
  ): Promise<void> {
    try {
      const activityCol = collection(firebaseDb, 'activity');
      await addDoc(activityCol, {
        ...event,
        createdAt: serverTimestamp(),
      });
    } catch {
      // No interrumpe el flujo principal si falla el registro del feed
    }
  }

  async seedInitialHeroes(): Promise<number> {
    const batch = writeBatch(firebaseDb);
    for (const hero of INITIAL_HEROES) {
      const heroRef = doc(firebaseDb, `heroes/${hero.id}`);
      batch.set(heroRef, hero, { merge: true });
    }
    await batch.commit();
    return INITIAL_HEROES.length;
  }

  async syncHeroesFromOverfast(): Promise<number> {
    const response = await fetch('https://overfast-api.tekrop.fr/heroes');
    if (!response.ok) {
      throw new Error(`HTTP_${response.status}`);
    }

    const data = (await response.json()) as OverfastHero[];
    const batch = writeBatch(firebaseDb);
    let count = 0;

    for (const item of data) {
      const mappedRole = OVERFAST_ROLE_MAP[item.role?.toLowerCase()];
      if (!item.key || !item.name || !mappedRole) continue;

      const hero: Hero = {
        id: item.key,
        name: item.name,
        role: mappedRole,
        imageUrl: item.portrait ?? '',
        active: true,
      };

      const heroRef = doc(firebaseDb, `heroes/${hero.id}`);
      batch.set(heroRef, hero, { merge: true });
      count++;
    }

    if (count === 0) {
      throw new Error('NO_HEROES_FOUND');
    }

    await batch.commit();
    return count;
  }

  async addHero(name: string, role: HeroRole, imageUrl = ''): Promise<Hero> {
    const cleanName = name.trim();
    const id = cleanName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    if (!id) {
      throw new Error('HERO_NAME_INVALID');
    }

    const hero: Hero = {
      id,
      name: cleanName,
      role,
      imageUrl: imageUrl.trim(),
      active: true,
    };

    const heroRef = doc(firebaseDb, `heroes/${id}`);
    await setDoc(heroRef, hero, { merge: true });
    return hero;
  }

  async setCurrentHero(uid: string, hero: Hero | null): Promise<void> {
    const userRef = doc(firebaseDb, `users/${uid}`);
    const payload: CurrentHero | null = hero
      ? {
          heroId: hero.id,
          heroName: hero.name,
          heroRole: hero.role,
          imageUrl: hero.imageUrl ?? '',
          rolledAt: serverTimestamp(),
        }
      : null;

    await updateDoc(userRef, { currentHero: payload });
  }

  async updateHeroWins(
    uid: string,
    currentProgress: Record<string, number>,
    heroId: string,
    delta: 1 | -1,
    currentHeroId?: string | null,
    clearCurrentHero = false
  ): Promise<number> {
    const currentWins = currentProgress[heroId] ?? 0;
    const nextWins = Math.max(0, Math.min(2, currentWins + delta));

    const updatedProgress: Record<string, number> = {
      ...currentProgress,
      [heroId]: nextWins,
    };

    const completedCount = Object.values(updatedProgress).filter(
      (wins) => wins >= 2
    ).length;

    const updatePayload: Record<string, unknown> = {
      progress: updatedProgress,
      completedCount,
    };

    if (clearCurrentHero || (nextWins >= 2 && currentHeroId === heroId)) {
      updatePayload['currentHero'] = null;
    }

    const userRef = doc(firebaseDb, `users/${uid}`);
    await updateDoc(userRef, updatePayload);

    return nextWins;
  }

  async updateHeroLosses(
    uid: string,
    currentLosses: Record<string, number> | undefined,
    heroId: string,
    delta: 1 | -1,
    clearCurrentHero = false
  ): Promise<number> {
    const safeLosses = currentLosses ?? {};
    const prev = safeLosses[heroId] ?? 0;
    const next = Math.max(0, prev + delta);

    const updatedLosses: Record<string, number> = {
      ...safeLosses,
      [heroId]: next,
    };

    const updatePayload: Record<string, unknown> = {
      losses: updatedLosses,
    };

    if (clearCurrentHero) {
      updatePayload['currentHero'] = null;
    }

    const userRef = doc(firebaseDb, `users/${uid}`);
    await updateDoc(userRef, updatePayload);

    return next;
  }
}
