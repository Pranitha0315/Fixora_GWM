import { Routes } from '@angular/router';

import { ReportsStateService } from './services/reports-state.service';

export const REPORTS_ROUTES: Routes = [
  {
    path: '',
    title: 'FIXORA | Reports',
    providers: [ReportsStateService],
    loadComponent: () =>
      import('./pages/reports/reports').then((m) => m.Reports),
  },
];
