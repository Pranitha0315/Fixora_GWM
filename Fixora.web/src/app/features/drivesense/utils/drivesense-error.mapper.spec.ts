import { ApiError } from '../../../core/models/api-error.model';
import {
  DriveSenseRequestError,
  DriveSenseResponseError,
} from '../models/drivesense.model';
import { resolveDriveSenseError } from './drivesense-error.mapper';

describe('resolveDriveSenseError', () => {
  it('maps request and response contract errors without leaking payloads', () => {
    expect(resolveDriveSenseError(new DriveSenseRequestError('days'))).toEqual({
      kind: 'invalid-request',
      message: 'The DriveSense request was not valid. Refresh and try again.',
      requiresSignIn: false,
    });

    expect(
      resolveDriveSenseError(new DriveSenseResponseError('roadStress[0].lat')),
    ).toEqual({
      kind: 'invalid-response',
      message:
        'DriveSense data did not match the expected privacy contract and was not shown.',
      requiresSignIn: false,
    });
  });

  it('maps API base URL configuration errors', () => {
    const resolved = resolveDriveSenseError(
      new Error('API base URL is not configured'),
    );
    expect(resolved.kind).toBe('not-configured');
    expect(resolved.requiresSignIn).toBe(false);
  });

  it('maps normalized ApiError codes and requires sign-in only for UNAUTHORIZED', () => {
    const unauthorized = resolveDriveSenseError(
      new ApiError(401, 'UNAUTHORIZED', 'raw token expired'),
    );
    expect(unauthorized.kind).toBe('unauthorized');
    expect(unauthorized.requiresSignIn).toBe(true);
    expect(unauthorized.message).not.toContain('raw token');

    const forbidden = resolveDriveSenseError(
      new ApiError(403, 'FORBIDDEN', 'Forbidden'),
    );
    expect(forbidden.kind).toBe('forbidden');
    expect(forbidden.requiresSignIn).toBe(false);

    const rateLimited = resolveDriveSenseError(
      new ApiError(429, 'RATE_LIMITED', 'Too many requests'),
    );
    expect(rateLimited.kind).toBe('rate-limited');

    const network = resolveDriveSenseError(
      new ApiError(0, 'NETWORK_ERROR', 'Offline'),
    );
    expect(network.kind).toBe('network-failure');
  });
});
