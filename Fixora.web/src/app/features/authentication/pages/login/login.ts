import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';

import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';

import { Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import { ThemeService } from '../../../../core/services/theme.service';
import { AuthService } from '../../../../core/auth/auth.service';

type Particle = {
  ox: number;
  oy: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  kind: 'glyph' | 'field';
  /** 0 wrench, 1 gear, 2 tire, 3 screwdriver, 4 nut, 5 oil drop */
  icon: number;
  scatterX: number;
  scatterY: number;
  phase: number;
  delay: number;
};

const GARAGE_ICON_COUNT = 6;

/** Tiny garage-equipment marks — teal stroke icons for the atom car */
function drawGarageIcon(
  ctx: CanvasRenderingContext2D,
  icon: number,
  x: number,
  y: number,
  size: number,
): void {
  const s = Math.max(3.5, size * 0.55);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(((icon % 3) - 1) * 0.18);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(0.9, s * 0.16);
  const color = String(ctx.fillStyle);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;

  switch (icon % GARAGE_ICON_COUNT) {
    case 0: { // wrench
      ctx.beginPath();
      ctx.moveTo(-s * 0.75, s * 0.55);
      ctx.lineTo(s * 0.15, -s * 0.35);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(s * 0.35, -s * 0.55, s * 0.28, 0.2, Math.PI * 1.5);
      ctx.stroke();
      break;
    }
    case 1: { // gear
      const teeth = 6;
      ctx.beginPath();
      for (let i = 0; i < teeth; i++) {
        const a0 = (i / teeth) * Math.PI * 2;
        const a1 = a0 + Math.PI / teeth;
        const x0 = Math.cos(a0) * s * 0.7;
        const y0 = Math.sin(a0) * s * 0.7;
        if (i === 0) ctx.moveTo(x0, y0);
        else ctx.lineTo(x0, y0);
        ctx.lineTo(Math.cos(a1) * s * 0.45, Math.sin(a1) * s * 0.45);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.18, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 2: { // tire
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.28);
      ctx.lineTo(0, s * 0.28);
      ctx.moveTo(-s * 0.28, 0);
      ctx.lineTo(s * 0.28, 0);
      ctx.stroke();
      break;
    }
    case 3: { // screwdriver
      ctx.beginPath();
      ctx.moveTo(-s * 0.7, s * 0.55);
      ctx.lineTo(s * 0.55, -s * 0.7);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s * 0.35, -s * 0.5);
      ctx.lineTo(s * 0.7, -s * 0.85);
      ctx.lineTo(s * 0.55, -s * 0.35);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 4: { // hex nut
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 6;
        const px = Math.cos(a) * s * 0.58;
        const py = Math.sin(a) * s * 0.58;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.2, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    default: { // oil drop
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.7);
      ctx.bezierCurveTo(s * 0.55, -s * 0.1, s * 0.5, s * 0.55, 0, s * 0.65);
      ctx.bezierCurveTo(-s * 0.5, s * 0.55, -s * 0.55, -s * 0.1, 0, -s * 0.7);
      ctx.closePath();
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('particleCanvas');
  private readonly stageRef = viewChild<ElementRef<HTMLElement>>('heroStage');
  private readonly visualRef = viewChild<ElementRef<HTMLElement>>('heroVisual');

  readonly loginOpen = signal(false);
  readonly showPassword = signal(false);
  readonly submitted = signal(false);
  readonly loginMessage = signal('');
  readonly isLoading = signal(false);

  private readonly themeService = inject(ThemeService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly isDarkMode = this.themeService.isDarkMode;

  readonly loginForm = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    rememberMe: new FormControl(false, { nonNullable: true }),
  });

  private particles: Particle[] = [];
  private raf = 0;
  private w = 0;
  private h = 0;
  private collapse = 0;
  private targetCollapse = 0;
  private ready = false;
  private mouse = { x: -9999, y: -9999, active: false };
  private lastMoveAt = 0;
  private lastMX = -9999;
  private lastMY = -9999;
  private hasMoved = false;
  private readonly fieldColors = ['#0D9488', '#14B8A6', '#2DD4BF', '#5EEAD4'];
  private readonly glyphColors = ['#CCFBF1', '#99F6E4', '#5EEAD4', '#2DD4BF', '#14B8A6', '#F0FDFA'];
  private readonly reduceMotion =
    typeof matchMedia !== 'undefined' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches;
  private vehicleBitmap: ImageData | null = null;
  private vehicleLoading: Promise<void> | null = null;
  /** Canvas-space box where the car atoms live */
  private carBounds = { x: 0, y: 0, w: 0, h: 0 };

  constructor() {
    if (readRememberedEmail()) {
      this.loginForm.patchValue({ rememberMe: true });
    }

    afterNextRender(() => {
      this.bootParticles();
    });
    this.destroyRef.onDestroy(() => {
      if (this.raf) cancelAnimationFrame(this.raf);
      window.removeEventListener('resize', this.onResize);
    });
  }

  forgotParams(): Record<string, string> {
    const email = (this.loginForm.controls.email.value ?? '').trim();
    return email ? { email } : {};
  }

  openLogin(): void {
    this.loginOpen.set(true);
    this.setCollapse(1);
    this.mouse.active = false;
    this.hasMoved = false;
    setTimeout(() => document.getElementById('email')?.focus(), 420);
  }

  closeLogin(): void {
    this.loginOpen.set(false);
    this.setCollapse(0);
  }

  togglePassword(): void {
    this.showPassword.update((visible) => !visible);
  }

  setTheme(dark: boolean): void {
    this.themeService.setTheme(dark ? 'dark' : 'light');
  }

  onPointer(e: PointerEvent): void {
    if (this.loginOpen() || this.reduceMotion) return;
    const cloud = this.visualRef()?.nativeElement ?? this.stageRef()?.nativeElement;
    if (!cloud) return;

    const rect = cloud.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    this.mouse.x = x;
    this.mouse.y = y;
    this.lastMX = x;
    this.lastMY = y;
    this.lastMoveAt = Date.now();

    // Collapse only when cursor is over the visible car
    if (this.isOverCar(x, y)) {
      this.mouse.active = true;
      this.hasMoved = true;
      this.setCollapse(1);
    } else {
      this.mouse.active = false;
      this.hasMoved = false;
      this.setCollapse(0);
    }
  }

  onPointerLeave(): void {
    this.mouse.active = false;
    this.lastMX = -9999;
    this.lastMY = -9999;
    this.hasMoved = false;
    if (!this.loginOpen()) this.setCollapse(0);
  }

  private isOverCar(x: number, y: number): boolean {
    const b = this.carBounds;
    if (b.w <= 0 || b.h <= 0) return false;
    const padX = b.w * 0.04;
    const padY = b.h * 0.06;
    return (
      x >= b.x - padX &&
      x <= b.x + b.w + padX &&
      y >= b.y - padY &&
      y <= b.y + b.h + padY
    );
  }

  onSubmit(): void {
    if (this.isLoading()) return;

    this.submitted.set(true);
    this.loginMessage.set('');

    const emailEl = document.getElementById('email') as HTMLInputElement | null;
    const passwordEl = document.getElementById('password') as HTMLInputElement | null;
    const nativeEmail = emailEl?.value?.trim() ?? '';
    const nativePassword = passwordEl?.value?.trim() ?? '';
    if (nativeEmail && !this.loginForm.controls.email.value) {
      this.loginForm.controls.email.setValue(nativeEmail);
    }
    if (nativePassword && !this.loginForm.controls.password.value) {
      this.loginForm.controls.password.setValue(nativePassword);
    }

    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    const { email, password, rememberMe } = this.loginForm.getRawValue();
    this.isLoading.set(true);

    this.authService.login({ email, password }, rememberMe).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.isLoading.set(false)),
    ).subscribe({
      next: () => {
        writeRememberedEmail(rememberMe ? email.trim() : null);
        this.clearPasswordField();
        void this.router.navigate(['/dashboard']).then(
          (navigated) => {
            if (!navigated) {
              this.authService.logout();
              this.loginMessage.set('Unable to open the dashboard. Please sign in again.');
            }
          },
          () => {
            this.authService.logout();
            this.loginMessage.set('Unable to open the dashboard. Please sign in again.');
          },
        );
      },
      error: (error: unknown) => {
        this.clearPasswordField();
        this.loginMessage.set(this.getLoginError(error));
      },
    });
  }

  private clearPasswordField(): void {
    this.submitted.set(false);
    this.showPassword.set(false);
    const password = this.loginForm.controls.password;
    password.reset('');
    password.markAsPristine();
    password.markAsUntouched();
  }

  private getLoginError(error: unknown): string {
    const status =
      typeof error === 'object' && error !== null && 'status' in error
        ? error.status
        : undefined;

    switch (status) {
      case 0:
        return 'Unable to connect to the server.';
      case 400:
      case 401:
      case 403:
        return 'Invalid credentials or access not permitted.';
      case 429:
        return 'Too many attempts. Please try again later.';
      default:
        return 'Unable to sign in. Please try again.';
    }
  }

  private setCollapse(v: number): void {
    this.targetCollapse = Math.max(0, Math.min(1, v));
    this.visualRef()?.nativeElement.style.setProperty('--c', String(this.targetCollapse));
  }

  private readonly onResize = () => {
    void this.rebuildParticles();
  };

  private bootParticles(): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;

    window.addEventListener('resize', this.onResize);
    void this.ensureVehicle().then(() => this.rebuildParticles());

    if (this.reduceMotion) {
      this.collapse = 0;
      this.targetCollapse = 0;
      this.tick();
    } else {
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  private ensureVehicle(): Promise<void> {
    if (this.vehicleBitmap) return Promise.resolve();
    if (this.vehicleLoading) return this.vehicleLoading;

    this.vehicleLoading = new Promise<void>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        const maxW = 640;
        const scale = Math.min(1, maxW / img.naturalWidth);
        const w = Math.max(2, Math.round(img.naturalWidth * scale));
        const h = Math.max(2, Math.round(img.naturalHeight * scale));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve();
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        this.vehicleBitmap = ctx.getImageData(0, 0, w, h);
        resolve();
      };
      img.onerror = () => resolve();
      img.src = '/images/fixora-hero-bmw.png';
    });

    return this.vehicleLoading;
  }

  private async rebuildParticles(): Promise<void> {
    const canvas = this.canvasRef()?.nativeElement;
    const cloud = this.visualRef()?.nativeElement;
    if (!canvas || !cloud) return;

    await this.ensureVehicle();

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = cloud.getBoundingClientRect();
    this.w = Math.max(1, Math.floor(rect.width));
    this.h = Math.max(1, Math.floor(rect.height));
    canvas.width = Math.floor(this.w * dpr);
    canvas.height = Math.floor(this.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const next: Particle[] = [];
    const vehicle = this.vehicleBitmap;
    // Fewer particles — each is a readable garage tool icon
    const glyphTarget = Math.min(2800, Math.floor((this.w * this.h) / 280));

    if (vehicle) {
      const mw = vehicle.width;
      const mh = vehicle.height;
      const data = vehicle.data;

      let opaque = 0;
      for (let i = 3; i < data.length; i += 4) {
        if ((data[i] ?? 0) > 40) opaque++;
      }
      const useAlpha = opaque < mw * mh * 0.92;

      const samples: { x: number; y: number; edge: boolean }[] = [];
      const isCar = (x: number, y: number) => {
        if (x < 0 || y < 0 || x >= mw || y >= mh) return false;
        const i = (y * mw + x) * 4;
        const a = data[i + 3]! / 255;
        if (useAlpha) return a > 0.22;
        const lum = (data[i]! * 0.35 + data[i + 1]! * 0.45 + data[i + 2]! * 0.2) / 255;
        return lum < 0.78;
      };

      for (let y = 0; y < mh; y += 1) {
        for (let x = 0; x < mw; x += 1) {
          if (!isCar(x, y)) continue;
          const edge =
            !isCar(x - 1, y) ||
            !isCar(x + 1, y) ||
            !isCar(x, y - 1) ||
            !isCar(x, y + 1);
          samples.push({ x, y, edge });
        }
      }

      if (samples.length) {
        const aspect = mw / mh;
        // Right-half vehicle — vertically centered with the hero copy
        const fitW = Math.min(this.w * 0.62, this.h * 1.28 * aspect, 980);
        const fitH = fitW / aspect;
        const rightStart = this.w * 0.36;
        const rightSpan = this.w - rightStart - this.w * 0.04;
        const ox = rightStart + Math.max(0, (rightSpan - fitW) * 0.5);
        const oy = (this.h - fitH) * 0.5;
        this.carBounds = { x: ox, y: oy, w: fitW, h: fitH };

        for (let n = 0; n < glyphTarget; n++) {
          const preferEdge = Math.random() < 0.42;
          let s = samples[Math.floor(Math.random() * samples.length)]!;
          if (preferEdge) {
            for (let tries = 0; tries < 6; tries++) {
              const cand = samples[Math.floor(Math.random() * samples.length)]!;
              if (cand.edge) {
                s = cand;
                break;
              }
            }
          }
          const px = ox + (s.x / (mw - 1)) * fitW;
          const py = oy + (s.y / (mh - 1)) * fitH;
          next.push(
            this.makeParticle(
              px,
              py,
              this.glyphColors[Math.floor(Math.random() * this.glyphColors.length)]!,
              s.edge ? 13 : 10,
              'glyph',
              Math.floor(Math.random() * GARAGE_ICON_COUNT),
            ),
          );
        }
      }
    }

    const fieldCount = Math.min(90, Math.floor((this.w * this.h) / 14000));
    for (let i = 0; i < fieldCount; i++) {
      next.push(
        this.makeParticle(
          Math.random() * this.w,
          Math.random() * this.h,
          this.fieldColors[i % this.fieldColors.length]!,
          8,
          'field',
          Math.floor(Math.random() * GARAGE_ICON_COUNT),
        ),
      );
    }

    this.particles = next;
    this.ready = this.particles.length > 0;
  }

  private makeParticle(
    ox: number,
    oy: number,
    color: string,
    r: number,
    kind: 'glyph' | 'field',
    icon: number,
  ): Particle {
    return {
      ox,
      oy,
      x: ox + (Math.random() - 0.5) * 40,
      y: oy + (Math.random() - 0.5) * 40,
      vx: 0,
      vy: 0,
      r,
      color,
      kind,
      icon,
      scatterX: Math.random() * this.w,
      scatterY: Math.random() * this.h,
      phase: Math.random() * Math.PI * 2,
      delay: Math.random(),
    };
  }

  private tick = (): void => {
    const canvas = this.canvasRef()?.nativeElement;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;

    // Hold collapsed while cursor stays on the car
    if (this.mouse.active && !this.loginOpen()) {
      this.targetCollapse = 1;
    }
    const easing = this.targetCollapse > this.collapse ? 0.24 : 0.09;
    this.collapse += (this.targetCollapse - this.collapse) * easing;
    this.visualRef()?.nativeElement.style.setProperty('--c', this.collapse.toFixed(4));
    ctx.clearRect(0, 0, this.w, this.h);

    if (!this.ready) {
      if (!this.reduceMotion) this.raf = requestAnimationFrame(this.tick);
      return;
    }

    const rebuilding = this.targetCollapse < this.collapse || this.targetCollapse < 0.2;
    const t = performance.now();

    for (const p of this.particles) {
      const drift = p.kind === 'field' ? 4.2 : 1.6;
      const homeX = p.ox + Math.sin(p.phase + t / 1900) * drift * (1 - this.collapse * 0.35);
      const homeY = p.oy + Math.cos(p.phase + t / 2100) * drift * (1 - this.collapse * 0.35);
      const local = Math.max(0, Math.min(1, (this.collapse - p.delay * 0.2) / 0.8));
      const targetX = homeX * (1 - local) + p.scatterX * local;
      const targetY = homeY * (1 - local) + p.scatterY * local;

      let rx = 0;
      let ry = 0;
      if (this.mouse.active && !this.reduceMotion) {
        const dx = p.x - this.mouse.x;
        const dy = p.y - this.mouse.y;
        const dist = Math.hypot(dx, dy) || 1;
        const radius = p.kind === 'field' ? 140 : 130;
        if (dist < radius) {
          const force = (radius - dist) / radius;
          rx = (dx / dist) * force * 28;
          ry = (dy / dist) * force * 28;
        }
      }

      const pull = rebuilding ? 0.05 : 0.065;
      const damp = rebuilding ? 0.86 : 0.8;
      p.vx += (targetX + rx - p.x) * pull;
      p.vy += (targetY + ry - p.y) * pull;
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx;
      p.y += p.vy;

      ctx.fillStyle = p.color;
      ctx.globalAlpha =
        p.kind === 'field'
          ? 0.16 + (1 - local) * 0.2
          : 0.58 + (1 - local) * 0.38;
      drawGarageIcon(ctx, p.icon, p.x, p.y, p.r);
    }
    ctx.globalAlpha = 1;

    if (!this.reduceMotion) {
      this.raf = requestAnimationFrame(this.tick);
    }
  };
}

const REMEMBERED_EMAIL_KEY = 'fixora.manager.rememberedEmail';

function readRememberedEmail(): string | null {
  try {
    return typeof localStorage !== 'undefined'
      ? localStorage.getItem(REMEMBERED_EMAIL_KEY)
      : null;
  } catch {
    return null;
  }
}

function writeRememberedEmail(email: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (email) localStorage.setItem(REMEMBERED_EMAIL_KEY, email);
    else localStorage.removeItem(REMEMBERED_EMAIL_KEY);
  } catch {
    // ignore
  }
}
