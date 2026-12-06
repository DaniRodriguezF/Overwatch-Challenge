import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonModal,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  checkmarkOutline,
  closeOutline,
  cloudUploadOutline,
  copyOutline,
  createOutline,
  logOutOutline,
  optionsOutline,
  personAddOutline,
  removeOutline,
  saveOutline,
  searchOutline,
  syncOutline,
} from 'ionicons/icons';
import { DEFAULT_ROULETTE_CONFIG } from '../../models/activity.model';
import type { Hero } from '../../models/hero.model';
import type { HeroRole, UserProfile } from '../../models/user.model';
import { AuthService } from '../../services/auth';
import { HeroesService } from '../../services/heroes';

@Component({
  selector: 'app-admin',
  templateUrl: './admin.page.html',
  styleUrls: ['./admin.page.scss'],
  imports: [
    FormsModule,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonIcon,
    IonContent,
    IonInput,
    IonSelect,
    IonSelectOption,
    IonSpinner,
    IonModal,
  ],
})
export class AdminPage {
  private authService = inject(AuthService);
  private heroesService = inject(HeroesService);
  private router = inject(Router);

  // Crear cuenta
  displayName = '';
  username = '';
  password = '';

  readonly isCreating = signal(false);
  readonly errorMessage = signal('');
  readonly copiedCredentials = signal(false);
  readonly lastCreated = signal<{
    displayName: string;
    username: string;
    password: string;
  } | null>(null);

  // Configuración en vivo de Ruleta (% enteros 0-50)
  readonly rouletteConfig = toSignal(this.heroesService.getRouletteConfig(), {
    initialValue: DEFAULT_ROULETTE_CONFIG,
  });
  readonly wildcardPercent = signal(4);
  readonly trapPercent = signal(6);
  readonly isSavingConfig = signal(false);
  readonly configMessage = signal('');
  readonly configError = signal('');

  // Catálogo de héroes
  newHeroName = '';
  newHeroRole: HeroRole = 'DAMAGE';
  newHeroImageUrl = '';
  readonly isSyncingHeroes = signal(false);
  readonly isSeedingHeroes = signal(false);
  readonly isAddingHero = signal(false);
  readonly heroMessage = signal('');
  readonly heroError = signal('');

  // Datos en tiempo real
  readonly players = toSignal(this.authService.getAllPlayers(), {
    initialValue: [],
  });
  readonly heroes = toSignal(this.heroesService.getHeroes(), {
    initialValue: [],
  });

  // Modal corrector de progreso
  readonly editingPlayerUid = signal<string | null>(null);
  readonly correctorSearch = signal('');
  readonly busyHeroId = signal<string | null>(null);
  readonly isClearingActive = signal(false);

  readonly editingPlayer = computed<UserProfile | null>(() => {
    const uid = this.editingPlayerUid();
    if (!uid) return null;
    return this.players().find((p) => p.uid === uid) ?? null;
  });

  readonly correctorHeroes = computed(() => {
    const q = this.correctorSearch().trim().toLowerCase();
    return this.heroes().filter((h) =>
      q ? h.name.toLowerCase().includes(q) : true
    );
  });

  readonly heroCounts = computed(() => {
    const list = this.heroes();
    return {
      tank: list.filter((h) => h.role === 'TANK').length,
      damage: list.filter((h) => h.role === 'DAMAGE').length,
      support: list.filter((h) => h.role === 'SUPPORT').length,
      withPhoto: list.filter((h) => Boolean(h.imageUrl?.trim())).length,
    };
  });

  constructor() {
    addIcons({
      personAddOutline,
      logOutOutline,
      cloudUploadOutline,
      syncOutline,
      addOutline,
      removeOutline,
      copyOutline,
      checkmarkOutline,
      optionsOutline,
      saveOutline,
      createOutline,
      closeOutline,
      searchOutline,
    });

    // Sincroniza los sliders con lo guardado en Firestore
    effect(() => {
      const cfg = this.rouletteConfig();
      this.wildcardPercent.set(Math.round(cfg.wildcardChance * 100));
      this.trapPercent.set(Math.round(cfg.trapChance * 100));
    });
  }

  // --- Configuración de Ruleta ---
  onWildcardRange(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    this.wildcardPercent.set(Number.isFinite(val) ? val : 0);
  }

  onTrapRange(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    this.trapPercent.set(Number.isFinite(val) ? val : 0);
  }

  async onSaveRouletteConfig(): Promise<void> {
    this.configMessage.set('');
    this.configError.set('');
    this.isSavingConfig.set(true);

    try {
      await this.heroesService.saveRouletteConfig({
        wildcardChance: this.wildcardPercent() / 100,
        trapChance: this.trapPercent() / 100,
      });
      this.configMessage.set(
        `Guardado: Comodín ${this.wildcardPercent()}% · Engaño ${this.trapPercent()}% (activo al instante).`
      );
    } catch {
      this.configError.set(
        'No se pudo guardar. Verifica que actualizaste tus Reglas de Firestore.'
      );
    } finally {
      this.isSavingConfig.set(false);
    }
  }

  // --- Modal Corrector de Progreso ---
  openCorrector(player: UserProfile): void {
    this.correctorSearch.set('');
    this.editingPlayerUid.set(player.uid);
  }

  closeCorrector(): void {
    this.editingPlayerUid.set(null);
    this.correctorSearch.set('');
  }

  onCorrectorSearchInput(event: Event): void {
    this.correctorSearch.set((event.target as HTMLInputElement).value);
  }

  getPlayerWins(player: UserProfile, heroId: string): number {
    return player.progress?.[heroId] ?? 0;
  }

  getPlayerLosses(player: UserProfile, heroId: string): number {
    return player.losses?.[heroId] ?? 0;
  }

  async adjustPlayerWins(hero: Hero, delta: 1 | -1): Promise<void> {
    const player = this.editingPlayer();
    if (!player || this.busyHeroId()) return;

    const current = this.getPlayerWins(player, hero.id);
    if ((delta === 1 && current >= 2) || (delta === -1 && current <= 0)) return;

    this.busyHeroId.set(hero.id);
    try {
      await this.heroesService.updateHeroWins(
        player.uid,
        player.progress ?? {},
        hero.id,
        delta,
        player.currentHero?.heroId ?? null
      );
    } finally {
      this.busyHeroId.set(null);
    }
  }

  async adjustPlayerLosses(hero: Hero, delta: 1 | -1): Promise<void> {
    const player = this.editingPlayer();
    if (!player || this.busyHeroId()) return;

    const current = this.getPlayerLosses(player, hero.id);
    if (delta === -1 && current <= 0) return;

    this.busyHeroId.set(hero.id);
    try {
      await this.heroesService.updateHeroLosses(
        player.uid,
        player.losses,
        hero.id,
        delta
      );
    } finally {
      this.busyHeroId.set(null);
    }
  }

  async clearPlayerActiveHero(): Promise<void> {
    const player = this.editingPlayer();
    if (!player || !player.currentHero || this.isClearingActive()) return;

    this.isClearingActive.set(true);
    try {
      await this.heroesService.setCurrentHero(player.uid, null);
    } finally {
      this.isClearingActive.set(false);
    }
  }

  // --- Gestión de cuentas y héroes ---
  async onCreatePlayer(): Promise<void> {
    this.errorMessage.set('');
    this.lastCreated.set(null);
    this.copiedCredentials.set(false);

    if (!this.displayName.trim() || !this.username.trim() || !this.password) {
      this.errorMessage.set('Completa todos los campos.');
      return;
    }

    if (this.password.length < 6) {
      this.errorMessage.set('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    this.isCreating.set(true);
    try {
      const savedName = this.displayName.trim();
      const savedPass = this.password;

      const cleanUsername = await this.authService.createPlayerAccount(
        this.username,
        savedName,
        savedPass
      );

      this.lastCreated.set({
        displayName: savedName,
        username: cleanUsername,
        password: savedPass,
      });

      this.displayName = '';
      this.username = '';
      this.password = '';
    } catch (error: unknown) {
      const code = (error as { code?: string })?.code ?? '';
      if (code === 'auth/email-already-in-use') {
        this.errorMessage.set('Ese usuario ya existe.');
      } else if (code === 'auth/weak-password') {
        this.errorMessage.set('Contraseña muy débil (mínimo 6 caracteres).');
      } else {
        this.errorMessage.set('No se pudo crear la cuenta.');
      }
    } finally {
      this.isCreating.set(false);
    }
  }

  async copyCreatedCredentials(): Promise<void> {
    const created = this.lastCreated();
    if (!created) return;

    const text = `Reto Overwatch - Acceso para ${created.displayName}\nUsuario: ${created.username}\nContraseña: ${created.password}`;
    try {
      await navigator.clipboard.writeText(text);
      this.copiedCredentials.set(true);
      setTimeout(() => this.copiedCredentials.set(false), 2500);
    } catch {
      this.copiedCredentials.set(false);
    }
  }

  async onSyncHeroesWithPhotos(): Promise<void> {
    this.heroMessage.set('');
    this.heroError.set('');
    this.isSyncingHeroes.set(true);

    try {
      const count = await this.heroesService.syncHeroesFromOverfast();
      this.heroMessage.set(
        `Se sincronizaron ${count} héroes con sus fotos oficiales.`
      );
    } catch {
      this.heroError.set(
        'No se pudo conectar con OverFast API. Intenta de nuevo en unos segundos.'
      );
    } finally {
      this.isSyncingHeroes.set(false);
    }
  }

  async onSeedHeroes(): Promise<void> {
    this.heroMessage.set('');
    this.heroError.set('');
    this.isSeedingHeroes.set(true);

    try {
      const count = await this.heroesService.seedInitialHeroes();
      this.heroMessage.set(`Se cargaron ${count} héroes base.`);
    } catch {
      this.heroError.set('No se pudieron cargar los héroes.');
    } finally {
      this.isSeedingHeroes.set(false);
    }
  }

  async onAddHero(): Promise<void> {
    this.heroMessage.set('');
    this.heroError.set('');

    if (!this.newHeroName.trim()) {
      this.heroError.set('Escribe el nombre del héroe.');
      return;
    }

    this.isAddingHero.set(true);
    try {
      const added = await this.heroesService.addHero(
        this.newHeroName,
        this.newHeroRole,
        this.newHeroImageUrl
      );
      this.heroMessage.set(`"${added.name}" guardado en el catálogo.`);
      this.newHeroName = '';
      this.newHeroImageUrl = '';
    } catch {
      this.heroError.set('No se pudo guardar el héroe.');
    } finally {
      this.isAddingHero.set(false);
    }
  }

  async onLogout(): Promise<void> {
    await this.authService.logout();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}
