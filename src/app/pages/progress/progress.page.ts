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
  checkmarkCircle,
  closeOutline,
  logOutOutline,
  searchOutline,
  trophyOutline,
} from 'ionicons/icons';
import type { HeroRole } from '../../models/user.model';
import { AuthService } from '../../services/auth';
import { HeroesService } from '../../services/heroes';

type RoleFilter = 'ALL' | HeroRole;
type StatusFilter = 'ALL' | 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';

const ROLE_LABELS: Record<HeroRole, string> = {
  TANK: 'Tanque',
  DAMAGE: 'Daño',
  SUPPORT: 'Support',
};

@Component({
  selector: 'app-progress',
  templateUrl: './progress.page.html',
  styleUrls: ['./progress.page.scss'],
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
export class ProgressPage {
  private authService = inject(AuthService);
  private heroesService = inject(HeroesService);
  private router = inject(Router);

  readonly profile = toSignal(this.authService.currentUserProfile$, {
    initialValue: null,
  });
  readonly allHeroes = toSignal(this.heroesService.getHeroes(), {
    initialValue: [],
  });

  readonly selectedRole = signal<RoleFilter>('ALL');
  readonly selectedStatus = signal<StatusFilter>('ALL');
  readonly searchQuery = signal('');
  readonly failedImages = signal<Record<string, boolean>>({});

  readonly roleOptions: { id: RoleFilter; label: string; css: string }[] = [
    { id: 'ALL', label: 'Todos', css: 'all' },
    { id: 'TANK', label: 'Tanque', css: 'tank' },
    { id: 'DAMAGE', label: 'Daño', css: 'damage' },
    { id: 'SUPPORT', label: 'Support', css: 'support' },
  ];

  readonly statusOptions: { id: StatusFilter; label: string }[] = [
    { id: 'ALL', label: 'Todos' },
    { id: 'PENDING', label: 'Pendientes' },
    { id: 'IN_PROGRESS', label: '1/2' },
    { id: 'COMPLETED', label: 'Completados' },
  ];

  readonly totalHeroes = computed(() => this.allHeroes().length);

  readonly completedTotal = computed(() => {
    const progress = this.profile()?.progress ?? {};
    return this.allHeroes().filter((h) => (progress[h.id] ?? 0) >= 2).length;
  });

  readonly completionPercent = computed(() => {
    const total = this.totalHeroes();
    return total > 0 ? Math.round((this.completedTotal() / total) * 100) : 0;
  });

  readonly totalWinsCount = computed(() => {
    const progress = this.profile()?.progress ?? {};
    return this.allHeroes().reduce(
      (sum, h) => sum + Math.min(2, progress[h.id] ?? 0),
      0
    );
  });

  readonly totalLossesCount = computed(() => {
    const losses = this.profile()?.losses ?? {};
    return Object.values(losses).reduce((sum, count) => sum + (count ?? 0), 0);
  });

  readonly roleSummary = computed(() => {
    const heroes = this.allHeroes();
    const progress = this.profile()?.progress ?? {};
    const roles: HeroRole[] = ['TANK', 'DAMAGE', 'SUPPORT'];

    return roles.map((role) => {
      const list = heroes.filter((h) => h.role === role);
      const done = list.filter((h) => (progress[h.id] ?? 0) >= 2).length;
      return {
        role,
        label: ROLE_LABELS[role],
        done,
        total: list.length,
        css: role.toLowerCase(),
      };
    });
  });

  readonly filteredHeroes = computed(() => {
    const role = this.selectedRole();
    const status = this.selectedStatus();
    const query = this.searchQuery().trim().toLowerCase();
    const progress = this.profile()?.progress ?? {};

    return this.allHeroes().filter((hero) => {
      if (role !== 'ALL' && hero.role !== role) return false;
      if (query && !hero.name.toLowerCase().includes(query)) return false;

      const wins = progress[hero.id] ?? 0;
      if (status === 'PENDING' && wins >= 2) return false;
      if (status === 'IN_PROGRESS' && wins !== 1) return false;
      if (status === 'COMPLETED' && wins < 2) return false;

      return true;
    });
  });

  constructor() {
    addIcons({
      searchOutline,
      closeOutline,
      checkmarkCircle,
      trophyOutline,
      logOutOutline,
    });
  }

  getWins(heroId: string): number {
    return this.profile()?.progress?.[heroId] ?? 0;
  }

  getLosses(heroId: string): number {
    return this.profile()?.losses?.[heroId] ?? 0;
  }

  isCurrentHero(heroId: string): boolean {
    return this.profile()?.currentHero?.heroId === heroId;
  }

  getRoleLabel(role: HeroRole): string {
    return ROLE_LABELS[role];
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

  onSearchInput(event: Event): void {
    this.searchQuery.set((event.target as HTMLInputElement).value);
  }

  clearSearch(): void {
    this.searchQuery.set('');
  }

  async onLogout(): Promise<void> {
    await this.authService.logout();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}
