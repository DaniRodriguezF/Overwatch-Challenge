import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  checkmarkCircle,
  flameOutline,
  trophyOutline,
} from 'ionicons/icons';
import { of, switchMap } from 'rxjs';
import type { CurrentHero, HeroRole } from '../../models/user.model';
import { AuthService } from '../../services/auth';
import { HeroesService } from '../../services/heroes';

type RoleFilter = 'ALL' | HeroRole;
type StatusFilter = 'ALL' | 'PENDING' | 'COMPLETED';

const ROLE_LABELS: Record<HeroRole, string> = {
  TANK: 'Tanque',
  DAMAGE: 'Daño',
  SUPPORT: 'Support',
};

@Component({
  selector: 'app-friend-detail',
  templateUrl: './friend-detail.page.html',
  styleUrls: ['./friend-detail.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonBackButton,
    IonContent,
    IonIcon,
    IonSpinner,
  ],
})
export class FriendDetailPage {
  private route = inject(ActivatedRoute);
  private authService = inject(AuthService);
  private heroesService = inject(HeroesService);

  readonly friend = toSignal(
    this.route.paramMap.pipe(
      switchMap((params) => {
        const uid = params.get('uid');
        return uid ? this.authService.getPlayerById(uid) : of(null);
      })
    ),
    { initialValue: undefined }
  );

  readonly allHeroes = toSignal(this.heroesService.getHeroes(), {
    initialValue: [],
  });

  readonly selectedRole = signal<RoleFilter>('ALL');
  readonly selectedStatus = signal<StatusFilter>('ALL');
  readonly failedImages = signal<Record<string, boolean>>({});

  readonly roleOptions: { id: RoleFilter; label: string; css: string }[] = [
    { id: 'ALL', label: 'Todos', css: 'all' },
    { id: 'TANK', label: 'Tanque', css: 'tank' },
    { id: 'DAMAGE', label: 'Daño', css: 'damage' },
    { id: 'SUPPORT', label: 'Support', css: 'support' },
  ];

  readonly statusOptions: { id: StatusFilter; label: string }[] = [
    { id: 'ALL', label: 'Todos' },
    { id: 'PENDING', label: 'Le faltan' },
    { id: 'COMPLETED', label: 'Completados' },
  ];

  private readonly heroImageMap = computed(() => {
    const map: Record<string, string> = {};
    for (const hero of this.allHeroes()) {
      if (hero.imageUrl?.trim()) {
        map[hero.id] = hero.imageUrl.trim();
      }
    }
    return map;
  });

  private readonly heroNameMap = computed(() => {
    const map: Record<string, string> = {};
    for (const hero of this.allHeroes()) {
      map[hero.id] = hero.name;
    }
    return map;
  });

  readonly completedTotal = computed(() => {
    const progress = this.friend()?.progress ?? {};
    return this.allHeroes().filter((h) => (progress[h.id] ?? 0) >= 2).length;
  });

  readonly completionPercent = computed(() => {
    const total = this.allHeroes().length;
    return total > 0 ? Math.round((this.completedTotal() / total) * 100) : 0;
  });

  readonly totalWins = computed(() => {
    const progress = this.friend()?.progress ?? {};
    return this.allHeroes().reduce(
      (sum, h) => sum + Math.min(2, progress[h.id] ?? 0),
      0
    );
  });

  readonly totalLosses = computed(() => {
    const losses = this.friend()?.losses ?? {};
    return Object.values(losses).reduce((sum, count) => sum + (count ?? 0), 0);
  });

  readonly matchesPlayed = computed(
    () => this.totalWins() + this.totalLosses()
  );

  readonly winratePercent = computed(() => {
    const played = this.matchesPlayed();
    return played > 0 ? Math.round((this.totalWins() / played) * 100) : 0;
  });

  readonly cursedHero = computed<{ name: string; losses: number } | null>(
    () => {
      const progress = this.friend()?.progress ?? {};
      const losses = this.friend()?.losses ?? {};
      const names = this.heroNameMap();

      let bestName: string | null = null;
      let maxLosses = 0;

      for (const [id, lossCount] of Object.entries(losses)) {
        const wins = Math.min(2, progress[id] ?? 0);
        if (wins < 2 && (lossCount ?? 0) > maxLosses) {
          maxLosses = lossCount ?? 0;
          bestName = names[id] ?? id;
        }
      }

      return bestName ? { name: bestName, losses: maxLosses } : null;
    }
  );

  readonly filteredHeroes = computed(() => {
    const role = this.selectedRole();
    const status = this.selectedStatus();
    const progress = this.friend()?.progress ?? {};

    return this.allHeroes().filter((hero) => {
      if (role !== 'ALL' && hero.role !== role) return false;

      const wins = progress[hero.id] ?? 0;
      if (status === 'PENDING' && wins >= 2) return false;
      if (status === 'COMPLETED' && wins < 2) return false;

      return true;
    });
  });

  constructor() {
    addIcons({
      checkmarkCircle,
      flameOutline,
      trophyOutline,
    });
  }

  getWins(heroId: string): number {
    return this.friend()?.progress?.[heroId] ?? 0;
  }

  getLosses(heroId: string): number {
    return this.friend()?.losses?.[heroId] ?? 0;
  }

  getRoleLabel(role: HeroRole): string {
    return ROLE_LABELS[role];
  }

  getActiveHeroImage(active: CurrentHero): string {
    return active.imageUrl?.trim() || this.heroImageMap()[active.heroId] || '';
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
}
