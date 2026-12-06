import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronForwardOutline,
  flameOutline,
  logOutOutline,
  peopleOutline,
  pulseOutline,
  shuffleOutline,
  sparklesOutline,
  trophyOutline,
} from 'ionicons/icons';
import type { ActivityEvent } from '../../models/activity.model';
import type { CurrentHero, HeroRole, UserProfile } from '../../models/user.model';
import { AuthService } from '../../services/auth';
import { HeroesService } from '../../services/heroes';

const ROLE_LABELS: Record<HeroRole, string> = {
  TANK: 'Tanque',
  DAMAGE: 'Daño',
  SUPPORT: 'Support',
};

@Component({
  selector: 'app-friends',
  templateUrl: './friends.page.html',
  styleUrls: ['./friends.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonContent,
    IonIcon,
  ],
})
export class FriendsPage {
  private authService = inject(AuthService);
  private heroesService = inject(HeroesService);
  private router = inject(Router);

  readonly currentUser = toSignal(this.authService.currentUserProfile$, {
    initialValue: null,
  });
  readonly players = toSignal(this.authService.getAllPlayers(), {
    initialValue: [],
  });
  readonly heroes = toSignal(this.heroesService.getHeroes(), {
    initialValue: [],
  });
  readonly recentActivity = toSignal(this.heroesService.getRecentActivity(10), {
    initialValue: [],
  });

  readonly failedImages = signal<Record<string, boolean>>({});

  private readonly heroImageMap = computed(() => {
    const map: Record<string, string> = {};
    for (const hero of this.heroes()) {
      if (hero.imageUrl?.trim()) {
        map[hero.id] = hero.imageUrl.trim();
      }
    }
    return map;
  });

  private readonly heroNameMap = computed(() => {
    const map: Record<string, string> = {};
    for (const hero of this.heroes()) {
      map[hero.id] = hero.name;
    }
    return map;
  });

  // Oculta cuentas admin del ranking y del feed
  readonly visiblePlayers = computed(() =>
    this.players().filter((p) => p.role !== 'admin')
  );

  readonly visibleActivity = computed(() => {
    const adminIds = new Set(
      this.players()
        .filter((p) => p.role === 'admin')
        .map((p) => p.uid)
    );
    return this.recentActivity().filter((ev) => !adminIds.has(ev.uid));
  });

  readonly totalHeroes = computed(() => this.heroes().length);

  readonly rankedPlayers = computed(() => {
    const heroCatalog = this.heroes();
    const heroIds = new Set(heroCatalog.map((h) => h.id));
    const namesMap = this.heroNameMap();

    return [...this.visiblePlayers()]
      .map((player) => {
        const progress = player.progress ?? {};
        const losses = player.losses ?? {};

        let completed = 0;
        let totalWins = 0;

        for (const [id, wins] of Object.entries(progress)) {
          if (heroIds.size === 0 || heroIds.has(id)) {
            const clamped = Math.min(2, wins ?? 0);
            totalWins += clamped;
            if (clamped >= 2) completed++;
          }
        }

        const totalLosses = Object.values(losses).reduce(
          (acc, val) => acc + (val ?? 0),
          0
        );

        const matchesPlayed = totalWins + totalLosses;
        const winrate =
          matchesPlayed > 0
            ? Math.round((totalWins / matchesPlayed) * 100)
            : 0;

        // Héroe maldito: el que acumula más derrotas sin haber completado 2/2
        let cursedHeroName: string | null = null;
        let maxCursedLosses = 0;

        for (const [id, lossCount] of Object.entries(losses)) {
          const wins = Math.min(2, progress[id] ?? 0);
          if (wins < 2 && (lossCount ?? 0) > maxCursedLosses) {
            maxCursedLosses = lossCount ?? 0;
            cursedHeroName = namesMap[id] ?? id;
          }
        }

        const total = this.totalHeroes();
        const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

        return {
          player,
          completed,
          totalWins,
          totalLosses,
          matchesPlayed,
          winrate,
          cursedHeroName,
          cursedHeroLosses: maxCursedLosses,
          percent,
        };
      })
      .sort((a, b) => {
        if (b.completed !== a.completed) return b.completed - a.completed;
        if (b.totalWins !== a.totalWins) return b.totalWins - a.totalWins;
        return a.player.displayName.localeCompare(b.player.displayName);
      });
  });

  constructor() {
    addIcons({
      chevronForwardOutline,
      flameOutline,
      logOutOutline,
      peopleOutline,
      pulseOutline,
      shuffleOutline,
      sparklesOutline,
      trophyOutline,
    });
  }

  getRoleLabel(role: HeroRole): string {
    return ROLE_LABELS[role];
  }

  getCurrentHeroImage(hero: CurrentHero): string {
    return hero.imageUrl?.trim() || this.heroImageMap()[hero.heroId] || '';
  }

  getHeroInitials(name: string): string {
    const parts = name
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .trim()
      .split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  canShowImage(url: string | undefined): boolean {
    const clean = url?.trim() ?? '';
    return Boolean(clean) && !this.failedImages()[clean];
  }

  onHeroImageError(url: string): void {
    const clean = url?.trim();
    if (!clean) return;
    this.failedImages.update((map) => ({ ...map, [clean]: true }));
  }

  getActivityIcon(ev: ActivityEvent): string {
    switch (ev.type) {
      case 'HERO_COMPLETED':
      case 'ROLE_COMPLETED':
        return 'trophy-outline';
      case 'WILDCARD_USED':
        return 'sparkles-outline';
      case 'TRAP_TRIGGERED':
        return 'shuffle-outline';
      default:
        return 'pulse-outline';
    }
  }

  isMe(player: UserProfile): boolean {
    return this.currentUser()?.uid === player.uid;
  }

  openFriendDetail(uid: string): void {
    this.router.navigate(['/tabs/friends', uid]);
  }

  async onLogout(): Promise<void> {
    await this.authService.logout();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}
