import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { QuizCelebrationScene } from './quiz-celebration-scene';

type ParticleShape = 'ribbon' | 'star' | 'dot';

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  shape: ParticleShape;
  rotation: number;
  rotationSpeed: number;
  tilt: number;
  tiltSpeed: number;
  alpha: number;
  life: number;
  maxLife: number;
}

const PALETTE = [
  '#ffcb3d',
  '#7c5ce6',
  '#22c55e',
  '#ff5d8f',
  '#38bdf8',
  '#fb923c',
  '#fde047',
] as const;

const CHEERS = ['Fantastico!', 'Super!', 'Bravissimo!', 'Geniale!'] as const;
const MAX_DURATION_MS = 3400;

/**
 * Effetto celebrativo per una risposta esatta al quiz: coriandoli e stelle su canvas,
 * medaglia animata con raggi dorati e una breve fanfara generata con Web Audio API.
 *
 * Tutto è puramente decorativo (`aria-hidden="true"`) e rispetta `prefers-reduced-motion`:
 * il risultato autorevole resta affidato a `app-result-feedback`.
 */
@Component({
  selector: 'app-quiz-celebration',
  imports: [QuizCelebrationScene],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <canvas #confettiCanvas class="confetti-canvas" aria-hidden="true"></canvas>

    <div class="wow-stage" aria-hidden="true">
      <div class="burst-ring ring-one"></div>
      <div class="burst-ring ring-two"></div>

      <div class="scene-shell">
        <div class="sunbeams"></div>
        <app-quiz-celebration-scene [trigger]="trigger()" />
        @for (sparkle of sparkles; track sparkle) {
          <span class="sparkle" [style.--s]="sparkle">✦</span>
        }
      </div>

      <span class="cheer-pill">{{ cheer() }}</span>
    </div>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
    }
    .confetti-canvas {
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100vh;
      pointer-events: none;
      z-index: 1000;
    }
    .wow-stage {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.55rem;
      padding: 0.75rem 0 0.25rem;
      overflow: visible;
      isolation: isolate;
    }
    .burst-ring {
      position: absolute;
      width: 5.5rem;
      height: 5.5rem;
      border-radius: 50%;
      border: 4px solid #ffcb3d;
      opacity: 0;
      pointer-events: none;
      animation: ring-expand 900ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .ring-two {
      border-color: #7c5ce6;
      animation-delay: 140ms;
    }
    .scene-shell {
      position: relative;
      display: grid;
      place-items: center;
      width: 100%;
      max-width: 34rem;
    }
    .sunbeams {
      position: absolute;
      width: 16rem;
      height: 16rem;
      border-radius: 50%;
      background: repeating-conic-gradient(
        from 0deg,
        #ffe06666 0deg 14deg,
        transparent 14deg 30deg
      );
      mask-image: radial-gradient(circle, black 35%, transparent 72%);
      animation: spin-rays 8s linear infinite;
      pointer-events: none;
    }
    .sparkle {
      position: absolute;
      font-size: 1.15rem;
      font-weight: 800;
      color: #d98200;
      opacity: 0;
      --angle: calc(var(--s) * 60deg);
      animation: sparkle-burst 1.2s ease-out forwards;
      animation-delay: calc(var(--s) * 55ms);
    }
    .sparkle:nth-of-type(even) {
      color: #6041c6;
      font-size: 0.95rem;
    }
    .cheer-pill {
      display: inline-flex;
      align-items: center;
      padding: 0.35rem 1.25rem;
      border-radius: 999px;
      background: linear-gradient(135deg, #6041c6, #8b5cf6);
      color: #ffffff;
      font-size: 1.2rem;
      font-weight: 800;
      letter-spacing: 0.03em;
      box-shadow: 0 4px 14px #6041c63d;
      animation: pill-pop 520ms cubic-bezier(0.22, 1.35, 0.36, 1) 120ms both;
    }
    @keyframes pill-pop {
      0% {
        opacity: 0;
        transform: translateY(10px) scale(0.8);
      }
      100% {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }
    @keyframes spin-rays {
      from {
        transform: rotate(0deg);
      }
      to {
        transform: rotate(360deg);
      }
    }
    @keyframes ring-expand {
      0% {
        opacity: 0.9;
        transform: scale(0.5);
      }
      100% {
        opacity: 0;
        transform: scale(2.6);
      }
    }
    @keyframes sparkle-burst {
      0% {
        opacity: 0;
        transform: rotate(var(--angle)) translateY(-1.6rem) scale(0.3);
      }
      30% {
        opacity: 1;
      }
      100% {
        opacity: 0;
        transform: rotate(var(--angle)) translateY(-4.4rem) scale(1.15);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .burst-ring,
      .sparkle {
        display: none;
      }
      .sunbeams,
      .cheer-pill {
        animation: none !important;
      }
    }
  `,
})
export class QuizCelebration {
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('confettiCanvas');

  /** Contatore incrementato a ogni risposta esatta per rilanciare l'effetto. */
  readonly trigger = input.required<number>();
  /** Abilita il breve suono celebrativo; disattivabile se serve silenzio in aula. */
  readonly soundEnabled = input(true);

  protected readonly sparkles = [0, 1, 2, 3, 4, 5] as const;
  protected readonly cheer = computed(() => {
    const index = Math.max(0, this.trigger() - 1) % CHEERS.length;

    return CHEERS[index] ?? CHEERS[0];
  });

  private frameId: number | null = null;
  private resizeListener: (() => void) | null = null;
  private audioCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private activeAudio: AudioContext | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => this.cleanup());

    effect(() => {
      const count = this.trigger();
      if (count <= 0) {
        return;
      }
      if (this.soundEnabled()) {
        this.playFanfare();
      }
      this.launchConfetti();
    });
  }

  private launchConfetti(): void {
    this.stopAnimation();
    if (this.prefersReducedMotion()) {
      return;
    }

    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) {
      return;
    }
    const context = canvas.getContext('2d');
    if (!context) {
      return;
    }

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(window.innerWidth * ratio));
      canvas.height = Math.max(1, Math.floor(window.innerHeight * ratio));
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    resize();
    this.resizeListener = resize;
    window.addEventListener('resize', resize);

    const width = window.innerWidth;
    const height = window.innerHeight;
    const particles: ConfettiParticle[] = [
      ...this.createVolley(width * 0.08, height * 0.92, -Math.PI / 3, 0.55, 32),
      ...this.createVolley(width * 0.92, height * 0.92, (-2 * Math.PI) / 3, 0.55, 32),
      ...this.createVolley(width * 0.5, height * 0.42, -Math.PI / 2, Math.PI * 1.4, 28),
    ];

    const startTime = performance.now();
    let lastTime = startTime;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      context.clearRect(0, 0, window.innerWidth, window.innerHeight);

      let alive = 0;
      for (const particle of particles) {
        particle.life += dt * 1000;
        if (particle.life >= particle.maxLife) {
          continue;
        }
        alive += 1;

        particle.vx *= 0.988;
        particle.vy = particle.vy * 0.992 + 740 * dt;
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        particle.rotation += particle.rotationSpeed * dt;
        particle.tilt += particle.tiltSpeed * dt;

        const remaining = 1 - particle.life / particle.maxLife;
        particle.alpha = remaining < 0.3 ? remaining / 0.3 : 1;

        this.drawParticle(context, particle);
      }

      if (alive > 0 && elapsed < MAX_DURATION_MS) {
        this.frameId = requestAnimationFrame(tick);
      } else {
        this.stopAnimation();
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  private createVolley(
    originX: number,
    originY: number,
    baseAngle: number,
    spread: number,
    count: number,
  ): ConfettiParticle[] {
    const shapes: readonly ParticleShape[] = ['ribbon', 'ribbon', 'star', 'dot'];

    return Array.from({ length: count }, (_, index) => {
      const angle = baseAngle + (Math.random() - 0.5) * spread;
      const speed = 460 + Math.random() * 520;

      return {
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 7 + Math.random() * 7,
        color: PALETTE[index % PALETTE.length]!,
        shape: shapes[index % shapes.length]!,
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 9,
        tilt: Math.random() * Math.PI * 2,
        tiltSpeed: 4 + Math.random() * 6,
        alpha: 1,
        life: 0,
        maxLife: 2200 + Math.random() * 1100,
      };
    });
  }

  private drawParticle(context: CanvasRenderingContext2D, particle: ConfettiParticle): void {
    context.save();
    context.globalAlpha = Math.max(0, Math.min(1, particle.alpha));
    context.translate(particle.x, particle.y);
    context.rotate(particle.rotation);
    context.fillStyle = particle.color;

    if (particle.shape === 'ribbon') {
      const flutter = Math.max(0.25, Math.abs(Math.cos(particle.tilt)));
      context.fillRect(
        -particle.size * 0.7,
        -particle.size * 0.45 * flutter,
        particle.size * 1.4,
        particle.size * 0.9 * flutter,
      );
    } else if (particle.shape === 'star') {
      this.drawStar(context, particle.size * 0.85, particle.size * 0.4);
    } else {
      context.beginPath();
      context.arc(0, 0, particle.size * 0.42, 0, Math.PI * 2);
      context.fill();
    }

    context.restore();
  }

  private drawStar(context: CanvasRenderingContext2D, outer: number, inner: number): void {
    context.beginPath();
    for (let point = 0; point < 10; point += 1) {
      const angle = (point * Math.PI) / 5 - Math.PI / 2;
      const radius = point % 2 === 0 ? outer : inner;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (point === 0) {
        context.moveTo(x, y);
      } else {
        context.lineTo(x, y);
      }
    }
    context.closePath();
    context.fill();
  }

  /** Breve arpeggio ascendente sintetizzato localmente, senza file audio esterni. */
  private playFanfare(): void {
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) {
      return;
    }

    this.closeAudio();

    try {
      const audio = new AudioCtor();
      this.activeAudio = audio;
      const now = audio.currentTime;
      const notes = [
        { freq: 523.25, delay: 0, duration: 0.16, type: 'triangle' as OscillatorType, gain: 0.12 },
        {
          freq: 659.25,
          delay: 0.08,
          duration: 0.16,
          type: 'triangle' as OscillatorType,
          gain: 0.12,
        },
        {
          freq: 783.99,
          delay: 0.16,
          duration: 0.2,
          type: 'triangle' as OscillatorType,
          gain: 0.13,
        },
        { freq: 1046.5, delay: 0.25, duration: 0.48, type: 'sine' as OscillatorType, gain: 0.15 },
        { freq: 1318.51, delay: 0.32, duration: 0.42, type: 'sine' as OscillatorType, gain: 0.08 },
      ];

      for (const note of notes) {
        const oscillator = audio.createOscillator();
        const envelope = audio.createGain();
        oscillator.type = note.type;
        oscillator.frequency.setValueAtTime(note.freq, now + note.delay);

        envelope.gain.setValueAtTime(0.0001, now + note.delay);
        envelope.gain.exponentialRampToValueAtTime(note.gain, now + note.delay + 0.02);
        envelope.gain.exponentialRampToValueAtTime(0.0001, now + note.delay + note.duration);

        oscillator.connect(envelope);
        envelope.connect(audio.destination);
        oscillator.start(now + note.delay);
        oscillator.stop(now + note.delay + note.duration + 0.02);
      }

      this.audioCloseTimer = setTimeout(() => this.closeAudio(), 1100);
    } catch {
      this.closeAudio();
    }
  }

  private prefersReducedMotion(): boolean {
    return (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  private stopAnimation(): void {
    const wasRunning = this.frameId !== null || this.resizeListener !== null;
    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
    if (this.resizeListener !== null) {
      window.removeEventListener('resize', this.resizeListener);
      this.resizeListener = null;
    }
    if (!wasRunning) {
      return;
    }
    const canvas = this.canvasRef()?.nativeElement;
    if (canvas) {
      const context = canvas.getContext('2d');
      context?.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  private closeAudio(): void {
    if (this.audioCloseTimer !== null) {
      clearTimeout(this.audioCloseTimer);
      this.audioCloseTimer = null;
    }
    if (this.activeAudio) {
      void this.activeAudio.close().catch(() => {
        /* Ignora errori di chiusura su browser che bloccano l'audio. */
      });
      this.activeAudio = null;
    }
  }

  private cleanup(): void {
    this.stopAnimation();
    this.closeAudio();
  }
}
