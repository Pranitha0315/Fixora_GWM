import type { AuthUser } from './auth-user.model';

export interface AuthSession {
  readonly accessToken: string;
  readonly expiresAt: number;
  readonly user: AuthUser;
  /** Used to get a new access token without asking for the password again. */
  readonly refreshToken?: string;
  readonly refreshExpiresAt?: number;
}
