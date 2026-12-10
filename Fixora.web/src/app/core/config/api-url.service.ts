import { inject, Injectable } from '@angular/core';

import { API_CONFIG } from './api.config';

@Injectable({
  providedIn: 'root',
})
export class ApiUrlService {
  private readonly config = inject(API_CONFIG);

  isConfigured(): boolean {
    return Boolean(this.config.baseUrl?.trim());
  }

  resolve(path: string): string {
    const baseUrl = this.config.baseUrl?.trim();

    if (!baseUrl) {
      throw new Error('FIXORA API base URL is not configured');
    }

    const base = new URL(baseUrl);

    // HTTPS everywhere, except plain HTTP to this computer during local development
    // (the backend runs on http://localhost:5080 with `dotnet run` / F5).
    const isLocalHttp =
      base.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);

    if (
      (base.protocol !== 'https:' && !isLocalHttp) ||
      base.username ||
      base.password ||
      base.search ||
      base.hash
    ) {
      throw new Error('Invalid API base URL');
    }

    const endpoint = path.trim().replace(/^\/+/, '');

    if (
      !endpoint ||
      !/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(endpoint)
    ) {
      throw new Error('Invalid API endpoint path');
    }

    return `${base.href.replace(/\/+$/, '')}/${endpoint}`;
  }
}
