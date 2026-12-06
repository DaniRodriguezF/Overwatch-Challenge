import { Injectable, NgZone, inject } from '@angular/core';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { Observable, of, shareReplay, switchMap } from 'rxjs';
import { environment } from '../../environments/environment';
import { firebaseAuth, firebaseDb } from '../firebase';
import type { UserProfile } from '../models/user.model';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private ngZone = inject(NgZone);

  private readonly EMAIL_DOMAIN = '@ow-reto.app';

  readonly authUser$: Observable<User | null> = new Observable<User | null>(
    (subscriber) =>
      onAuthStateChanged(
        firebaseAuth,
        (user) => this.ngZone.run(() => subscriber.next(user)),
        (error) => this.ngZone.run(() => subscriber.error(error))
      )
  ).pipe(shareReplay({ bufferSize: 1, refCount: false }));

  readonly currentUserProfile$: Observable<UserProfile | null> =
    this.authUser$.pipe(
      switchMap((user) => {
        if (!user) return of(null);
        return this.getPlayerById(user.uid);
      }),
      shareReplay({ bufferSize: 1, refCount: true })
    );

  getAllPlayers(): Observable<UserProfile[]> {
    return new Observable<UserProfile[]>((subscriber) => {
      const usersCol = collection(firebaseDb, 'users');
      return onSnapshot(
        usersCol,
        (snap) => {
          const players = snap.docs.map((d) => d.data() as UserProfile);
          this.ngZone.run(() => subscriber.next(players));
        },
        (error) => this.ngZone.run(() => subscriber.error(error))
      );
    });
  }

  getPlayerById(uid: string): Observable<UserProfile | null> {
    return new Observable<UserProfile | null>((subscriber) => {
      const userDocRef = doc(firebaseDb, `users/${uid}`);
      return onSnapshot(
        userDocRef,
        (snap) => {
          this.ngZone.run(() => {
            subscriber.next(snap.exists() ? (snap.data() as UserProfile) : null);
          });
        },
        (error) => this.ngZone.run(() => subscriber.error(error))
      );
    });
  }

  sanitizeUsername(username: string): string {
    return username
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '');
  }

  private formatEmail(username: string): string {
    const trimmed = username.trim().toLowerCase();
    if (trimmed.includes('@')) {
      return trimmed;
    }
    return `${this.sanitizeUsername(trimmed)}${this.EMAIL_DOMAIN}`;
  }

  async login(username: string, password: string): Promise<void> {
    const email = this.formatEmail(username);
    await signInWithEmailAndPassword(firebaseAuth, email, password);
  }

  async logout(): Promise<void> {
    await signOut(firebaseAuth);
  }

  async createPlayerAccount(
    username: string,
    displayName: string,
    password: string
  ): Promise<string> {
    const cleanUsername = this.sanitizeUsername(username);
    if (!cleanUsername) {
      throw new Error('USERNAME_INVALID');
    }

    const email = `${cleanUsername}${this.EMAIL_DOMAIN}`;
    const secondaryApp = initializeApp(
      environment.firebase,
      `creator-${Date.now()}`
    );

    try {
      const secondaryAuth = getAuth(secondaryApp);
      const credential = await createUserWithEmailAndPassword(
        secondaryAuth,
        email,
        password
      );

      const newProfile: UserProfile = {
        uid: credential.user.uid,
        username: cleanUsername,
        displayName: displayName.trim(),
        role: 'player',
        progress: {},
        completedCount: 0,
        currentHero: null,
      };

      const userDocRef = doc(firebaseDb, `users/${credential.user.uid}`);
      await setDoc(userDocRef, newProfile);

      await signOut(secondaryAuth);
      return cleanUsername;
    } finally {
      await deleteApp(secondaryApp);
    }
  }
}