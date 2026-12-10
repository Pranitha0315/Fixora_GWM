import { Component, inject, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

/**
 * Manager “login” entry: never shows the old Angular login card.
 * Sends the browser to the Demo particle + login UI (same-origin /demo).
 */
@Component({
  selector: 'app-login-entry',
  standalone: true,
  template: `<p class="login-entry-msg">Opening FIXORA sign-in…</p>`,
  styles: [
    `
      .login-entry-msg {
        margin: 2rem;
        font: 600 1rem/1.4 system-ui, sans-serif;
        color: #0f766e;
        text-align: center;
      }
    `,
  ],
})
export class LoginEntry implements OnInit {
  private readonly route = inject(ActivatedRoute);

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    const qs = new URLSearchParams();
    const returnUrl = params.get('returnUrl');
    const reason = params.get('reason');
    const email = params.get('email');
    if (returnUrl) qs.set('returnUrl', returnUrl);
    if (reason) qs.set('reason', reason);
    if (email) qs.set('email', email);
    qs.set('signin', '1');
    const query = qs.toString();
    window.location.replace(`/demo/index.html${query ? `?${query}` : ''}`);
  }
}
