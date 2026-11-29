import { Routes } from '@angular/router';

import { SosRealtimeService } from './services/sos-realtime.service';
import { SosStateService } from './services/sos-state.service';

/**
 * SOS workspace mounted under the protected manager shell at `/sos`.
 * State and realtime are route-scoped so they are destroyed (and the hub
 * connection closed) whenever the user leaves the page.
 */
export const SOS_ROUTES: Routes = [
  {
    path: '',
    title: 'FIXORA | SOS',
    providers: [SosStateService, SosRealtimeService],
    loadComponent: () => import('./pages/sos/sos').then((m) => m.Sos),
  },
];
