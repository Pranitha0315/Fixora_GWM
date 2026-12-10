import { Routes } from '@angular/router';

import { authGuard } from '../../core/guards/auth.guard';
import { managerRoleGuard } from '../../core/guards/role.guard';

import { DriveSenseStateService } from './services/drivesense-state.service';

export const DRIVESENSE_ROUTES: Routes = [
  {
    path: '',
    title: 'FIXORA | DriveSense',
    canActivate: [authGuard, managerRoleGuard],
    providers: [DriveSenseStateService],
    loadComponent: () =>
      import('./pages/drivesense/drivesense').then(module => module.DriveSense),
  },
];
