import { Routes } from '@angular/router';

export const SETTINGS_ROUTES: Routes = [
  {
    path: '',
    title: 'FIXORA | Workshop Settings',
    loadComponent: () => import('./pages/settings/settings').then((m) => m.Settings),
  },
];
