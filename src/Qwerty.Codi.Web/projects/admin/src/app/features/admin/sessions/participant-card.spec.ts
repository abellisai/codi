import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideIcons } from '@ng-icons/core';
import {
  lucideEllipsisVertical,
  lucideEraser,
  lucideEye,
  lucidePause,
  lucidePlay,
} from '@ng-icons/lucide';
import {
  ParticipantMessage,
  ParticipantPreviewView,
  SessionParticipantDetail,
  SessionParticipantOverview,
} from '@core/api';
import { ParticipantCard, type ParticipantCardAction } from './participant-card';
import type { PreviewLine } from './preview-lines';

/**
 * La card è un componente di presentazione: riceve la riga del partecipante e le azioni già
 * decise dalla pagina e le rende in italiano chiaro, con azioni primarie visibili e azioni
 * secondarie raccolte nel menu «Altre azioni».
 */
describe('ParticipantCard', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideIcons({
          lucideEllipsisVertical,
          lucideEraser,
          lucideEye,
          lucidePause,
          lucidePlay,
        }),
      ],
    }).compileComponents();
  });

  it('mostra nome, postazione, presenza e stato in italiano chiaro senza gergo tecnico', () => {
    const fixture = render({
      participant: participant({
        stationId: 'PC-3',
        view: 'Exercise',
        interactionEnabled: true,
        attemptNumber: '2',
        attemptStatus: 'Running',
        projectRevision: '5',
        observedState: {
          connectionEpoch: '3',
          effectiveRevision: '9',
          attemptId: 'a1',
          executionGeneration: '1',
          sequence: '4',
          runtimeStatus: 'Completed',
          reason: null,
          runId: 'r1',
          workspaceHash: 'h5',
          scene: null,
          receivedAtUtc: '2026-10-01T08:12:00Z',
        },
      }),
    });

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Luca');
    expect(text).toContain('Postazione PC-3');
    expect(text).toContain('Connesso');
    expect(text).toContain('Completato');
    expect(text).toContain('Tentativo 2 · In esecuzione');
    expect(text).not.toContain('Exercise');
    expect(text).not.toContain('progetto rev.');
  });

  it('omette la riga della postazione quando il server non la conosce', () => {
    const fixture = render({ participant: participant({ stationId: null }) });
    expect(fixture.nativeElement.textContent as string).not.toContain('postazione');
  });

  it('dichiara l’esclusione quando l’ammissione non è «Admitted»', () => {
    const fixture = render({ participant: participant({ admissionStatus: 'Excluded' }) });

    expect(fixture.nativeElement.textContent as string).toContain('Escluso');
  });

  it('mostra il blocco di recupero quando l’alunno è bloccato dopo il reload', () => {
    const fixture = render({
      participant: participant({ recoveryBlocked: true, interactionEnabled: false }),
    });

    // §12.3: il blocco deve vedersi a colpo d'occhio e dire che il lavoro è conservato.
    expect(fixture.nativeElement.textContent as string).toContain(
      'Blocco di recupero: controlli chiusi, lavoro conservato',
    );
    expect((fixture.nativeElement as HTMLElement).querySelector('.flag.recovery')).not.toBeNull();
  });

  it('non mostra il blocco di recupero quando l’alunno non è bloccato', () => {
    const fixture = render({ participant: participant() });

    expect((fixture.nativeElement as HTMLElement).querySelector('.flag.recovery')).toBeNull();
  });

  it('rende le azioni primarie con etichetta leggibile e disabilita quelle non ammesse', () => {
    const fixture = render({
      participant: participant(),
      actions: [
        {
          key: 'detail',
          label: 'Dettaglio dell’alunno',
          shortLabel: 'Guarda',
          icon: 'lucideEye',
          enabled: true,
          toggle: true,
          placement: 'primary',
        },
        {
          key: 'pause',
          label: 'Metti in pausa',
          shortLabel: 'Pausa',
          icon: 'lucidePause',
          enabled: false,
          placement: 'primary',
        },
      ],
    });

    const detailBtn = buttonByLabel(fixture, 'Dettaglio dell’alunno: Luca');
    const pauseBtn = buttonByLabel(fixture, 'Metti in pausa: Luca');
    expect((detailBtn.textContent ?? '').trim()).toBe('Guarda');
    expect((pauseBtn.textContent ?? '').trim()).toBe('Pausa');
    expect(detailBtn.disabled).toBe(false);
    expect(pauseBtn.disabled).toBe(true);
  });

  it('raccoglie le azioni secondarie nel menu Altre azioni con etichetta completa e conferme', () => {
    const fixture = render({
      participant: participant(),
      actions: [
        {
          key: 'pause',
          label: 'Metti in pausa',
          shortLabel: 'Pausa',
          icon: 'lucidePause',
          enabled: true,
          placement: 'primary',
        },
        {
          key: 'reset',
          label: 'Azzera il lavoro',
          icon: 'lucideEraser',
          enabled: true,
          requiresConfirmation: true,
          confirmText: 'Il lavoro dell’alunno sarà archiviato.',
          placement: 'secondary',
        },
      ],
    });

    // Prima di aprire il menu le azioni secondarie non affollano la card.
    expect((fixture.nativeElement as HTMLElement).querySelector('.more-menu')).toBeNull();

    buttonByLabel(fixture, 'Altre azioni: Luca').click();
    fixture.detectChanges();

    const trigger = buttonByLabel(fixture, 'Azzera il lavoro: Luca');
    expect((trigger.textContent ?? '').trim()).toBe('Azzera il lavoro');
    expect(trigger.querySelector('ng-icon')).not.toBeNull();
    expect(trigger.closest('hlm-dialog')).not.toBeNull();
  });

  it('non offre alcuna azione mentre un comando è in corso', () => {
    const fixture = render({
      participant: participant(),
      busy: true,
      actions: [{ key: 'run', label: 'Avvia il progetto', icon: 'lucidePlay', enabled: true }],
    });

    expect(buttonByLabel(fixture, 'Avvia il progetto: Luca').disabled).toBe(true);
  });

  it('segnala alla pagina l’azione richiesta', () => {
    const fixture = render({
      participant: participant(),
      actions: [{ key: 'run', label: 'Avvia il progetto', icon: 'lucidePlay', enabled: true }],
    });

    const emitted: { participant: SessionParticipantOverview; key: string }[] = [];
    fixture.componentInstance.action.subscribe((event) => emitted.push(event));

    buttonByLabel(fixture, 'Avvia il progetto: Luca').click();

    expect(emitted).toEqual([{ participant: participant(), key: 'run' }]);
  });

  it('mostra dettaglio tecnico e blocchi solo per la card selezionata', () => {
    const fixture = render({
      participant: participant(),
      isSelected: false,
      detail: detail(),
      preview: previewView(),
      previewLines: lines(),
    });

    // Non selezionata: il dettaglio e i blocchi non si vedono.
    expect(fixture.nativeElement.querySelector('.detail')).toBeNull();

    fixture.componentRef.setInput('isSelected', true);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(fixture.nativeElement.querySelector('.detail')).not.toBeNull();
    expect(text).toContain('Percorso');
    expect(text).toContain('rev. 1');
    expect(text).toContain('quando si avvia');
  });

  it('dichiara l’assenza di anteprima e distingue un problema di lettura', () => {
    const fixture = render({ participant: participant(), isSelected: true, detail: detail() });

    expect(fixture.nativeElement.textContent as string).toContain('Nessuna anteprima ricevuta');

    fixture.componentRef.setInput('preview', previewView());
    fixture.componentRef.setInput('previewProblem', 'Anteprima non leggibile');
    fixture.detectChanges();

    const problem = fixture.nativeElement.querySelector('.preview-problem') as HTMLElement | null;
    expect(problem?.textContent).toContain('Anteprima non leggibile');
  });

  it('mostra i non letti e il thread aperto, con i due autori distinti', () => {
    const fixture = render({
      participant: participant({ unreadMessages: 2 }),
      chatOpen: true,
      chat: [
        message({ messageId: 'm1', text: 'Come sta andando?' }),
        message({
          messageId: 'm2',
          author: 'Participant',
          text: 'Ho finito il percorso',
        }),
      ],
    });

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('2 messaggi non letti');
    expect(text).toContain('Come sta andando?');
    expect(text).toContain('Ho finito il percorso');
    expect(text).toContain('Tu');
    expect(fixture.nativeElement.querySelectorAll('.chat-message').length).toBe(2);
  });

  it('non mostra la chat quando è chiusa', () => {
    const fixture = render({
      participant: participant({ unreadMessages: 3 }),
      chatOpen: false,
      chat: [message()],
    });

    expect(fixture.nativeElement.querySelector('.chat')).toBeNull();
    expect(fixture.nativeElement.textContent as string).toContain('3 messaggi non letti');
  });

  it('distingue il thread vuoto da un problema di lettura', async () => {
    const fixture = render({ participant: participant(), chatOpen: true, chat: [] });

    expect(fixture.nativeElement.textContent as string).toContain('ancora vuota');

    fixture.componentRef.setInput('chatProblem', 'Thread non leggibile');
    await settle(fixture);

    const problem = fixture.nativeElement.querySelector('.chat-problem') as HTMLElement | null;
    expect(problem?.textContent).toContain('Thread non leggibile');
  });

  it('invia il messaggio digitato e svuota la bozza solo alla conferma dal thread', async () => {
    const fixture = render({ participant: participant(), chatOpen: true, chat: [] });
    const emitted: { participant: SessionParticipantOverview; text: string }[] = [];
    fixture.componentInstance.chatSend.subscribe((event) => emitted.push(event));

    sendChat(fixture, '  Bravo, continua così  ');
    await settle(fixture);

    expect(emitted).toEqual([{ participant: participant(), text: 'Bravo, continua così' }]);
    expect(chatTextarea(fixture).value).toBe('  Bravo, continua così  ');

    fixture.componentRef.setInput('chat', [message({ text: 'Bravo, continua così' })]);
    await settle(fixture);

    expect(chatTextarea(fixture).value).toBe('');
  });

  it('non invia un messaggio vuoto e dichiara l’errore sul campo', async () => {
    const fixture = render({ participant: participant(), chatOpen: true, chat: [] });
    const emitted: unknown[] = [];
    fixture.componentInstance.chatSend.subscribe((event) => emitted.push(event));

    sendChat(fixture, '   ');
    await settle(fixture);

    expect(emitted).toEqual([]);
    const error = fixture.nativeElement.querySelector('hlm-field-error') as HTMLElement | null;
    expect(error).not.toBeNull();
    expect(error?.getAttribute('role')).toBe('alert');
    expect(error?.textContent).toContain('Scrivi un messaggio da inviare all’alunno.');
  });

  function render(inputs: {
    participant: SessionParticipantOverview;
    actions?: readonly ParticipantCardAction[];
    isSelected?: boolean;
    busy?: boolean;
    detail?: SessionParticipantDetail | null;
    preview?: ParticipantPreviewView | null;
    previewLines?: readonly PreviewLine[];
    previewProblem?: string;
    chat?: readonly ParticipantMessage[];
    chatProblem?: string;
    chatBusy?: boolean;
    chatOpen?: boolean;
  }): ComponentFixture<ParticipantCard> {
    const fixture = TestBed.createComponent(ParticipantCard);
    fixture.componentRef.setInput('participant', inputs.participant);
    fixture.componentRef.setInput('actions', inputs.actions ?? []);
    fixture.componentRef.setInput('isSelected', inputs.isSelected ?? false);
    fixture.componentRef.setInput('busy', inputs.busy ?? false);
    fixture.componentRef.setInput('detail', inputs.detail ?? null);
    fixture.componentRef.setInput('preview', inputs.preview ?? null);
    fixture.componentRef.setInput('previewLines', inputs.previewLines ?? []);
    fixture.componentRef.setInput('previewProblem', inputs.previewProblem ?? '');
    fixture.componentRef.setInput('chat', inputs.chat ?? []);
    fixture.componentRef.setInput('chatProblem', inputs.chatProblem ?? '');
    fixture.componentRef.setInput('chatBusy', inputs.chatBusy ?? false);
    fixture.componentRef.setInput('chatOpen', inputs.chatOpen ?? false);
    fixture.detectChanges();

    return fixture;
  }

  async function settle(fixture: ComponentFixture<ParticipantCard>): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function chatTextarea(fixture: ComponentFixture<ParticipantCard>): HTMLTextAreaElement {
    const element = (fixture.nativeElement as HTMLElement).querySelector('.chat textarea');
    if (!(element instanceof HTMLTextAreaElement)) {
      throw new Error('Campo della chat non trovato.');
    }

    return element;
  }

  function sendChat(fixture: ComponentFixture<ParticipantCard>, text: string): void {
    const textarea = chatTextarea(fixture);
    textarea.value = text;
    textarea.dispatchEvent(new Event('input'));
    const form = (fixture.nativeElement as HTMLElement).querySelector('.chat form');
    if (form === null) {
      throw new Error('Form della chat non trovata.');
    }

    form.dispatchEvent(new Event('submit'));
  }

  function buttonByLabel(
    fixture: ComponentFixture<ParticipantCard>,
    aria: string,
  ): HTMLButtonElement {
    const button = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find(
      (candidate) => candidate.getAttribute('aria-label') === aria,
    );
    if (button === undefined) {
      throw new Error(`Pulsante non trovato: ${aria}`);
    }

    return button;
  }
});

function participant(
  overrides: Partial<SessionParticipantOverview> = {},
): SessionParticipantOverview {
  return {
    participantId: 'p1',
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

function detail(): SessionParticipantDetail {
  return {
    participant: participant(),
    assignment: {
      assignmentId: 'as1',
      scope: 'Class',
      lessonExerciseId: 'b1',
      exerciseVersionId: 'v1',
      exerciseId: 'e1',
      exerciseTitle: 'Percorso',
      engineVersion: 'gridpath-1',
    },
    attempt: {
      attemptId: 'a1',
      attemptNumber: '1',
      status: 'Ready',
      workspaceJson: '{}',
      workspaceHash: 'h1',
      projectRevision: '1',
      hasCheckpoint: false,
      checkpointEngineVersion: null,
      lastSavedAtUtc: null,
      updatedAtUtc: '2026-10-01T08:09:00Z',
      rowVersion: '2',
    },
    attemptCount: 1,
  };
}

function lines(): readonly PreviewLine[] {
  return [
    { depth: 0, label: 'quando si avvia' },
    { depth: 1, label: 'fai un passo' },
  ];
}

function previewView(): ParticipantPreviewView {
  return {
    participantId: 'p1',
    attemptId: 'a1',
    projectRevision: '1',
    workspaceHash: 'h1',
    workspaceJson: JSON.stringify({
      blocks: { languageVersion: 0, blocks: [{ type: 'aula_start' }] },
    }),
    receivedAtUtc: '2026-10-01T08:10:00Z',
    attemptWorkspaceHash: 'h1',
    partial: false,
  };
}

function message(overrides: Partial<ParticipantMessage> = {}): ParticipantMessage {
  return {
    messageId: 'm1',
    sessionId: 's1',
    participantId: 'p1',
    author: 'Teacher',
    text: 'Bravo, continua così',
    writtenAtUtc: '2026-10-13T09:00:00Z',
    ...overrides,
  };
}
