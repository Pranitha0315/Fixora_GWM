import { Routes } from '@angular/router';

import { AdvisorStateService } from './services/advisor-state.service';

/**
 * Smart Advisor under the protected manager shell at `/advisor`.
 * The finance and service-plan children are static demonstrations with no
 * services or API access; the briefing page owns route-scoped state.
 */
export const ADVISOR_ROUTES: Routes = [
  {
    path: '',
    title: 'FIXORA | Smart Advisor',
    providers: [AdvisorStateService],
    loadComponent: () => import('./pages/advisor/advisor').then((m) => m.Advisor),
  },
  {
    path: 'finance',
    title: 'FIXORA | Finance demo (mock)',
    loadComponent: () => import('./mock/mock-finance').then((m) => m.MockFinance),
  },
  {
    path: 'service-plan',
    title: 'FIXORA | Service plan demo (mock)',
    loadComponent: () => import('./mock/mock-service-plan').then((m) => m.MockServicePlan),
  },
];
