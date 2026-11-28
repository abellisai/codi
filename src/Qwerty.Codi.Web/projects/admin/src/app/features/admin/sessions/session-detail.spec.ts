import { signal } from '@angular/core';
import { TeacherRealtime } from '@core/teacher-realtime';
import { OverlayModule } from '@angular/cdk/overlay';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  ApiError,
  ApiService,
  Exercise,
  LessonExercise,
  ParticipantPreviewView,
  SessionParticipantDetail,
  SessionParticipantOverview,
  SessionStatus,
  SessionSummary,
  WorkspacePreviewReceipt,
} from '@core/api';
import { SessionDetail } from './session-detail';
import { SessionRegiaService } from './session-regia-service';

/** Sostituto deterministico del dispatcher: registra le richieste e restituisce quello che serve. */
class ApiStub {
  readonly queries: { name: string; payload: Record<string, unknown> }[] = [];
  readonly commands: { name: string; payload: Record<string, unknown> }[] = [];

  session: SessionSummary = summary('Lobby');
  participants: readonly SessionParticipantOverview[] = [];
  boxes: readonly LessonExercise[] = [];
  exercises: readonly Exercise[] = [];
  detail: SessionParticipantDetail | null = null;
  preview: ParticipantPreviewView | null = null;
  loadFailure: ApiError | null = null;
  commandFailure: ApiError | null = null;

  /** Permette di simulare l'aggiornamento del server dopo specifici comandi. */
  onCommand?: (name: string, payload: Record<string, unknown>) => void;

  async executeQuery<TResponse>(
    name: string,
    payload: Record<string, unknown> = {},
  ): Promise<TResponse> {
    this.queries.push({ name, payload });

    if (this.loadFailure !== null) {
      throw this.loadFailure;
    }

    switch (name) {
      case 'ListSessionParticipants':
        return this.participants as TResponse;
      case 'ListLessonExercises':
        return this.boxes as TResponse;
      case 'ListExercises':
        return this.exercises as TResponse;
      case 'GetParticipantDetail':
        return this.detail as TResponse;
      case 'GetParticipantPreview':
        return this.preview as TResponse;
      default:
        return this.session as TResponse;
    }
  }

  async executeCommand<TResponse>(
    name: string,
    payload: Record<string, unknown> = {},
  ): Promise<TResponse> {
    this.commands.push({ name, payload });

    if (this.commandFailure !== null) {
      throw this.commandFailure;
    }

    this.onCommand?.(name, payload);

    return {
      commandId: 'c1',
      sessionId: 's1',
      sessionRevision: this.session.sessionRevision,
      deliverySummary: { pending: 2, applied: 0, failed: 0 },
    } as TResponse;
  }
}

describe('SessionDetail', () => {
  let harness!: RouterTestingHarness;
  let api: ApiStub;
  const previews = signal<readonly WorkspacePreviewReceipt[]>([]);

  beforeEach(async () => {
    globalThis.localStorage?.removeItem('codi.regia.expectedStations.s1');
    globalThis.localStorage?.removeItem('codi.regia.activeExercise.s1');
    api = new ApiStub();
    previews.set([]);

    await TestBed.configureTestingModule({
      imports: [OverlayModule],
      providers: [
        {
          provide: TeacherRealtime,
          useValue: {
            online: signal(true),
            snapshot: signal(null),
            previews,
            observe: () => Promise.resolve(),
            stop: () => Promise.resolve(),
          },
        },
        { provide: ApiService, useValue: api },
        provideRouter([
          { path: 'sessions/:sessionId', component: SessionDetail },
          { path: 'sessions', component: SessionDetail },
        ]),
      ],
    }).compileComponents();
  });

  afterEach(() => {
    globalThis.localStorage?.removeItem('codi.regia.expectedStations.s1');
    globalThis.localStorage?.removeItem('codi.regia.activeExercise.s1');
  });

  it('legge la sessione, i partecipanti e la sequenza degli esercizi mostrando contesto e stato', async () => {
    api.boxes = [
      { id: 'b1', lessonId: 'lz1', exerciseId: 'e1', position: 1, rowVersion: '1' },
      { id: 'b2', lessonId: 'lz1', exerciseId: 'e2', position: 2, rowVersion: '1' },
    ];
    api.exercises = [
      { id: 'e1', title: 'Disegno', description: '', isArchived: false } as Exercise,
      { id: 'e2', title: 'Percorso', description: '', isArchived: false } as Exercise,
    ];

    await mount('Active');

    expect(api.queries.map((query) => query.name)).toContain('GetSession');
    expect(api.queries.map((query) => query.name)).toContain('ListSessionParticipants');
    expect(api.queries.map((query) => query.name)).toContain('ListLessonExercises');
    expect(pageText()).toContain('Lezione uno');
    expect(pageText()).toContain('Informatica');
    expect(pageText()).toContain('Classe 1A');
    expect(pageText()).toContain('Scuola Uno');
    expect(pageText()).toContain('In corso');
    expect(pageText()).toContain('Aperti');
    expect(pageText()).toContain('Disegno');
    expect(pageText()).toContain('Percorso');
    expect(pageText()).not.toContain('Revisione');
  });

  it('mostra solo il comando di ciclo di vita valido nello stato corrente', async () => {
    await mount('Lobby');
    expect(findButton('Apri l’aula')).not.toBeUndefined();
    expect(findButton('Concludi')).not.toBeUndefined();
    expect(findButton('Pausa')).toBeUndefined();
    expect(findButton('Riprendi')).toBeUndefined();

    api.session = summary('Active', true, '8');
    await TestBed.inject(SessionRegiaService).refresh();
    await flush();
    expect(findButton('Pausa')).not.toBeUndefined();
    expect(findButton('Concludi')).not.toBeUndefined();
    expect(findButton('Apri l’aula')).toBeUndefined();
    expect(findButton('Riprendi')).toBeUndefined();

    api.session = summary('Paused', true, '9');
    await TestBed.inject(SessionRegiaService).refresh();
    await flush();
    expect(findButton('Riprendi')).not.toBeUndefined();
    expect(findButton('Concludi')).not.toBeUndefined();
    expect(findButton('Pausa')).toBeUndefined();

    api.session = summary('Ended', false, '10');
    await TestBed.inject(SessionRegiaService).refresh();
    await flush();
    expect(findButton('Apri l’aula')).toBeUndefined();
    expect(findButton('Pausa')).toBeUndefined();
    expect(findButton('Riprendi')).toBeUndefined();
    expect(findButton('Concludi')).toBeUndefined();
  });

  it('valida le postazioni attese in Lobby, attende tutte le postazioni e sblocca gli esercizi quando sono pronte', async () => {
    api.boxes = [{ id: 'b1', lessonId: 'lz1', exerciseId: 'e1', position: 1, rowVersion: '1' }];
    api.exercises = [
      { id: 'e1', title: 'Percorso', description: '', isArchived: false } as Exercise,
    ];

    await mount('Lobby');

    const input = page().querySelector<HTMLInputElement>('#lobby-expected-stations')!;
    input.value = '0';
    input.dispatchEvent(new Event('input'));
    commandButton('Apri l’aula').click();
    await flush();

    // Numero non valido: errore accessibile e nessun comando inviato.
    expect(pageText()).toContain('Inserisci un numero intero da 1 a 50');
    expect(api.commands).toEqual([]);

    // Inserisce 2 postazioni attese e apre l'aula.
    input.value = '2';
    input.dispatchEvent(new Event('input'));
    api.session = summary('Active', true, '8', '24681357');
    commandButton('Apri l’aula').click();
    await flush();

    expect(api.commands).toEqual([
      { name: 'StartSession', payload: { sessionId: 's1', expectedSessionRevision: '7' } },
    ]);
    expect(pageText()).toContain('24681357');
    expect(pageText()).toContain('0');
    expect(pageText()).toContain('su 2');
    expect(pageText()).toContain('Mancano 2 postazioni');
    expect(buttonByAria('Avvia esercizio: Percorso').disabled).toBe(true);

    // Entra il primo bambino: manca ancora 1 postazione.
    api.participants = [
      participant({
        participantId: 'p1',
        displayName: 'Luca',
        attemptId: null,
        view: 'Waiting',
        interactionEnabled: false,
      }),
    ];
    await TestBed.inject(SessionRegiaService).refresh();
    await flush();
    expect(pageText()).toContain('Manca 1 postazione');
    expect(buttonByAria('Avvia esercizio: Percorso').disabled).toBe(true);

    // Entra il secondo bambino: tutte le postazioni pronte!
    api.participants = [
      participant({
        participantId: 'p1',
        displayName: 'Luca',
        attemptId: null,
        view: 'Waiting',
        interactionEnabled: false,
      }),
      participant({
        participantId: 'p2',
        displayName: 'Sara',
        attemptId: null,
        view: 'Waiting',
        interactionEnabled: false,
      }),
    ];
    await TestBed.inject(SessionRegiaService).refresh();
    await flush();
    expect(pageText()).toContain('Tutte le postazioni sono collegate');
    expect(buttonByAria('Avvia esercizio: Percorso').disabled).toBe(false);
  });

  it('permette di cambiare o rimuovere il numero di postazioni attese a lezione aperta', async () => {
    api.boxes = [{ id: 'b1', lessonId: 'lz1', exerciseId: 'e1', position: 1, rowVersion: '1' }];
    api.exercises = [
      { id: 'e1', title: 'Percorso', description: '', isArchived: false } as Exercise,
    ];
    api.participants = [
      participant({
        participantId: 'p1',
        displayName: 'Luca',
        attemptId: null,
        view: 'Waiting',
        interactionEnabled: false,
      }),
    ];

    await mount('Active');
    TestBed.inject(SessionRegiaService).setExpectedStations(3);
    await flush();

    expect(buttonByAria('Avvia esercizio: Percorso').disabled).toBe(true);

    // Il docente cambia il numero da 3 a 1 (es. 2 PC guasti).
    commandButton('Cambia numero').click();
    await flush();
    const editInput = page().querySelector<HTMLInputElement>('#edit-expected-stations')!;
    editInput.value = '1';
    editInput.dispatchEvent(new Event('input'));
    commandButton('Salva').click();
    await flush();

    expect(pageText()).toContain('Tutte le postazioni sono collegate');
    expect(buttonByAria('Avvia esercizio: Percorso').disabled).toBe(false);

    // Oppure rimuove del tutto il limite.
    commandButton('Cambia numero').click();
    await flush();
    commandButton('Nessun limite').click();
    await flush();
    expect(pageText()).toContain('1');
    expect(pageText()).toContain('alunno collegato');
  });

  it('mostra il codice di ingresso solo mentre la lezione è avviata o in pausa', async () => {
    await mount('Lobby');
    expect(pageText()).not.toContain('Codice da dettare agli alunni');

    api.session = summary('Active', true, '8', '24681357');
    commandButton('Apri l’aula').click();
    await flush();
    expect(pageText()).toContain('Codice da dettare agli alunni');
    expect(pageText()).toContain('24681357');
    expect(pageText()).toContain('Copia il codice');

    api.session = summary('Paused', true, '9', '24681357');
    await TestBed.inject(SessionRegiaService).refresh();
    await flush();
    expect(pageText()).toContain('24681357');

    api.session = summary('Ended', false, '10', '24681357');
    await TestBed.inject(SessionRegiaService).refresh();
    await flush();
    expect(pageText()).not.toContain('Codice da dettare agli alunni');
    expect(pageText()).not.toContain('24681357');
  });

  it('chiude e riapre gli ingressi con la revisione riletta', async () => {
    await mount('Active');
    api.session = summary('Active', false, '8');
    commandButton('Chiudi ingressi').click();
    await flush();
    expect(api.commands.at(-1)).toEqual({
      name: 'CloseAdmissions',
      payload: { sessionId: 's1', expectedSessionRevision: '7' },
    });
    expect(pageText()).toContain('Chiusi');

    api.session = summary('Active', true, '9');
    commandButton('Apri ingressi').click();
    await flush();
    expect(api.commands.at(-1)).toEqual({
      name: 'OpenAdmissions',
      payload: { sessionId: 's1', expectedSessionRevision: '8' },
    });
    expect(pageText()).toContain('Aperti');
  });

  it('mette in pausa e riprende con la revisione dello stato letto', async () => {
    await mount('Active');

    api.session = summary('Paused', true, '8');
    commandButton('Pausa').click();
    await flush();
    expect(api.commands.at(-1)).toEqual({
      name: 'Pause',
      payload: { sessionId: 's1', expectedSessionRevision: '7' },
    });

    api.session = summary('Active', true, '9');
    commandButton('Riprendi').click();
    await flush();
    expect(api.commands.at(-1)).toEqual({
      name: 'Resume',
      payload: { sessionId: 's1', expectedSessionRevision: '8' },
    });
  });

  it('conclude la sessione solo dopo la conferma del dialogo', async () => {
    api.participants = [participant()];
    await mount('Active');

    commandButton('Concludi').click();
    await flush();
    expect(dialogText()).toContain('Concludere la sessione?');
    expect(api.commands).toEqual([]);

    api.session = summary('Ended', false, '9');
    clickDialogButton('Concludi');
    await flush();

    expect(api.commands).toEqual([
      { name: 'EndSession', payload: { sessionId: 's1', expectedSessionRevision: '7' } },
    ]);
    expect(document.querySelector('hlm-dialog-content')).toBeNull();
    expect(findButton('Concludi')).toBeUndefined();
  });

  it('mostra le card dei partecipanti direttamente nella schermata di regia e offre la vista solo classe', async () => {
    api.participants = [participant(), participant({ participantId: 'p2', displayName: 'Sara' })];

    await mount('Active');

    expect(page().querySelectorAll('app-participant-card').length).toBe(2);
    expect(pageText()).toContain('Luca');
    expect(pageText()).toContain('Sara');
    expect(pageText()).toContain('2 collegati');
    expect(participantsLink()?.getAttribute('href')).toBe('/sessions/s1/participants');
  });

  it('avvia un esercizio in un clic inviando AssignExercise seguito da EnableActivity con la revisione aggiornata', async () => {
    api.boxes = [
      { id: 'b1', lessonId: 'lz1', exerciseId: 'e1', position: 1, rowVersion: '1' },
      { id: 'b2', lessonId: 'lz1', exerciseId: 'e2', position: 2, rowVersion: '1' },
    ];
    api.exercises = [
      { id: 'e1', title: 'Disegno', description: '', isArchived: false } as Exercise,
      { id: 'e2', title: 'Percorso', description: '', isArchived: false } as Exercise,
    ];
    api.participants = [
      participant({ attemptId: null, view: 'Waiting', interactionEnabled: false }),
    ];

    api.onCommand = (name) => {
      if (name === 'AssignExercise') {
        api.session = summary('Active', true, '8');
        api.participants = [participant({ interactionEnabled: false })];
      } else if (name === 'EnableActivity') {
        api.session = summary('Active', true, '9');
        api.participants = [participant({ interactionEnabled: true })];
      }
    };

    await mount('Active');

    buttonByAria('Avvia esercizio: Percorso').click();
    await flush();

    expect(api.commands).toEqual([
      {
        name: 'AssignExercise',
        payload: {
          sessionId: 's1',
          expectedSessionRevision: '7',
          lessonExerciseId: 'b2',
        },
      },
      {
        name: 'EnableActivity',
        payload: {
          sessionId: 's1',
          expectedSessionRevision: '8',
        },
      },
    ]);
    expect(pageText()).toContain('Esercizio avviato per la classe');
  });

  it('consente di assegnare bloccato e poi abilitare con Permetti di lavorare', async () => {
    api.boxes = [{ id: 'b1', lessonId: 'lz1', exerciseId: 'e1', position: 1, rowVersion: '1' }];
    api.exercises = [
      { id: 'e1', title: 'Disegno', description: '', isArchived: false } as Exercise,
    ];
    api.participants = [
      participant({ attemptId: null, view: 'Waiting', interactionEnabled: false }),
    ];

    api.onCommand = (name) => {
      if (name === 'AssignExercise') {
        api.session = summary('Active', true, '8');
        api.participants = [participant({ interactionEnabled: false })];
      } else if (name === 'EnableActivity') {
        api.session = summary('Active', true, '9');
        api.participants = [participant({ interactionEnabled: true })];
      }
    };

    await mount('Active');

    buttonByAria('Solo assegna bloccato: Disegno').click();
    await flush();

    expect(api.commands).toEqual([
      {
        name: 'AssignExercise',
        payload: { sessionId: 's1', expectedSessionRevision: '7', lessonExerciseId: 'b1' },
      },
    ]);
    expect(pageText()).toContain('controlli bloccati');

    commandButton('Permetti di lavorare').click();
    await flush();

    expect(api.commands.at(-1)).toEqual({
      name: 'EnableActivity',
      payload: { sessionId: 's1', expectedSessionRevision: '8' },
    });
  });

  it('nasconde i comandi avanzati di classe di default e li rende usabili quando aperti', async () => {
    api.participants = [participant({ interactionEnabled: true })];
    await mount('Active');

    expect(findButton('Esegui i programmi di tutti')).toBeUndefined();
    expect(findButton('Riavvia la classe')).toBeUndefined();

    commandButton('Comandi avanzati').click();
    await flush();

    expect(commandButton('Esegui i programmi di tutti').disabled).toBe(false);
    expect(commandButton('Riavvia la classe').disabled).toBe(false);

    commandButton('Esegui i programmi di tutti').click();
    await flush();

    expect(api.commands).toEqual([
      { name: 'RunProgram', payload: { sessionId: 's1', expectedSessionRevision: '7' } },
    ]);
  });

  it('mostra un rifiuto e rilegge la sessione, come un conflitto di stato', async () => {
    await mount('Lobby');
    api.commandFailure = new ApiError(
      'SessionStateConflict',
      409,
      'La sessione non è nello stato richiesto.',
    );

    commandButton('Apri l’aula').click();
    await flush();

    expect(api.commands.length).toBe(1);
    expect(pageText()).toContain('La sessione non è nello stato richiesto.');
    expect(api.queries.filter((query) => query.name === 'GetSession').length).toBe(2);
  });

  it('mostra l’errore e offre il ritorno all’elenco quando la sessione non è leggibile', async () => {
    api.loadFailure = new ApiError('ResourceNotFound', 404, 'Risorsa non trovata.');

    await mount('Lobby');

    expect(pageText()).toContain('Risorsa non trovata.');
    expect(returnLink()?.getAttribute('href')).toBe('/sessions');
  });

  it('dice che l’indirizzo è incompleto quando manca l’identificativo', async () => {
    harness = await RouterTestingHarness.create('/sessions');
    await flush();

    expect(pageText()).toContain('manca l’identificativo');
    expect(returnLink()?.getAttribute('href')).toBe('/sessions');
  });

  async function mount(status: SessionStatus): Promise<void> {
    api.session = summary(status);
    harness = await RouterTestingHarness.create('/sessions/s1');
    await flush();
  }

  async function flush(): Promise<void> {
    harness.detectChanges();
    await harness.fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    harness.detectChanges();
  }

  function page(): HTMLElement {
    const element = harness.routeNativeElement;
    if (element === null) {
      throw new Error('La pagina della route non è montata.');
    }

    return element;
  }

  function pageText(): string {
    return page().textContent ?? '';
  }

  function dialogText(): string {
    return document.querySelector('hlm-dialog-content')?.textContent ?? '';
  }

  function findButton(label: string): HTMLButtonElement | undefined {
    return [...page().querySelectorAll('button')].find(
      (candidate) => (candidate.textContent ?? '').trim() === label,
    );
  }

  function commandButton(label: string): HTMLButtonElement {
    const button = findButton(label);
    if (button === undefined) {
      throw new Error(`Pulsante non trovato: ${label}`);
    }
    return button;
  }

  function buttonByAria(aria: string): HTMLButtonElement {
    const button = [...page().querySelectorAll('button')].find(
      (candidate) => candidate.getAttribute('aria-label') === aria,
    );
    if (button === undefined) {
      throw new Error(`Pulsante con aria-label non trovato: ${aria}`);
    }
    return button;
  }

  function clickDialogButton(label: string): void {
    const content = document.querySelector('hlm-dialog-content');
    const button = [...(content?.querySelectorAll('button') ?? [])].find(
      (candidate) => (candidate.textContent ?? '').trim() === label,
    );
    if (content === null || button === undefined) {
      throw new Error(`Pulsante del dialogo non trovato: ${label}`);
    }
    button.click();
  }

  function participantsLink(): HTMLAnchorElement | null {
    return page().querySelector<HTMLAnchorElement>('a[href="/sessions/s1/participants"]');
  }

  function returnLink(): HTMLAnchorElement | null {
    return page().querySelector<HTMLAnchorElement>('a[href="/sessions"]');
  }
});

function summary(
  status: SessionStatus,
  admissionsOpen = status === 'Active',
  sessionRevision = '7',
  joinCode: string | null = '12345678',
): SessionSummary {
  return {
    id: 's1',
    status,
    admissionsOpen,
    joinCode,
    sessionRevision,
    startedAtUtc: status === 'Lobby' ? null : '2026-10-01T08:00:00Z',
    endedAtUtc: status === 'Ended' ? '2026-10-01T09:00:00Z' : null,
    lessonId: 'lz1',
    lessonTitle: 'Lezione uno',
    courseTitle: 'Informatica',
    classroomName: 'Classe 1A',
    schoolName: 'Scuola Uno',
  };
}

function participant(
  overrides: Partial<SessionParticipantOverview> = {},
): SessionParticipantOverview {
  return {
    participantId: 'p1',
    rowVersion: '5',
    displayName: 'Luca',
    stationId: null,
    admissionStatus: 'Admitted',
    connectionEpoch: '3',
    joinedAtUtc: '2026-10-01T08:05:00Z',
    excludedAtUtc: null,
    presence: 'Fresh',
    lastHeartbeatUtc: '2026-10-01T08:10:00Z',
    view: 'Exercise',
    interactionEnabled: true,
    teacherPaused: false,
    recoveryBlocked: false,
    executionGeneration: '0',
    hasDirective: false,
    attemptId: 'a1',
    attemptNumber: '1',
    attemptRowVersion: '2',
    attemptStatus: 'Ready',
    projectRevision: '0',
    lastSavedAtUtc: null,
    unreadMessages: 0,
    ...overrides,
  };
}
