export type NotificationTone =
  | 'success'
  | 'error'
  | 'warning'
  | 'info';

/** Optional "Open …" link on a toast (e.g. a new booking request opens that booking). */
export interface ToastLink {
  readonly label: string;
  readonly commands: readonly string[];
  readonly queryParams?: Readonly<Record<string, string>>;
}

export interface ToastOptions {
  readonly tone: NotificationTone;
  readonly title: string;
  readonly message?: string;
  readonly duration?: number;
  readonly link?: ToastLink | null;
}

export interface ToastNotification {
  readonly id: number;
  readonly tone: NotificationTone;
  readonly title: string;
  readonly message: string;
  readonly duration: number;
  readonly link?: ToastLink | null;
}