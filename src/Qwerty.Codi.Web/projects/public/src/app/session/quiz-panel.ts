import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { ApiService, Attempt, QuizOutcome, toApiError } from '@codi/api';
import { AttemptTransport } from '../core/attempt-transport';
import { workspaceDigest } from '../core/attempt-autosave';
import { WorkspacePreviewPublisher } from '../core/workspace-preview';
import { ResultFeedback } from '../shared/result-feedback';
import { QuizCelebration } from './quiz-celebration';

/** Il verbale di risposta dell'alunno, nella forma che il server si aspetta (§13.9). */
function answerRecord(answer: string): string {
  return JSON.stringify({ answer });
}

/**
 * Pannello di un esercizio dichiarativo (§13.9): l'alunno legge la rappresentazione, scrive la
 * risposta e riceve un esito.
 *
 * Non monta Blockly e non parla con il worker del player: non c'è un progetto da comporre né
 * un'esecuzione da governare. Il lavoro del tentativo è il verbale di risposta, e la correzione la
 * fa il server — l'unico che conosce la risposta attesa, perché vive nella soluzione privata della
 * versione pubblicata e non esce mai verso gli alunni.
 *
 * Il pannello si salva da sé invece di passare dal salvataggio automatico: la risposta si salva
 * quando il bambino la conferma, non mentre la digita, e non ha senso salvare ogni lettera di una
 * risposta che verrà comunque corretta alla conferma.
 */
@Component({
  imports: [QuizCelebration, ResultFeedback],
  selector: 'app-quiz-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="quiz-box" [class.celebrating]="isCorrect()" [class.wrong-shake]="isWrong()">
      @if (stimulus(); as text) {
        <p class="stimulus" aria-label="Che cosa devi leggere">{{ text }}</p>
      }
      @if (prompt(); as question) {
        <p class="prompt">{{ question }}</p>
      }

      <div class="answer-row">
        <label for="quiz-answer">La tua risposta</label>
        <div class="answer-field">
          <input
            id="quiz-answer"
            type="text"
            [attr.inputmode]="numericAnswer() ? 'numeric' : 'text'"
            autocomplete="off"
            placeholder="Scrivi qui…"
            [value]="answer()"
            [disabled]="!enabled() || busy()"
            (input)="onInput($event)"
            (keydown.enter)="confirm()"
          />
          @if (isCorrect()) {
            <span class="answer-check" aria-hidden="true">✓</span>
          }
        </div>
      </div>

      <p class="actions quiz-actions">
        <button
          class="go-action"
          type="button"
          [disabled]="!enabled() || busy()"
          (click)="confirm()"
        >
          Conferma
        </button>
        <button
          class="quiet-button sound-toggle"
          type="button"
          [attr.aria-pressed]="soundEnabled()"
          (click)="toggleSound()"
        >
          <span aria-hidden="true">{{ soundEnabled() ? '🔊' : '🔇' }}</span>
          <span>{{ soundEnabled() ? 'Suono attivo' : 'Suono spento' }}</span>
        </button>
      </p>

      @if (problem(); as message) {
        <p role="alert">{{ message }}</p>
      }
      @if (isCorrect()) {
        <app-quiz-celebration [trigger]="celebrationCount()" [soundEnabled]="soundEnabled()" />
      }
      @if (outcome(); as result) {
        <app-result-feedback
          class="outcome"
          [success]="result.correct"
          [message]="result.correct ? result.successMessage : result.wrongMessage"
        />
      }
    </div>
  `,
  styles: `
    .quiz-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 0.85rem;
      border-radius: 1.35rem;
      padding: 0.5rem;
      transition:
        background 320ms ease,
        box-shadow 320ms ease;
    }
    .quiz-box.celebrating {
      background: radial-gradient(circle at 50% 18%, #fffbe6 0%, #edfdf3 55%, transparent 100%);
      box-shadow: 0 0 0 3px #a7e6bf80;
    }
    .stimulus {
      position: relative;
      overflow: hidden;
      margin: 0;
      padding: 1rem 1.75rem;
      min-width: min(100%, 16rem);
      border-radius: 1.25rem;
      background: #f0ecfe;
      border: 2px solid #d5c9f7;
      color: #3f2294;
      font-size: clamp(2rem, 4.5vw, 3rem);
      letter-spacing: 0.22rem;
      font-weight: 800;
      line-height: 1.2;
      transition:
        background 260ms ease,
        border-color 260ms ease,
        color 260ms ease,
        box-shadow 260ms ease;
    }
    .celebrating .stimulus {
      background: linear-gradient(135deg, #fff5c4, #dff9ea);
      border-color: #22a35a;
      color: #0f5c35;
      box-shadow:
        0 10px 24px #16a34a26,
        0 0 0 4px #ffcb3d55;
      animation: stimulus-wow 640ms cubic-bezier(0.22, 1.35, 0.36, 1);
    }
    .celebrating .stimulus::after {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(110deg, transparent 20%, #ffffffb3 48%, transparent 76%);
      transform: translateX(-120%);
      animation: shimmer-sweep 950ms ease-out 120ms forwards;
    }
    .prompt {
      margin: 0.2rem 0 0.4rem;
      font-size: 1.35rem;
      font-weight: 700;
      color: var(--ink);
    }
    .answer-row {
      width: min(100%, 24rem);
    }
    .answer-field {
      position: relative;
    }
    .answer-row input {
      font-size: 1.5rem;
      font-weight: 700;
      text-align: center;
      padding: 0.75rem 2.8rem;
    }
    .celebrating .answer-row input {
      background: #e9fbf0;
      border-color: #16a34a;
      color: #0f5c35;
      box-shadow: 0 0 0 4px #22c55e33;
      animation: answer-bounce 500ms cubic-bezier(0.22, 1.35, 0.36, 1);
    }
    .wrong-shake .answer-field {
      animation: answer-wobble 420ms ease-in-out;
    }
    .answer-check {
      position: absolute;
      right: 0.75rem;
      top: 50%;
      transform: translateY(-50%);
      display: grid;
      place-items: center;
      width: 2.1rem;
      height: 2.1rem;
      border-radius: 50%;
      background: #16a34a;
      color: #ffffff;
      font-size: 1.25rem;
      font-weight: 800;
      pointer-events: none;
      animation: check-pop 420ms cubic-bezier(0.22, 1.45, 0.36, 1) both;
    }
    .quiz-actions {
      justify-content: center;
      margin: 0.25rem 0 0;
    }
    .quiz-actions .go-action {
      min-width: 13rem;
      font-size: 1.25rem;
    }
    .sound-toggle {
      min-height: 3rem;
      min-width: 3rem;
    }
    .outcome {
      width: 100%;
      text-align: left;
      font-size: 1.15rem;
      font-weight: 700;
    }
    @keyframes stimulus-wow {
      0% {
        transform: scale(0.94);
      }
      55% {
        transform: scale(1.06);
      }
      100% {
        transform: scale(1);
      }
    }
    @keyframes shimmer-sweep {
      to {
        transform: translateX(130%);
      }
    }
    @keyframes answer-bounce {
      0% {
        transform: scale(0.97);
      }
      60% {
        transform: scale(1.04);
      }
      100% {
        transform: scale(1);
      }
    }
    @keyframes answer-wobble {
      0%,
      100% {
        transform: translateX(0);
      }
      22% {
        transform: translateX(-7px);
      }
      50% {
        transform: translateX(7px);
      }
      78% {
        transform: translateX(-4px);
      }
    }
    @keyframes check-pop {
      0% {
        opacity: 0;
        transform: translateY(-50%) scale(0.3);
      }
      100% {
        opacity: 1;
        transform: translateY(-50%) scale(1);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .celebrating .stimulus,
      .celebrating .stimulus::after,
      .celebrating .answer-row input,
      .wrong-shake .answer-field,
      .answer-check {
        animation: none !important;
      }
    }
  `,
})
export class QuizPanel {
  private readonly transport = inject(AttemptTransport);
  private readonly api = inject(ApiService);
  private readonly preview = inject(WorkspacePreviewPublisher);

  readonly definitionJson = input.required<string>();
  readonly attempt = input.required<Attempt>();
  readonly connectionEpoch = input.required<string>();
  /** Vero quando l’insegnante lascia lavorare: fuori da lì il pannello è in sola lettura. */
  readonly enabled = input(false);

  /** Risposta salvata e confermata: la pagina rilegge il lavoro appena scritto. */
  readonly confirmed = output<void>();

  protected readonly answer = signal('');
  protected readonly busy = signal(false);
  protected readonly problem = signal('');
  protected readonly outcome = signal<QuizOutcome | null>(null);
  protected readonly celebrationCount = signal(0);
  protected readonly soundEnabled = signal(true);

  protected readonly isCorrect = computed(() => this.outcome()?.correct === true);
  protected readonly isWrong = computed(() => this.outcome()?.correct === false);

  /** Rappresentazione da leggere, dalla definizione pubblicata. */
  protected readonly stimulus = computed(() => this.read('stimulus'));
  protected readonly numericAnswer = computed(() => this.read('match') === 'Integer');
  /** Che cosa deve produrre l'alunno. */
  protected readonly prompt = computed(() => this.read('prompt'));

  /** Conferma la risposta: la salva e chiede l'esito al server. */
  protected async confirm(): Promise<void> {
    if (!this.enabled() || this.busy()) {
      return;
    }

    const attempt = this.attempt();
    const workspace = answerRecord(this.answer());
    // L'impronta è asincrona: senza attenderla partirebbe una promessa, che il server leggerebbe
    // come un oggetto vuoto e rifiuterebbe come corpo non corrispondente.
    const hash = await workspaceDigest(workspace);
    this.busy.set(true);
    this.problem.set('');

    try {
      await this.transport.save(attempt.attemptId, 'workspace', {
        saveId: crypto.randomUUID(),
        connectionEpoch: this.connectionEpoch(),
        baseRowVersion: attempt.rowVersion ?? '1',
        // La revisione avanza di uno: una risposta confermata è un lavoro nuovo, anche se il testo
        // è lo stesso di prima. Il nome del campo è quello del contratto
        // (`clientProjectRevision`), non quello del DTO: un nome diverso è un corpo che il server
        // non sa leggere, e il salvataggio viene rifiutato con «formato non corrispondente».
        clientProjectRevision: (BigInt(attempt.projectRevision) + 1n).toString(),
        workspaceJson: workspace,
        workspaceHash: hash,
      });
      this.confirmed.emit();
      // Anche una risposta è lavoro dell'alunno, e il docente la vede dall'anteprima: per un
      // esercizio dichiarativo il «progetto» è il verbale, e senza pubblicarlo la card del docente
      // resterebbe vuota. L'anteprima è immediata e non è un salvataggio (§15.5).
      this.preview.publishNow(workspace, true);
      const result = await this.api.executeQuery<QuizOutcome>('GetQuizOutcome', {});
      this.outcome.set(result);
      if (result.correct) {
        this.celebrationCount.update((count) => count + 1);
      }
    } catch (failure) {
      this.problem.set(toApiError(failure).message);
    } finally {
      this.busy.set(false);
    }
  }

  protected toggleSound(): void {
    this.soundEnabled.update((active) => !active);
  }

  protected onInput(event: Event): void {
    this.answer.set((event.target as HTMLInputElement).value);
    this.outcome.set(null);
  }

  /** Legge una proprietà di testo dalla definizione; una definizione illeggibile non la inventa. */
  private read(property: string): string {
    try {
      const value = JSON.parse(this.definitionJson())?.quiz?.[property];

      return typeof value === 'string' ? value : '';
    } catch {
      return '';
    }
  }
}
