import { Routes } from '@angular/router';

import { BillingStateService } from './services/billing-state.service';

export const BILLING_ROUTES: Routes = [
  {
    path: '',
    title: 'FIXORA | Billing',
    providers: [BillingStateService],
    loadComponent: () =>
      import('./pages/billing/billing').then((m) => m.Billing),
  },
];
