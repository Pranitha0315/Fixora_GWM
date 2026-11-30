import { Routes } from '@angular/router';

import { VehicleStateService } from './services/vehicle-state.service';

export const VEHICLES_ROUTES: Routes = [
  {
    path: '',
    providers: [VehicleStateService],
    children: [
      {
        path: '',
        title: 'FIXORA | Vehicles',
        loadComponent: () =>
          import('./pages/vehicles/vehicles').then(module => module.Vehicles),
      },
      {
        path: ':vehicleId',
        title: 'FIXORA | Vehicle',
        loadComponent: () =>
          import('./pages/vehicle-detail/vehicle-detail').then(
            module => module.VehicleDetail,
          ),
      },
    ],
  },
];
