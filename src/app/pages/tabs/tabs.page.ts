import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  IonIcon,
  IonLabel,
  IonTabBar,
  IonTabButton,
  IonTabs,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  apertureOutline,
  peopleOutline,
  shieldCheckmarkOutline,
  trophyOutline,
} from 'ionicons/icons';
import { AuthService } from '../../services/auth';

@Component({
  selector: 'app-tabs',
  templateUrl: './tabs.page.html',
  styleUrls: ['./tabs.page.scss'],
  imports: [IonTabs, IonTabBar, IonTabButton, IonIcon, IonLabel],
})
export class TabsPage {
  private authService = inject(AuthService);

  private profile = toSignal(this.authService.currentUserProfile$, {
    initialValue: null,
  });

  readonly isAdmin = computed(() => this.profile()?.role === 'admin');

  constructor() {
    addIcons({
      apertureOutline,
      trophyOutline,
      peopleOutline,
      shieldCheckmarkOutline,
    });
  }
}
