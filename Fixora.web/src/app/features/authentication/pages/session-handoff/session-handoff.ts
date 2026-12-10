import { Component, inject, OnInit } from '@angular/core';
import { Router } from '@angular/router';

import { AuthService } from '../../../../core/auth/auth.service';
import { SessionService } from '../../../../core/auth/session.service';
import type { AuthSession } from '../../../../core/models/auth-session.model';

type HandoffPayload = {
  session?: AuthSession;
  persistence?: 'device' | 'tab';
  returnUrl?: string;
};

/**
 * Receives a session from the Demo login UI (hash payload or sessionStorage)
 * and opens the Manager app — never shows the old login card.
 */
@Component({
  selector: 'app-session-handoff',
  standalone: true,
  template: `<p class="handoff-msg">Signing you in…</p>`,
  styles: [
    `
      .handoff-msg {
        margin: 2rem;
        font: 600 1rem/1.4 system-ui, sans-serif;
        color: #0f766e;
        text-align: center;
      }
    `,
  ],
})
export class SessionHandoff implements OnInit {
  private readonly session = inject(SessionService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  ngOnInit(): void {
    try {
      const payload = this.readPayload();
      // Clear sensitive hash immediately
      if (window.location.hash) {
        history.replaceState(null, '', window.location.pathname + window.location.search);
      }

      if (!payload?.session?.accessToken || !payload.session.user?.id) {
        void this.router.navigateByUrl('/login');
        return;
      }

      const persistence = payload.persistence === 'device' ? 'device' : 'tab';
      this.session.setSession(payload.session, persistence);

      const returnUrl =
        typeof payload.returnUrl === 'string' &&
        payload.returnUrl.startsWith('/') &&
        !payload.returnUrl.startsWith('//')
          ? payload.returnUrl
          : '/dashboard';

      void this.router.navigateByUrl(returnUrl, { replaceUrl: true }).then((ok) => {
        if (!ok) {
          this.auth.logout();
          void this.router.navigateByUrl('/login');
        }
      });
    } catch {
      void this.router.navigateByUrl('/login');
    }
  }

  private readPayload(): HandoffPayload | null {
    const hash = window.location.hash.replace(/^#/, '');
    if (hash) {
      try {
        const binary = atob(hash);
        const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
        const json = new TextDecoder().decode(bytes);
        return JSON.parse(json) as HandoffPayload;
      } catch {
        // fall through
      }
    }

    try {
      const raw = sessionStorage.getItem('fixora.manager.handoff');
      sessionStorage.removeItem('fixora.manager.handoff');
      if (!raw) return null;
      return JSON.parse(raw) as HandoffPayload;
    } catch {
      return null;
    }
  }
}
