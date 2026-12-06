import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { doc, getDoc } from 'firebase/firestore';
import { firstValueFrom } from 'rxjs';
import { firebaseDb } from '../firebase';
import type { UserProfile } from '../models/user.model';
import { AuthService } from '../services/auth';

export const adminGuard: CanActivateFn = async () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  const user = await firstValueFrom(authService.authUser$);
  if (!user) {
    return router.createUrlTree(['/login']);
  }

  try {
    const snap = await getDoc(doc(firebaseDb, `users/${user.uid}`));
    if (!snap.exists()) {
      console.warn(
        `[adminGuard] No existe el documento users/${user.uid} en Firestore.`
      );
      return router.createUrlTree(['/tabs/roulette']);
    }

    const profile = snap.data() as UserProfile;
    if (profile.role === 'admin') {
      return true;
    }

    console.warn(
      `[adminGuard] El usuario ${user.uid} tiene role="${profile.role}", se esperaba "admin".`
    );
    return router.createUrlTree(['/tabs/roulette']);
  } catch (error) {
    console.error(
      '[adminGuard] Error leyendo Firestore (revisa tus Reglas):',
      error
    );
    return router.createUrlTree(['/tabs/roulette']);
  }
};