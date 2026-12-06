import {
  Component,
  type ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  IonButton,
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
  banOutline,
  checkmarkOutline,
  chevronDownOutline,
  chevronUpOutline,
  closeOutline,
  logOutOutline,
  playOutline,
  refreshOutline,
  searchOutline,
  shuffleOutline,
  sparklesOutline,
  trophyOutline,
  volumeHighOutline,
  volumeMuteOutline,
} from 'ionicons/icons';
import { DEFAULT_ROULETTE_CONFIG } from '../../models/activity.model';
import type { Hero } from '../../models/hero.model';
import type { HeroRole } from '../../models/user.model';
import { AuthService } from '../../services/auth';
import { HeroesService } from '../../services/heroes';

type RoleFilter = 'ALL' | HeroRole;

type WheelSlice =
  | { kind: 'HERO'; hero: Hero }
  | { kind: 'WILDCARD' };

interface TrapState {
  phase: 'preview' | 'triggered';
  fakeHero: Hero;
}

interface CelebrationBanner {
  title: string;
  subtitle: string;
  isRoleComplete: boolean;
}

interface ConfettiPiece {
  id: number;
  x: number;
  delay: number;
  duration: number;
  size: number;
  color: string;
  drift: number;
  rotate: number;
}

const CONFETTI_COLORS = [
  '#f08c00',
  '#fbbf24',
  '#22c55e',
  '#60a5fa',
  '#f87171',
  '#f1f5f9',
];

const ROLE_PALETTES: Record<HeroRole, string[]> = {
  TANK: ['#2b5ea7', '#214882', '#3770c4', '#1b3b6b'],
  DAMAGE: ['#b83b3b', '#912b2b', '#cc4949', '#782222'],
  SUPPORT: ['#248257', '#1b6643', '#2e9c6a', '#144d33'],
};

const ROLE_LABELS: Record<HeroRole, string> = {
  TANK: 'Tanque',
  DAMAGE: 'Daño',
  SUPPORT: 'Support',
};

@Component({
  selector: 'app-roulette',
  templateUrl: './roulette.page.html',
  styleUrls: ['./roulette.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonContent,
    IonIcon,
    IonSpinner,
  ],
})
export class RoulettePage implements OnDestroy {
  private authService = inject(AuthService);
  private heroesService = inject(HeroesService);
  private router = inject(Router);

  readonly MAX_BANS = 5;

  private canvasEl = signal<HTMLCanvasElement | null>(null);
  private pointerEl: HTMLElement | null = null;
  private wheelStageEl: HTMLElement | null = null;

  private wheelSize = signal(this.computeWheelSize());
  private currentRotation = 0;
  private pointerBounce = 0;
  private animationFrameId: number | null = null;
  private activeTimeouts: ReturnType<typeof setTimeout>[] = [];
  private audioCtx: AudioContext | null = null;

  @ViewChild('wheelCanvas')
  set wheelCanvas(el: ElementRef<HTMLCanvasElement> | undefined) {
    this.canvasEl.set(el?.nativeElement ?? null);
  }

  @ViewChild('wheelPointer')
  set wheelPointer(el: ElementRef<HTMLElement> | undefined) {
    this.pointerEl = el?.nativeElement ?? null;
  }

  @ViewChild('wheelStage')
  set wheelStage(el: ElementRef<HTMLElement> | undefined) {
    this.wheelStageEl = el?.nativeElement ?? null;
  }

  readonly profile = toSignal(this.authService.currentUserProfile$, {
    initialValue: null,
  });
  readonly allHeroes = toSignal(this.heroesService.getHeroes(), {
    initialValue: [],
  });
  readonly rouletteConfig = toSignal(this.heroesService.getRouletteConfig(), {
    initialValue: DEFAULT_ROULETTE_CONFIG,
  });

  readonly wildcardChance = computed(
    () => this.rouletteConfig().wildcardChance
  );
  readonly trapChance = computed(() => this.rouletteConfig().trapChance);

  readonly selectedRole = signal<RoleFilter>('ALL');
  readonly isSpinning = signal(false);
  readonly isTensionZone = signal(false);
  readonly isSavingResult = signal(false);
  readonly soundEnabled = signal(true);
  readonly failedImages = signal<Record<string, boolean>>({});
  readonly liveSlice = signal<WheelSlice | null>(null);
  readonly notice = signal<{
    type: 'win' | 'loss' | 'done' | 'wildcard' | 'trap';
    text: string;
  } | null>(null);

  // Celebración (banner + confeti ligero)
  readonly celebration = signal<CelebrationBanner | null>(null);
  readonly confettiPieces = signal<ConfettiPiece[]>([]);

  // Estado de Comodín y Trampa
  readonly wildcardActive = signal(false);
  readonly wildcardSearch = signal('');
  readonly trapState = signal<TrapState | null>(null);

  // Estado de Modo Ranked (bans por partida)
  readonly rankedMode = signal(false);
  readonly showBanPicker = signal(false);
  readonly banSearch = signal('');
  readonly bannedHeroIds = signal<string[]>([]);

  readonly roleOptions: { id: RoleFilter; label: string; css: string }[] = [
    { id: 'ALL', label: 'Todos', css: 'all' },
    { id: 'TANK', label: 'Tanque', css: 'tank' },
    { id: 'DAMAGE', label: 'Daño', css: 'damage' },
    { id: 'SUPPORT', label: 'Support', css: 'support' },
  ];

  readonly hasActiveHero = computed(
    () =>
      this.profile()?.currentHero !== null &&
      this.profile()?.currentHero !== undefined
  );

  readonly isLocked = computed(
    () =>
      this.isSpinning() ||
      this.hasActiveHero() ||
      this.wildcardActive() ||
      this.trapState() !== null
  );

  readonly currentHeroImageUrl = computed(() => {
    const current = this.profile()?.currentHero;
    if (!current) return '';
    if (current.imageUrl?.trim()) return current.imageUrl.trim();
    const match = this.allHeroes().find((h) => h.id === current.heroId);
    return match?.imageUrl?.trim() ?? '';
  });

  readonly heroesInRole = computed(() => {
    const role = this.selectedRole();
    const heroes = this.allHeroes();
    return role === 'ALL' ? heroes : heroes.filter((h) => h.role === role);
  });

  readonly pendingHeroesInRole = computed(() => {
    const progress = this.profile()?.progress ?? {};
    return this.heroesInRole().filter((hero) => (progress[hero.id] ?? 0) < 2);
  });

  readonly bannedHeroes = computed(() => {
    const ids = new Set(this.bannedHeroIds());
    return this.allHeroes().filter((h) => ids.has(h.id));
  });

  readonly eligibleHeroes = computed(() => {
    const pending = this.pendingHeroesInRole();
    if (!this.rankedMode() || this.bannedHeroIds().length === 0) {
      return pending;
    }
    const bannedSet = new Set(this.bannedHeroIds());
    return pending.filter((hero) => !bannedSet.has(hero.id));
  });

  readonly wheelSlices = computed<WheelSlice[]>(() => {
    const heroes = this.eligibleHeroes();
    if (heroes.length < 2) return [];
    return [
      ...heroes.map((hero): WheelSlice => ({ kind: 'HERO', hero })),
      { kind: 'WILDCARD' },
    ];
  });

  readonly banPickerHeroes = computed(() => {
    const query = this.banSearch().trim().toLowerCase();
    return this.pendingHeroesInRole().filter((hero) =>
      query ? hero.name.toLowerCase().includes(query) : true
    );
  });

  readonly wildcardHeroes = computed(() => {
    const query = this.wildcardSearch().trim().toLowerCase();
    return this.eligibleHeroes().filter((hero) =>
      query ? hero.name.toLowerCase().includes(query) : true
    );
  });

  readonly banLimitReached = computed(
    () => this.bannedHeroIds().length >= this.MAX_BANS
  );

  readonly roleCompletedCount = computed(() => {
    const progress = this.profile()?.progress ?? {};
    return this.heroesInRole().filter((hero) => (progress[hero.id] ?? 0) >= 2)
      .length;
  });

  readonly currentHeroWins = computed(() => {
    const current = this.profile()?.currentHero;
    if (!current) return 0;
    return this.profile()?.progress?.[current.heroId] ?? 0;
  });

  readonly currentHeroLosses = computed(() => {
    const current = this.profile()?.currentHero;
    if (!current) return 0;
    return this.profile()?.losses?.[current.heroId] ?? 0;
  });

  constructor() {
    addIcons({
      banOutline,
      checkmarkOutline,
      chevronDownOutline,
      chevronUpOutline,
      closeOutline,
      refreshOutline,
      playOutline,
      searchOutline,
      shuffleOutline,
      sparklesOutline,
      trophyOutline,
      logOutOutline,
      volumeHighOutline,
      volumeMuteOutline,
    });

    effect(() => {
      const canvas = this.canvasEl();
      const slices = this.wheelSlices();
      const size = this.wheelSize();
      if (
        canvas &&
        slices.length > 1 &&
        !this.isSpinning() &&
        this.trapState() === null
      ) {
        const activeIndex = this.getSliceIndexAtPointer(
          this.currentRotation,
          slices.length
        );
        this.drawWheel(canvas, slices, this.currentRotation, size, activeIndex);
      }
    });
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.wheelSize.set(this.computeWheelSize());
  }

  ngOnDestroy(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
    }
    this.clearScheduledTimeouts();
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  private scheduleTimeout(callback: () => void, delayMs: number): void {
    const id = setTimeout(() => {
      this.activeTimeouts = this.activeTimeouts.filter((t) => t !== id);
      callback();
    }, delayMs);
    this.activeTimeouts.push(id);
  }

  private clearScheduledTimeouts(): void {
    for (const id of this.activeTimeouts) {
      clearTimeout(id);
    }
    this.activeTimeouts = [];
  }

  private triggerCelebration(
    title: string,
    subtitle: string,
    isRoleComplete: boolean
  ): void {
    const count = isRoleComplete ? 36 : 22;
    const pieces: ConfettiPiece[] = Array.from({ length: count }, (_, idx) => ({
      id: idx + Math.floor(Math.random() * 100000),
      x: Math.round(6 + Math.random() * 88),
      delay: Math.round(Math.random() * 260),
      duration: Math.round(1350 + Math.random() * 750),
      size: Math.round(6 + Math.random() * 6),
      color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
      drift: Math.round(-45 + Math.random() * 90),
      rotate: Math.round(240 + Math.random() * 480),
    }));

    this.confettiPieces.set(pieces);
    this.celebration.set({ title, subtitle, isRoleComplete });

    this.scheduleTimeout(() => {
      this.confettiPieces.set([]);
    }, 2400);

    this.scheduleTimeout(() => {
      this.celebration.set(null);
    }, isRoleComplete ? 5200 : 3800);
  }

  dismissCelebration(): void {
    this.celebration.set(null);
    this.confettiPieces.set([]);
  }

  private computeWheelSize(): number {
    if (typeof window === 'undefined') return 340;
    const widthBased = window.innerWidth - 20;
    const heightBased = window.innerHeight - 230;
    const available = Math.min(widthBased, Math.max(300, heightBased));
    return Math.max(296, Math.min(440, Math.round(available)));
  }

  private scrollWheelIntoView(): void {
    this.wheelStageEl?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }

  toggleSound(): void {
    this.soundEnabled.update((on) => !on);
  }

  private ensureAudioContext(): AudioContext | null {
    if (!this.soundEnabled() || typeof window === 'undefined') return null;

    try {
      if (!this.audioCtx) {
        const AudioCtx =
          window.AudioContext ||
          (window as Window & { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return null;
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  private playTickSound(progress: number): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      const baseFreq = 680 + progress * 420;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.028);

      const volume = 0.055 + progress * 0.045;
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.035);
    } catch {
      // Ignora si el navegador bloquea el audio
    }
  }

  private playLandSound(
    kind: 'HERO' | 'WILDCARD' | 'TRAP' | 'COMPLETE'
  ): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const notes =
        kind === 'WILDCARD' || kind === 'COMPLETE'
          ? [523.25, 659.25, 783.99, 1046.5]
          : kind === 'TRAP'
            ? [380, 270]
            : [523.25, 659.25];

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + idx * (kind === 'TRAP' ? 0.11 : 0.075);
        const dur =
          kind === 'WILDCARD' || kind === 'COMPLETE' ? 0.24 : 0.16;

        osc.type = kind === 'TRAP' ? 'sawtooth' : 'sine';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(kind === 'TRAP' ? 0.05 : 0.08, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.01);
      });
    } catch {
      // Ignora si el navegador bloquea el audio
    }
  }

  private setPointerAngle(deg: number): void {
    if (!this.pointerEl) return;
    this.pointerEl.style.transform = `rotate(${deg.toFixed(1)}deg)`;
  }

  private getSliceIndexAtPointer(rotation: number, count: number): number {
    const twoPi = Math.PI * 2;
    const sliceAngle = twoPi / count;
    const rel = (((1.5 * Math.PI - rotation) % twoPi) + twoPi) % twoPi;
    return Math.floor(rel / sliceAngle) % count;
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

  getHeroWins(heroId: string): number {
    return this.profile()?.progress?.[heroId] ?? 0;
  }

  getHeroLosses(heroId: string): number {
    return this.profile()?.losses?.[heroId] ?? 0;
  }

  selectRole(role: RoleFilter): void {
    if (this.isLocked() || this.selectedRole() === role) return;
    this.selectedRole.set(role);
    this.notice.set(null);
    this.liveSlice.set(null);
    this.currentRotation = 0;
  }

  toggleRankedMode(): void {
    if (this.isLocked()) return;

    const next = !this.rankedMode();
    this.rankedMode.set(next);

    if (next) {
      this.showBanPicker.set(true);
    } else {
      this.clearBans();
      this.showBanPicker.set(false);
    }
  }

  toggleBanPicker(): void {
    if (this.isLocked()) return;
    this.showBanPicker.update((open) => !open);
  }

  onBanSearchInput(event: Event): void {
    this.banSearch.set((event.target as HTMLInputElement).value);
  }

  clearBanSearch(): void {
    this.banSearch.set('');
  }

  onWildcardSearchInput(event: Event): void {
    this.wildcardSearch.set((event.target as HTMLInputElement).value);
  }

  clearWildcardSearch(): void {
    this.wildcardSearch.set('');
  }

  isBanned(heroId: string): boolean {
    return this.bannedHeroIds().includes(heroId);
  }

  toggleBanHero(heroId: string): void {
    if (this.isLocked()) return;

    const current = this.bannedHeroIds();
    if (current.includes(heroId)) {
      this.bannedHeroIds.set(current.filter((id) => id !== heroId));
      return;
    }

    if (current.length >= this.MAX_BANS) return;
    this.bannedHeroIds.set([...current, heroId]);
  }

  clearBans(): void {
    if (this.isLocked()) return;
    this.bannedHeroIds.set([]);
    this.banSearch.set('');
  }

  getRoleLabel(role: HeroRole): string {
    return ROLE_LABELS[role];
  }

  spinWheel(): void {
    const canvas = this.canvasEl();
    const heroes = this.eligibleHeroes();
    const slices = this.wheelSlices();
    const user = this.profile();

    if (
      !canvas ||
      heroes.length < 2 ||
      slices.length < 2 ||
      !user ||
      this.isLocked()
    ) {
      return;
    }

    this.ensureAudioContext();

    this.notice.set(null);
    this.celebration.set(null);
    this.showBanPicker.set(false);
    this.isSpinning.set(true);
    this.isTensionZone.set(false);
    this.scrollWheelIntoView();

    // 1. Probabilidad en vivo del Comodín desde Firestore
    if (Math.random() < this.wildcardChance()) {
      const wildcardIndex = slices.findIndex((s) => s.kind === 'WILDCARD');
      this.animateWheelToIndex(canvas, slices, wildcardIndex, 5200, 7, () => {
        this.isSpinning.set(false);
        this.isTensionZone.set(false);
        this.playLandSound('WILDCARD');
        this.wildcardSearch.set('');
        this.wildcardActive.set(true);
      });
      return;
    }

    // 2. Selección aleatoria de un héroe elegible
    const pickedHero = heroes[Math.floor(Math.random() * heroes.length)];
    const pickedSliceIndex = slices.findIndex(
      (s) => s.kind === 'HERO' && s.hero.id === pickedHero.id
    );

    // 3. Probabilidad en vivo de la Trampa / Engaño desde Firestore
    const shouldTrap = heroes.length >= 2 && Math.random() < this.trapChance();

    this.animateWheelToIndex(canvas, slices, pickedSliceIndex, 5200, 7, () => {
      this.isTensionZone.set(false);
      if (shouldTrap) {
        this.runTrapSequence(user.uid, slices, heroes, pickedHero);
      } else {
        this.playLandSound('HERO');
        this.saveFinalHero(user.uid, pickedHero);
      }
    });
  }

  private runTrapSequence(
    uid: string,
    slices: WheelSlice[],
    heroes: Hero[],
    fakeHero: Hero
  ): void {
    this.isSpinning.set(false);
    this.playLandSound('HERO');
    this.trapState.set({ phase: 'preview', fakeHero });

    this.scheduleTimeout(() => {
      this.playLandSound('TRAP');
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate?.([40, 50, 40]);
      }
      this.trapState.set({ phase: 'triggered', fakeHero });

      this.scheduleTimeout(() => {
        const canvas = this.canvasEl();
        const alternatives = heroes.filter((h) => h.id !== fakeHero.id);

        if (!canvas || alternatives.length === 0) {
          this.trapState.set(null);
          this.saveFinalHero(uid, fakeHero);
          return;
        }

        const realHero =
          alternatives[Math.floor(Math.random() * alternatives.length)];
        const realSliceIndex = slices.findIndex(
          (s) => s.kind === 'HERO' && s.hero.id === realHero.id
        );

        this.isSpinning.set(true);
        this.isTensionZone.set(false);
        this.scrollWheelIntoView();

        this.animateWheelToIndex(canvas, slices, realSliceIndex, 3800, 5, () => {
          this.isTensionZone.set(false);
          this.trapState.set(null);
          this.playLandSound('HERO');
          this.saveFinalHero(uid, realHero, fakeHero);
        });
      }, 1050);
    }, 1600);
  }

  private animateWheelToIndex(
    canvas: HTMLCanvasElement,
    slices: WheelSlice[],
    targetIndex: number,
    duration: number,
    minSpins: number,
    onComplete: () => void
  ): void {
    const size = this.wheelSize();
    const twoPi = Math.PI * 2;
    const sliceAngle = twoPi / slices.length;

    let relativeOffset: number;
    const dramaRoll = Math.random();
    if (dramaRoll < 0.35) {
      relativeOffset = 0.09 + Math.random() * 0.13;
    } else if (dramaRoll < 0.7) {
      relativeOffset = 0.78 + Math.random() * 0.13;
    } else {
      relativeOffset = 0.32 + Math.random() * 0.36;
    }
    const innerOffset = relativeOffset * sliceAngle;

    const desiredMod =
      (((1.5 * Math.PI - targetIndex * sliceAngle - innerOffset) % twoPi) +
        twoPi) %
      twoPi;

    const startRotation = this.currentRotation;
    const currentMod = ((startRotation % twoPi) + twoPi) % twoPi;
    const deltaMod = (desiredMod - currentMod + twoPi) % twoPi;

    const extraSpins = (minSpins + Math.floor(Math.random() * 3)) * twoPi;
    const targetRotation = startRotation + extraSpins + deltaMod;
    const startTime = performance.now();

    let lastIndex = this.getSliceIndexAtPointer(startRotation, slices.length);
    this.liveSlice.set(slices[lastIndex]);
    this.pointerBounce = 0;

    const animate = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 4.5);

      this.currentRotation =
        startRotation + (targetRotation - startRotation) * eased;

      const currentIndex = this.getSliceIndexAtPointer(
        this.currentRotation,
        slices.length
      );

      if (progress > 0.65 && !this.isTensionZone()) {
        this.isTensionZone.set(true);
      }

      if (currentIndex !== lastIndex) {
        lastIndex = currentIndex;
        this.liveSlice.set(slices[currentIndex]);

        const kickStrength = Math.max(12, 26 - progress * 10);
        this.pointerBounce = -kickStrength;
        this.playTickSound(progress);

        if (
          progress > 0.72 &&
          typeof navigator !== 'undefined' &&
          'vibrate' in navigator
        ) {
          navigator.vibrate?.(8);
        }
      }

      this.pointerBounce *= 0.76;
      if (Math.abs(this.pointerBounce) < 0.25) {
        this.pointerBounce = 0;
      }
      this.setPointerAngle(this.pointerBounce);

      this.drawWheel(
        canvas,
        slices,
        this.currentRotation,
        size,
        currentIndex,
        true
      );

      if (progress < 1) {
        this.animationFrameId = requestAnimationFrame(animate);
      } else {
        this.animationFrameId = null;
        this.currentRotation = targetRotation;
        this.pointerBounce = 0;
        this.setPointerAngle(0);
        this.liveSlice.set(slices[targetIndex]);
        this.drawWheel(
          canvas,
          slices,
          this.currentRotation,
          size,
          targetIndex,
          true
        );
        onComplete();
      }
    };

    this.animationFrameId = requestAnimationFrame(animate);
  }

  private async saveFinalHero(
    uid: string,
    hero: Hero,
    trappedFrom?: Hero
  ): Promise<void> {
    const playerName = this.profile()?.displayName || 'Un jugador';
    try {
      await this.heroesService.setCurrentHero(uid, hero);
      if (trappedFrom) {
        this.notice.set({
          type: 'trap',
          text: `¡Engaño! Cambió a ${trappedFrom.name} por ${hero.name}.`,
        });
        void this.heroesService.logActivity({
          type: 'TRAP_TRIGGERED',
          uid,
          displayName: playerName,
          heroId: hero.id,
          heroName: hero.name,
          heroRole: hero.role,
          secondaryHeroName: trappedFrom.name,
          message: `A ${playerName} le saltó el Engaño (${trappedFrom.name} → ${hero.name})`,
        });
      }
    } catch {
      this.notice.set({
        type: 'loss',
        text: 'No se pudo guardar el personaje. Revisa tu conexión.',
      });
    } finally {
      this.isSpinning.set(false);
    }
  }

  async selectWildcardHero(hero: Hero): Promise<void> {
    const user = this.profile();
    if (!user || this.isSavingResult()) return;

    this.isSavingResult.set(true);
    try {
      await this.heroesService.setCurrentHero(user.uid, hero);
      this.wildcardActive.set(false);
      this.wildcardSearch.set('');
      this.notice.set({
        type: 'wildcard',
        text: `Comodín usado: elegiste jugar con ${hero.name}.`,
      });
      void this.heroesService.logActivity({
        type: 'WILDCARD_USED',
        uid: user.uid,
        displayName: user.displayName,
        heroId: hero.id,
        heroName: hero.name,
        heroRole: hero.role,
        message: `${user.displayName} sacó Comodín y eligió a ${hero.name}`,
      });
    } catch {
      this.notice.set({
        type: 'loss',
        text: 'No se pudo asignar el personaje del comodín.',
      });
    } finally {
      this.isSavingResult.set(false);
    }
  }

  async assignSingleHero(hero: Hero): Promise<void> {
    const user = this.profile();
    if (!user || this.isLocked()) return;

    this.notice.set(null);
    this.showBanPicker.set(false);
    try {
      await this.heroesService.setCurrentHero(user.uid, hero);
    } catch {
      this.notice.set({
        type: 'loss',
        text: 'No se pudo asignar el personaje.',
      });
    }
  }

  async recordWin(): Promise<void> {
    const user = this.profile();
    const current = user?.currentHero;
    if (!user || !current || this.isSavingResult()) return;

    const hadBans = this.rankedMode() && this.bannedHeroIds().length > 0;
    this.isSavingResult.set(true);

    try {
      const updatedProgress: Record<string, number> = {
        ...(user.progress ?? {}),
        [current.heroId]: Math.min(
          2,
          (user.progress?.[current.heroId] ?? 0) + 1
        ),
      };

      const newWins = await this.heroesService.updateHeroWins(
        user.uid,
        user.progress ?? {},
        current.heroId,
        1,
        current.heroId,
        true
      );

      this.resetBansAfterMatch();
      this.liveSlice.set(null);

      const suffix = hadBans
        ? ' Los héroes bloqueados volvieron a la ruleta.'
        : '';

      if (newWins >= 2) {
        this.playLandSound('COMPLETE');
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate?.([60, 40, 90]);
        }

        const roleHeroes = this.allHeroes().filter(
          (h) => h.role === current.heroRole
        );
        const roleCompletedNow =
          roleHeroes.length > 0 &&
          roleHeroes.every((h) => (updatedProgress[h.id] ?? 0) >= 2);

        if (roleCompletedNow) {
          this.triggerCelebration(
            `¡Rol ${this.getRoleLabel(current.heroRole)} completado!`,
            `Terminaste ${current.heroName} (2/2) y cerraste todo el rol.`,
            true
          );
          void this.heroesService.logActivity({
            type: 'ROLE_COMPLETED',
            uid: user.uid,
            displayName: user.displayName,
            heroId: current.heroId,
            heroName: current.heroName,
            heroRole: current.heroRole,
            message: `${user.displayName} completó todo el rol ${this.getRoleLabel(
              current.heroRole
            )}`,
          });
        } else {
          this.triggerCelebration(
            `¡${current.heroName} completado!`,
            'Conseguiste las 2/2 victorias con este héroe.',
            false
          );
          void this.heroesService.logActivity({
            type: 'HERO_COMPLETED',
            uid: user.uid,
            displayName: user.displayName,
            heroId: current.heroId,
            heroName: current.heroName,
            heroRole: current.heroRole,
            message: `${user.displayName} completó a ${current.heroName} (2/2)`,
          });
        }

        this.notice.set({
          type: 'done',
          text: `${current.heroName} completado (2/2). Ya salió de tu ruleta.${suffix}`,
        });
      } else {
        this.notice.set({
          type: 'win',
          text: `Victoria con ${current.heroName} (1/2). Ya puedes volver a girar.${suffix}`,
        });
      }
    } catch {
      this.notice.set({
        type: 'loss',
        text: 'No se pudo guardar la victoria.',
      });
    } finally {
      this.isSavingResult.set(false);
    }
  }

  async recordLoss(): Promise<void> {
    const user = this.profile();
    const current = user?.currentHero;
    if (!user || !current || this.isSavingResult()) return;

    const hadBans = this.rankedMode() && this.bannedHeroIds().length > 0;
    this.isSavingResult.set(true);

    try {
      await this.heroesService.updateHeroLosses(
        user.uid,
        user.losses,
        current.heroId,
        1,
        true
      );

      this.resetBansAfterMatch();
      this.liveSlice.set(null);

      const suffix = hadBans
        ? ' Los héroes bloqueados volvieron a la ruleta.'
        : ' Ya puedes volver a girar.';

      this.notice.set({
        type: 'loss',
        text: `Derrota registrada con ${current.heroName}.${suffix}`,
      });
    } catch {
      this.notice.set({
        type: 'loss',
        text: 'No se pudo guardar la derrota.',
      });
    } finally {
      this.isSavingResult.set(false);
    }
  }

  private resetBansAfterMatch(): void {
    this.bannedHeroIds.set([]);
    this.banSearch.set('');
    this.showBanPicker.set(false);
  }

  async onLogout(): Promise<void> {
    await this.authService.logout();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }

  private drawWheel(
    canvas: HTMLCanvasElement,
    slices: WheelSlice[],
    rotation: number,
    size: number,
    highlightIndex = -1,
    emphasizeActive = false
  ): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
      canvas.style.width = `${size}px`;
      canvas.style.height = `${size}px`;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const center = size / 2;
    const rimThickness = 7;
    const radius = center - rimThickness - 2;
    const count = slices.length;
    const sliceAngle = (Math.PI * 2) / count;
    const scaleFactor = size / 360;
    const fontSize = Math.max(
      9,
      Math.round((count > 30 ? 10 : count > 18 ? 11.5 : 13.5) * scaleFactor)
    );

    ctx.beginPath();
    ctx.arc(center, center, radius + rimThickness, 0, Math.PI * 2);
    ctx.fillStyle = '#1b1f2a';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#2d3345';
    ctx.stroke();

    for (let i = 0; i < count; i++) {
      const slice = slices[i];
      const start = rotation + i * sliceAngle;
      const end = start + sliceAngle;
      const isHighlighted = emphasizeActive && i === highlightIndex;

      ctx.beginPath();
      ctx.moveTo(center, center);
      ctx.arc(center, center, radius, start, end);
      ctx.closePath();

      if (slice.kind === 'WILDCARD') {
        ctx.fillStyle = '#f08c00';
      } else {
        const palette = ROLE_PALETTES[slice.hero.role];
        ctx.fillStyle = palette[i % palette.length];
      }
      ctx.fill();

      if (isHighlighted) {
        ctx.fillStyle =
          slice.kind === 'WILDCARD'
            ? 'rgba(255, 255, 255, 0.28)'
            : 'rgba(255, 255, 255, 0.2)';
        ctx.fill();
      }

      ctx.lineWidth = isHighlighted ? 1.8 : 1;
      ctx.strokeStyle = isHighlighted ? '#f8fafc' : '#0e1015';
      ctx.stroke();

      ctx.save();
      ctx.translate(center, center);
      ctx.rotate(start + sliceAngle / 2);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';

      if (slice.kind === 'WILDCARD') {
        ctx.fillStyle = '#111318';
        ctx.font = `800 ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
        ctx.fillText('★ COMODÍN', radius - 14, 0);
      } else {
        ctx.fillStyle = isHighlighted ? '#ffffff' : '#f1f5f9';
        ctx.font = `${isHighlighted ? 700 : 600} ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
        ctx.fillText(slice.hero.name, radius - 14, 0);
      }
      ctx.restore();
    }

    const pinRadius = Math.max(2, Math.round(2.6 * scaleFactor));
    const pinDistance = radius + 2;
    for (let i = 0; i < count; i++) {
      const angle = rotation + i * sliceAngle;
      const px = center + Math.cos(angle) * pinDistance;
      const py = center + Math.sin(angle) * pinDistance;

      ctx.beginPath();
      ctx.arc(px, py, pinRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#cbd5e1';
      ctx.fill();
    }

    const hubRadius = Math.round(22 * scaleFactor);
    ctx.beginPath();
    ctx.arc(center, center, hubRadius, 0, Math.PI * 2);
    ctx.fillStyle = '#0e1015';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#f08c00';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(center, center, Math.round(6 * scaleFactor), 0, Math.PI * 2);
    ctx.fillStyle = '#f08c00';
    ctx.fill();
  }
}
