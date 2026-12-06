import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonSpinner,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  alertCircleOutline,
  arrowForwardOutline,
  eyeOffOutline,
  eyeOutline,
  lockClosedOutline,
  personOutline,
} from 'ionicons/icons';
import { take } from 'rxjs';
import { AuthService } from '../../services/auth';

@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
  imports: [
    FormsModule,
    IonContent,
    IonInput,
    IonButton,
    IonIcon,
    IonSpinner,
  ],
})
export class LoginPage implements OnInit {
  private authService = inject(AuthService);
  private router = inject(Router);

  username = '';
  password = '';

  readonly showPassword = signal(false);
  readonly isLoading = signal(false);
  readonly errorMessage = signal('');

  constructor() {
    addIcons({
      personOutline,
      lockClosedOutline,
      eyeOutline,
      eyeOffOutline,
      alertCircleOutline,
      arrowForwardOutline,
    });
  }

  ngOnInit(): void {
    this.authService.authUser$.pipe(take(1)).subscribe((user) => {
      if (user) {
        this.router.navigateByUrl('/tabs/roulette', { replaceUrl: true });
      }
    });
  }

  togglePassword(): void {
    this.showPassword.update((visible) => !visible);
  }

  async onLogin(): Promise<void> {
    this.errorMessage.set('');

    if (!this.username.trim() || !this.password) {
      this.errorMessage.set('Ingresa tu usuario y contraseña.');
      return;
    }

    this.isLoading.set(true);
    try {
      await this.authService.login(this.username, this.password);
      await this.router.navigateByUrl('/tabs/roulette', { replaceUrl: true });
    } catch (error: unknown) {
      const code = (error as { code?: string })?.code ?? '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/user-not-found' ||
        code === 'auth/wrong-password'
      ) {
        this.errorMessage.set('Usuario o contraseña incorrectos.');
      } else if (code === 'auth/too-many-requests') {
        this.errorMessage.set(
          'Demasiados intentos. Espera un momento e inténtalo de nuevo.'
        );
      } else {
        this.errorMessage.set('No se pudo iniciar sesión. Revisa tu conexión.');
      }
    } finally {
      this.isLoading.set(false);
    }
  }
}
