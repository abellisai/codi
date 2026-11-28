import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { disabled, form, FormField, FormRoot, validate } from '@angular/forms/signals';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCheck,
  lucideChevronDown,
  lucideChevronUp,
  lucideCircleCheck,
  lucideCirclePlay,
  lucideCircleStop,
  lucideCopy,
  lucideEllipsisVertical,
  lucideEraser,
  lucideEye,
  lucideLock,
  lucideLockOpen,
  lucideMonitorPlay,
  lucidePause,
  lucidePencil,
  lucidePlay,
  lucideRocket,
  lucideRotateCcw,
  lucideSlidersHorizontal,
  lucideUsers,
  lucideUserX,
} from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { SessionParticipantOverview } from '@core/api';
import { EmptyState } from '@shared/components';
import { DetailHeader, type DetailCrumb } from '@shared/components/detail-header/detail-header';
import { buildParticipantActions, executeParticipantAction } from './participant-actions';
import {
  ParticipantCard,
  type ParticipantCardAction,
  type ParticipantCardActionEvent,
  type ParticipantRenameEvent,
} from './participant-card';
import { describeWork, type PreviewLine } from './preview-lines';
import { admissionsLabel, formatInstant, sessionStatusLabel } from './session-format';
import { SessionRegiaService } from './session-regia-service';

const MaxExpectedStations = 50;

/**
 * Regia semplificata della sessione (§6.1, §6.4, §10.4, §14.1, §14.3): un'unica schermata per
 * preparare l'aula, attendere le postazioni, lanciare gli esercizi della sequenza in un clic e
 * seguire in diretta ogni bambino della classe.
 *
 * Ogni comando dichiara la `expectedSessionRevision` letta dal server e rilegge sessione e
 * partecipanti prima di riabilitare i controlli (§10.7). Le azioni avanzate di classe restano
 * accessibili ma ripiegate per non appesantire la conduzione quotidiana.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HlmBadgeImports,
    HlmButtonImports,
    HlmCardImports,
    HlmDialogImports,
    HlmFieldImports,
    HlmInputImports,
    FormField,
    FormRoot,
    DetailHeader,
    EmptyState,
    ParticipantCard,
    RouterLink,
    NgIcon,
  ],
  providers: [
    provideIcons({
      lucideCheck,
      lucideChevronDown,
      lucideChevronUp,
      lucideCircleCheck,
      lucideCirclePlay,
      lucideCircleStop,
      lucideCopy,
      lucideEllipsisVertical,
      lucideEraser,
      lucideEye,
      lucideLock,
      lucideLockOpen,
      lucideMonitorPlay,
      lucidePause,
      lucidePencil,
      lucidePlay,
      lucideRocket,
      lucideRotateCcw,
      lucideSlidersHorizontal,
      lucideUsers,
      lucideUserX,
    }),
  ],
  selector: 'app-session-detail',
  styleUrl: './session-detail.css',
  templateUrl: './session-detail.html',
})
export class SessionDetail implements OnInit {
  /** Lo stato della sessione è condiviso con la vista estesa dei partecipanti. */
  private readonly regia = inject(SessionRegiaService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  /** Il dialogo di conferma della chiusura: vive in un portale, lo si chiude a chiusura riuscita. */
  private readonly confirmDialog = viewChild(HlmDialog);

  protected readonly sessionId = this.regia.sessionId;
  protected readonly session = this.regia.session;
  protected readonly loading = this.regia.loading;
  protected readonly busy = this.regia.busy;
  protected readonly error = this.regia.error;
  protected readonly missingId = this.regia.missingId;
  protected readonly online = this.regia.online;
  protected readonly commands = this.regia.commands;
  protected readonly notice = this.regia.notice;

  /** Partecipanti e dettaglio/anteprima condivisi con la vista a schermo intero. */
  protected readonly participants = this.regia.participants;
  protected readonly detail = this.regia.detail;
  protected readonly preview = this.regia.preview;
  protected readonly previewProblem = this.regia.previewProblem;

  /** Caselle della lezione mostrate direttamente in regia per scegliere l'esercizio in un clic. */
  protected readonly boxes = this.regia.boxes;
  protected readonly activeLessonExerciseId = this.regia.activeLessonExerciseId;

  /** Postazioni attese dal docente prima di sbloccare l'avvio degli esercizi. */
  protected readonly expectedStations = this.regia.expectedStations;
  protected readonly admittedCount = this.regia.admittedCount;
  protected readonly missingStations = this.regia.missingStations;
  protected readonly allStationsReady = this.regia.allStationsReady;

  /** Pannelli secondari tenuti chiusi per lasciare pulita la conduzione quotidiana. */
  protected readonly advancedOpen = signal(false);
  protected readonly editingStations = signal(false);

  protected readonly statusLabel = sessionStatusLabel;
  protected readonly admissions = admissionsLabel;
  protected readonly instant = formatInstant;

  /** Form di apertura aula (in Lobby): imposta le postazioni attese (facoltative) e apre l'aula. */
  private readonly lobbyModel = signal({ stations: '' });
  protected readonly lobbyForm = form(
    this.lobbyModel,
    (path) => {
      disabled(path, () => this.busy() || !this.canStart());
      validate(path.stations, ({ value }) => validateExpectedStations(value()));
    },
    {
      submission: {
        action: async () => {
          const parsed = parseExpectedStations(this.lobbyModel().stations);
          this.regia.setExpectedStations(parsed);
          await this.regia.start();
        },
        ignoreValidators: 'none',
        onInvalid: (field) => field().errorSummary()[0]?.fieldTree().focusBoundControl(),
      },
    },
  );

  /** Form inline per cambiare o togliere il numero di postazioni attese durante la lezione. */
  private readonly stationsModel = signal({ stations: '' });
  protected readonly stationsForm = form(
    this.stationsModel,
    (path) => {
      disabled(path, () => this.busy());
      validate(path.stations, ({ value }) => validateExpectedStations(value()));
    },
    {
      submission: {
        action: async () => {
          const parsed = parseExpectedStations(this.stationsModel().stations);
          this.regia.setExpectedStations(parsed);
          this.editingStations.set(false);
          this.stationsForm().reset();
        },
        ignoreValidators: 'none',
        onInvalid: (field) => field().errorSummary()[0]?.fieldTree().focusBoundControl(),
      },
    },
  );

  constructor() {
    // Carica automaticamente la sequenza della lezione appena la sessione è disponibile.
    effect(() => {
      const current = this.session();
      if (current === null || current.lessonId === '') {
        return;
      }
      untracked(() => {
        void this.regia.ensureBoxesLoaded();
      });
    });

    // Sincronizza il valore salvato nella form di lobby quando si apre una sessione in attesa.
    effect(() => {
      const expected = this.expectedStations();
      const status = this.session()?.status;
      if (status !== 'Lobby') {
        return;
      }
      untracked(() => {
        const text = expected === null ? '' : String(expected);
        if (this.lobbyModel().stations === '' && text !== '') {
          this.lobbyModel.set({ stations: text });
          this.lobbyForm().reset();
        }
      });
    });
  }

  /**
   * Codice di ingresso da dettare agli alunni (§9.4): si mostra solo mentre la sessione è in play —
   * avviata o in pausa — e non cambia con la pausa, così si detta una volta sola.
   */
  protected readonly joinCode = computed(() => {
    const current = this.session();
    if (current === null || (current.status !== 'Active' && current.status !== 'Paused')) {
      return null;
    }

    return current.joinCode;
  });

  /** Il codice è stato copiato: conferma l'azione senza spostare il focus dal pulsante. */
  protected readonly copied = signal(false);

  /** Percentuale della barra di attesa delle postazioni (0–100). */
  protected readonly stationsProgressPercent = computed(() => {
    const expected = this.expectedStations();
    if (expected === null || expected <= 0) {
      return 0;
    }
    return Math.min(100, Math.round((this.admittedCount() / expected) * 100));
  });

  /** Variante del badge di stato della sessione nell'intestazione. */
  protected readonly statusBadgeVariant = computed<'default' | 'secondary' | 'outline'>(() => {
    switch (this.session()?.status) {
      case 'Active':
        return 'default';
      case 'Paused':
        return 'secondary';
      default:
        return 'outline';
    }
  });

  /** Righe dell'anteprima dei blocchi per l'alunno attualmente aperto. */
  protected readonly previewLines = computed<readonly PreviewLine[]>(() =>
    describeWork(
      this.regia.preview()?.workspaceJson ?? null,
      this.regia.detail()?.assignment?.engineVersion ?? '',
    ),
  );

  /** Riepilogo rapido della classe: quanti sono in pausa o richiedono sblocco di recupero. */
  protected readonly recoveryCount = computed(
    () =>
      this.participants().filter(
        (participant) => participant.admissionStatus === 'Admitted' && participant.recoveryBlocked,
      ).length,
  );

  protected readonly pausedCount = computed(
    () =>
      this.participants().filter(
        (participant) =>
          participant.admissionStatus === 'Admitted' &&
          participant.teacherPaused &&
          !participant.recoveryBlocked,
      ).length,
  );

  /** Copia il codice negli appunti; senza permesso il codice resta comunque leggibile a schermo. */
  protected async copyJoinCode(): Promise<void> {
    const code = this.joinCode();
    if (code === null) {
      return;
    }

    try {
      await navigator.clipboard.writeText(code);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.copied.set(false);
    }
  }

  /** Titolo della pagina: la lezione della sessione, appena è letta. */
  protected readonly title = computed(() => this.session()?.lessonTitle ?? 'Sessione');

  /** Percorso: l'elenco e la sessione che si sta conducendo. */
  protected readonly crumbs = computed<readonly DetailCrumb[]>(() => [
    { label: 'Sessioni', link: ['/sessions'] },
    { label: this.title() },
  ]);

  /** Riga di contesto: corso, classe e scuola a cui appartiene la sessione. */
  protected readonly subtitle = computed(() => {
    const current = this.session();
    if (current === null) {
      return '';
    }

    return [current.courseTitle, current.classroomName, current.schoolName].join(' · ');
  });

  protected readonly canStart = this.regia.canStart;
  protected readonly canPause = this.regia.canPause;
  protected readonly canResume = this.regia.canResume;
  protected readonly canEnd = this.regia.canEnd;
  protected readonly canChangeAdmissions = computed(
    () => this.online() && ['Active', 'Paused'].includes(this.session()?.status ?? ''),
  );

  protected readonly canAssignClass = this.regia.canAssignClass;
  protected readonly canEnableClass = this.regia.canEnableClass;
  protected readonly hasLockedAssignedWork = this.regia.hasLockedAssignedWork;
  protected readonly canRunClass = this.regia.canRunClass;

  /** Spiega in italiano semplice perché non si può ancora avviare o eseguire un esercizio. */
  protected readonly activityDisabledReason = computed(() => {
    if (this.busy()) return 'Attendi che il comando in corso termini.';
    if (!this.online()) return 'Attendi il collegamento prima di usare i comandi.';
    const status = this.session()?.status;
    if (status === 'Lobby') return 'Prima apri l’aula per ottenere il codice.';
    if (status === 'Paused') return 'La classe è in pausa: riprendi la lezione per continuare.';
    if (status === 'Ended') return 'La lezione è conclusa.';
    if (status !== 'Active') return 'Attendi il caricamento della lezione.';

    const expected = this.expectedStations();
    const connected = this.admittedCount();
    if (expected !== null && connected < expected) {
      const missing = expected - connected;
      return `In attesa delle postazioni: collegate ${connected} su ${expected} (${missing === 1 ? 'manca 1 postazione' : `ne mancano ${missing}`}).`;
    }
    if (connected === 0) {
      return 'Attendi che almeno un bambino entri nella lezione.';
    }

    const admitted = this.participants().filter(
      (participant) => participant.admissionStatus === 'Admitted',
    );
    if (admitted.some((participant) => participant.recoveryBlocked)) {
      return 'Alcuni bambini sono in blocco di recupero: sbloccali dalle loro card qui sotto.';
    }
    if (
      admitted.some((participant) => participant.attemptId !== null && participant.teacherPaused)
    ) {
      return 'Alcuni bambini sono in pausa individuale: riprendili dalle loro card se vuoi comandare tutta la classe.';
    }
    return '';
  });

  ngOnInit(): void {
    this.regia.register();
    this.destroyRef.onDestroy(() => {
      this.regia.unregister();
    });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(async (parameters) => {
      this.editingStations.set(false);
      this.advancedOpen.set(false);
      this.lobbyModel.set({ stations: '' });
      this.lobbyForm().reset();
      await this.regia.show(parameters.get('sessionId') ?? '');
    });
  }

  protected async changeAdmissions(): Promise<void> {
    await this.regia.changeAdmissions();
  }

  protected async pause(): Promise<void> {
    await this.regia.pause();
  }

  protected async resume(): Promise<void> {
    await this.regia.resume();
  }

  protected async confirmEnd(): Promise<void> {
    await this.regia.end();
    this.confirmDialog()?.close();
  }

  /** Flusso principale (1 clic): assegna l'esercizio e abilita subito la classe a lavorare. */
  protected async launchExercise(lessonExerciseId: string): Promise<void> {
    await this.regia.assignAndEnable(lessonExerciseId);
  }

  /** Assegnazione bloccata: utile se il docente vuole prima spiegare alla LIM. */
  protected async assignLocked(lessonExerciseId: string): Promise<void> {
    await this.regia.assign(lessonExerciseId);
  }

  protected async enableClass(): Promise<void> {
    await this.regia.enableClass();
  }

  protected async runClass(): Promise<void> {
    await this.regia.runClass();
  }

  protected async restartClass(): Promise<void> {
    await this.regia.restartClass();
  }

  protected toggleAdvanced(): void {
    this.advancedOpen.update((open) => !open);
  }

  protected openStationsEditor(): void {
    const current = this.expectedStations();
    this.stationsModel.set({ stations: current === null ? '' : String(current) });
    this.stationsForm().reset();
    this.editingStations.set(true);
    setTimeout(() => this.stationsForm.stations().focusBoundControl());
  }

  protected cancelStationsEditor(): void {
    this.editingStations.set(false);
    this.stationsForm().reset();
  }

  protected clearExpectedStations(): void {
    this.regia.setExpectedStations(null);
    this.editingStations.set(false);
    this.stationsForm().reset();
  }

  protected isOpen(participant: SessionParticipantOverview): boolean {
    return this.regia.detailFor() === participant.participantId;
  }

  protected actionsFor(participant: SessionParticipantOverview): readonly ParticipantCardAction[] {
    return buildParticipantActions(participant, this.regia);
  }

  protected async runParticipantAction(event: ParticipantCardActionEvent): Promise<void> {
    await executeParticipantAction(event, this.regia);
  }

  protected async renameParticipant(event: ParticipantRenameEvent): Promise<void> {
    await this.regia.updateParticipant(event.participant, event.displayName);
  }
}

function parseExpectedStations(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return null;
  }
  if (!/^\d+$/.test(trimmed)) {
    return Number.NaN;
  }
  return Number.parseInt(trimmed, 10);
}

function validateExpectedStations(raw: string): { kind: string; message: string } | undefined {
  const parsed = parseExpectedStations(raw);
  if (parsed === null) {
    return undefined;
  }
  if (Number.isNaN(parsed) || parsed < 1 || parsed > MaxExpectedStations) {
    return {
      kind: 'stations',
      message: `Inserisci un numero intero da 1 a ${MaxExpectedStations}, oppure lascia vuoto.`,
    };
  }
  return undefined;
}
