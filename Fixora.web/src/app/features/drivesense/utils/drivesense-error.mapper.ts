import { ApiError } from '../../../core/models/api-error.model';

import {
  DriveSenseRequestError,
  DriveSenseResponseError,
} from '../models/drivesense.model';
import type {
  DriveSenseErrorKind,
  DriveSenseErrorResolution,
} from '../models/drivesense.model';

const MESSAGES: Readonly<Record<DriveSenseErrorKind, string>> = {
  'invalid-request':
    'The DriveSense request was not valid. Refresh and try again.',
  'invalid-response':
    'DriveSense data did not match the expected privacy contract and was not shown.',
  unauthorized: 'Your session is no longer authorized. Please sign in again.',
  forbidden: 'You do not have permission to view DriveSense analytics.',
  'not-found':
    'DriveSense analytics were not found. Refresh and try again.',
  conflict:
    'DriveSense data conflicts with current workshop records. Refresh and try again.',
  'validation-error':
    'The DriveSense request could not be validated. Refresh and try again.',
  'rate-limited':
    'DriveSense analytics are temporarily busy. Wait a moment and try again.',
  'network-failure':
    'DriveSense analytics could not be reached. Check the connection and try again.',
  'server-failure':
    'DriveSense analytics are temporarily unavailable. Try again later.',
  'not-configured':
    'The workshop API address is not configured, so DriveSense analytics cannot load.',
  unknown: 'DriveSense analytics could not be loaded. Try again.',
};

export function resolveDriveSenseError(
  error: unknown,
): DriveSenseErrorResolution {
  const kind = classify(error);

  return {
    kind,
    message: MESSAGES[kind],
    requiresSignIn: kind === 'unauthorized',
  };
}

function classify(error: unknown): DriveSenseErrorKind {
  if (error instanceof DriveSenseRequestError) {
    return 'invalid-request';
  }

  if (error instanceof DriveSenseResponseError) {
    return 'invalid-response';
  }

  if (
    error instanceof Error &&
    error.message.includes('API base URL is not configured')
  ) {
    return 'not-configured';
  }

  if (!(error instanceof ApiError)) {
    return 'unknown';
  }

  switch (error.code) {
    case 'BAD_REQUEST':
      return 'invalid-request';
    case 'UNAUTHORIZED':
      return 'unauthorized';
    case 'FORBIDDEN':
      return 'forbidden';
    case 'NOT_FOUND':
      return 'not-found';
    case 'CONFLICT':
      return 'conflict';
    case 'VALIDATION_ERROR':
      return 'validation-error';
    case 'RATE_LIMITED':
      return 'rate-limited';
    case 'NETWORK_ERROR':
      return 'network-failure';
    case 'SERVER_ERROR':
      return 'server-failure';
    default:
      return 'unknown';
  }
}
