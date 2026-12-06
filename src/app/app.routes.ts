import type { Routes } from '@angular/router';
import { authGuard } from './guards/auth-guard';
import { adminGuard } from './guards/admin-guard';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'tabs',
    pathMatch: 'full',
  },
  {
    path: 'login',
    loadComponent: () =>
      import('./pages/login/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'tabs',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./pages/tabs/tabs.page').then((m) => m.TabsPage),
    children: [
      {
        path: 'roulette',
        loadComponent: () =>
          import('./pages/roulette/roulette.page').then((m) => m.RoulettePage),
      },
      {
        path: 'progress',
        loadComponent: () =>
          import('./pages/progress/progress.page').then((m) => m.ProgressPage),
      },
      {
        path: 'friends',
        loadComponent: () =>
          import('./pages/friends/friends.page').then((m) => m.FriendsPage),
      },
      {
        path: 'friends/:uid',
        loadComponent: () =>
          import('./pages/friend-detail/friend-detail.page').then(
            (m) => m.FriendDetailPage
          ),
      },
      {
        path: 'admin',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./pages/admin/admin.page').then((m) => m.AdminPage),
      },
      {
        path: '',
        redirectTo: 'roulette',
        pathMatch: 'full',
      },
    ],
  },
  {
    path: '**',
    redirectTo: 'tabs',
  },
];