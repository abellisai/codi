import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { QuizCelebration } from './quiz-celebration';

describe('Effetto celebrativo del quiz', () => {
  let reduceMotion: boolean;
  let rafCallback: FrameRequestCallback | null;
  let cancelRaf: ReturnType<typeof vi.fn>;
  let getContextSpy: ReturnType<typeof vi.spyOn>;
  let audioInstances: number;
  let audioClose: ReturnType<typeof vi.fn>;
  let clearRect: ReturnType<typeof vi.fn>;
  let fillRect: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    reduceMotion = false;
    rafCallback = null;
    audioInstances = 0;
    audioClose = vi.fn(() => Promise.resolve());
    clearRect = vi.fn();
    fillRect = vi.fn();
    cancelRaf = vi.fn();

    getContextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      setTransform: vi.fn(),
      clearRect,
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      fillRect,
      beginPath: vi.fn(),
      arc: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      globalAlpha: 1,
      fillStyle: '',
    } as unknown as CanvasRenderingContext2D);

    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return reduceMotion;
      },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: FrameRequestCallback) => {
        rafCallback = cb;

        return 42;
      }),
    );
    vi.stubGlobal('cancelAnimationFrame', cancelRaf);

    vi.stubGlobal(
      'AudioContext',
      class {
        currentTime = 0;
        destination = {};
        constructor() {
          audioInstances += 1;
        }
        createOscillator() {
          return {
            type: 'sine',
            frequency: { setValueAtTime: vi.fn() },
            connect: vi.fn(),
            start: vi.fn(),
            stop: vi.fn(),
          };
        }
        createGain() {
          return {
            gain: {
              setValueAtTime: vi.fn(),
              exponentialRampToValueAtTime: vi.fn(),
            },
            connect: vi.fn(),
          };
        }
        close = audioClose;
      },
    );
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('lancia coriandoli e fanfara e rilascia le risorse alla distruzione', () => {
    const fixture = TestBed.createComponent(QuizCelebration);
    fixture.componentRef.setInput('trigger', 1);
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('.wow-stage')?.getAttribute('aria-hidden')).toBe('true');
    expect(page.querySelector('.confetti-canvas')?.getAttribute('aria-hidden')).toBe('true');
    expect(page.querySelector('.cheer-pill')?.textContent?.trim()).toBe('Fantastico!');
    expect(rafCallback).not.toBeNull();
    expect(audioInstances).toBe(1);

    rafCallback?.(performance.now() + 16);
    expect(clearRect).toHaveBeenCalled();

    fixture.destroy();
    expect(cancelRaf).toHaveBeenCalledWith(42);
    expect(audioClose).toHaveBeenCalled();
  });

  it('non avvia animazioni su canvas quando il dispositivo riduce il movimento', () => {
    reduceMotion = true;
    const fixture = TestBed.createComponent(QuizCelebration);
    fixture.componentRef.setInput('trigger', 2);
    fixture.detectChanges();

    expect(getContextSpy).not.toHaveBeenCalled();
    expect(clearRect).not.toHaveBeenCalled();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.cheer-pill')?.textContent?.trim(),
    ).toBe('Super!');
  });

  it('non riproduce il suono quando è disattivato', () => {
    const fixture = TestBed.createComponent(QuizCelebration);
    fixture.componentRef.setInput('soundEnabled', false);
    fixture.componentRef.setInput('trigger', 1);
    fixture.detectChanges();

    expect(audioInstances).toBe(0);
  });
});
