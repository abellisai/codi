import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { disabled, form, FormField, FormRoot, validate } from '@angular/forms/signals';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTooltipImports } from '@spartan-ng/helm/tooltip';
import {
  ParticipantMessage,
  ParticipantPreviewView,
  SessionParticipantDetail,
  SessionParticipantOverview,
} from '@core/api';
import {
  formatInstant,
  participantStatusLabel,
  presenceLabel,
  runtimeStatusLabel,
} from './session-format';
import type { PreviewLine } from './preview-lines';

/** Limite del testo scritto dal docente: lo stesso che il dominio applica alla scrittura. */
const MaxChatGraphemes = 300;

/**
 * Conta i grafemi con il segmentatore del motore. Un emoji è un grafema per il dominio e per il
 * bambino, mentre `length` conta i code unit: una validazione basata su `length` rifiuterebbe un
 * testo che il server accetterebbe.
 */
const graphemes = new Intl.Segmenter('it', { granularity: 'grapheme' });

function graphemeCount(text: string): number {
  return [...graphemes.segment(text)].length;
}

/**
 * Card di un partecipante nella pagina dei partecipanti (§14.1, §14.3): il colpo d'occhio sulla
 * classe, senza leggere un dettaglio per alunno.
 *
 * La card mostra ciò che `ListSessionParticipants` già contiene — nome, postazione, presenza,
 * stato desiderato, lavoro corrente e stato confermato — e il collegamento al dettaglio live di
 * §14.1, dove si legge l'anteprima dei blocchi di §15.5. Il componente non decide *quali* azioni
 * sono ammesse: la pagina lo sa e gliele passa, perché l'ammissione dipende dallo stato letto dal
 * server (§10.4).
 *
 * Se la card è quella selezionata, il componente possiede il **dettaglio aperto** che la pagina gli
 * consegna: i fatti del tentativo e i blocchi letti per quell'alunno. La selezione resta evidente
 * e l'anteprima non si carica per tutte le dodici card (§14.3).
 *
 * Le azioni sono pulsanti a icona con tooltip e `aria-label`: la pagina decide quali
 * sono ammesse, la card le mostra e le affida al gestore che la pagina le passa, perché
 * l'ammissione dipende dallo stato letto dal server.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgIcon,
    HlmBadgeImports,
    HlmCardImports,
    HlmButtonImports,
    HlmFieldImports,
    HlmTextareaImports,
    HlmInputImports,
    HlmTooltipImports,
    HlmDialogImports,
    FormField,
    FormRoot,
  ],
  selector: 'app-participant-card',
  styleUrl: './participant-card.css',
  templateUrl: './participant-card.html',
})
export class ParticipantCard {
  /** Alunno mostrato: i dati della riga, letti per sessione. */
  readonly participant = input.required<SessionParticipantOverview>();

  /** Azioni offerte: la pagina le decide, la card le rende. */
  readonly actions = input<readonly ParticipantCardAction[]>([]);

  /** Card selezionata: la pagina lo dice, la card lo rende evidente. */
  readonly isSelected = input(false);

  /** Dettaglio dell'alunno: la card lo rende solo quando è quella selezionata. */
  readonly detail = input<SessionParticipantDetail | null>(null);

  /** Anteprima dei blocchi dell'alunno (§15.5), già letta dalla pagina. */
  readonly preview = input<ParticipantPreviewView | null>(null);

  /** Righe dell'anteprima, in italiano: la card non interpreta il progetto Blockly. */
  readonly previewLines = input<readonly PreviewLine[]>([]);

  /** Errore della lettura dell'anteprima: distinto dall'assenza, che è un esito normale. */
  readonly previewProblem = input('');

  /** true mentre un comando è in corso: la card non offre un'azione doppica. */
  readonly busy = input(false);

  /** Thread dell'alunno, letto dal servizio: la card lo mostra solo quando è selezionata. */
  readonly chat = input<readonly ParticipantMessage[]>([]);

  /** Errore della chat: distinto dal thread vuoto, che è un esito normale. */
  readonly chatProblem = input('');

  /** true mentre la chat sta leggendo o scrivendo: la form non accetta un secondo invio. */
  readonly chatBusy = input(false);

  /** true quando la chat di questo alunno è quella aperta: la card lo rende evidente. */
  readonly chatOpen = input(false);

  /** Azione richiesta alla pagina, che la esegue sul server. */
  readonly action = output<ParticipantCardActionEvent>();

  /** Messaggio scritto dal docente: la pagina lo invia al server, la card non decide i permessi. */
  readonly chatSend = output<ParticipantChatSendEvent>();
  readonly rename = output<ParticipantRenameEvent>();
  protected readonly editingName = signal(false);
  private readonly nameModel = signal({ name: '' });
  private readonly pendingName = signal<string | null>(null);
  protected readonly nameForm = form(
    this.nameModel,
    (path) => {
      disabled(path, () => this.busy());
      validate(path.name, ({ value }) => {
        const name = value().trim();
        return name === '' || graphemeCount(name) > 30 || /\p{Cc}/u.test(name)
          ? {
              kind: 'name',
              message: 'Inserisci un nome da 1 a 30 caratteri, senza caratteri di controllo.',
            }
          : undefined;
      });
    },
    {
      submission: {
        action: async () => {
          const displayName = this.nameModel().name.trim();
          this.pendingName.set(displayName);
          this.rename.emit({ participant: this.participant(), displayName });
        },
        ignoreValidators: 'none',
        onInvalid: (field) => field().errorSummary()[0]?.fieldTree().focusBoundControl(),
      },
    },
  );

  protected cancelRename(): void {
    this.editingName.set(false);
    this.pendingName.set(null);
    this.nameModel.set({ name: '' });
    this.nameForm().reset();
  }

  protected readonly presence = presenceLabel;
  protected readonly instant = formatInstant;

  /** Menu «Altre azioni» della card: tiene fuori dalla vista quotidiana le azioni rare o distruttive. */
  protected readonly moreOpen = signal(false);

  /** Azioni principali visibili subito nella card (es. Guarda + Pausa/Riprendi/Sblocca). */
  protected readonly primaryActions = computed(() =>
    this.actions().filter((action) => action.placement !== 'secondary'),
  );

  /** Azioni secondarie raccolte nel menu «Altre azioni», ognuna con etichetta leggibile. */
  protected readonly secondaryActions = computed(() =>
    this.actions().filter((action) => action.placement === 'secondary'),
  );

  /** Variante visiva del badge presenza, coerente con i token semantici Spartan. */
  protected readonly presenceVariant = computed<'outline' | 'secondary' | 'destructive'>(() => {
    switch (this.participant().presence) {
      case 'Fresh':
        return 'outline';
      case 'Degraded':
        return 'secondary';
      default:
        return 'destructive';
    }
  });

  /** Postazione: si mostra solo quando il server la conosce, evitando rumore quando assente. */
  protected readonly stationLabel = computed(() => {
    const station = this.participant().stationId;
    return station === null || station === '' ? '' : `Postazione ${station}`;
  });

  /** Stato sintetico in italiano leggibile per il colpo d'occhio del docente. */
  protected readonly statusLabel = computed(() => participantStatusLabel(this.participant()));

  /** Tono cromatico leggero dello stato dell'alunno. */
  protected readonly statusTone = computed<
    'working' | 'completed' | 'paused' | 'waiting' | 'alert'
  >(() => {
    const current = this.participant();
    if (current.recoveryBlocked || current.observedState?.runtimeStatus === 'Failed') {
      return 'alert';
    }
    if (current.admissionStatus !== 'Admitted' || current.teacherPaused) {
      return 'paused';
    }
    if (current.attemptId === null || current.view === 'Waiting' || !current.interactionEnabled) {
      return 'waiting';
    }
    if (current.observedState?.runtimeStatus === 'Completed') {
      return 'completed';
    }
    return 'working';
  });

  /** Riga compatta sul lavoro corrente in italiano, senza gergo tecnico. */
  protected readonly workSummary = computed(() => {
    const current = this.participant();
    if (current.attemptId === null) {
      return '';
    }

    return `Tentativo ${current.attemptNumber ?? '1'} · ${runtimeStatusLabel(current.attemptStatus ?? 'Ready')}`;
  });

  /** Stato confermato dall'osservazione, in italiano nel pannello di dettaglio. */
  protected readonly observedLabel = computed(() =>
    runtimeStatusLabel(this.participant().observedState?.runtimeStatus),
  );

  /** Etichetta breve mostrata sul pulsante primario: cambia «Guarda» in «Chiudi» quando aperto. */
  protected buttonText(action: ParticipantCardAction): string {
    if (action.key === 'detail' && this.isSelected()) {
      return 'Chiudi';
    }
    return action.shortLabel ?? action.label;
  }

  /** Etichetta accessibile del pulsante: l'azione e l'alunno, non solo l'azione. */
  protected labelFor(action: ParticipantCardAction): string {
    return `${action.label}: ${this.participant().displayName}`;
  }

  protected toggleMore(): void {
    this.moreOpen.update((open) => !open);
  }

  /** Bozza del messaggio del docente: la form la possiede, il server decide se la accetta. */
  private readonly chatModel = signal({ text: '' });

  /**
   * Form del messaggio verso l'alunno (§8, §15.1). Il limite è in grafemi, come il dominio: un emoji
   * è un grafema per il bambino e per il server, mentre `length` conta i code unit e rifiuterebbe un
   * testo che il server accetterebbe. Per questo la validazione non usa `textRules`, che conta i
   * caratteri.
   */
  protected readonly chatForm = form(
    this.chatModel,
    (path) => {
      disabled(path, () => this.chatBusy());
      validate(path.text, ({ value }) => {
        const text = value().trim();
        if (text === '') {
          return { kind: 'required', message: 'Scrivi un messaggio da inviare all’alunno.' };
        }

        return graphemeCount(text) > MaxChatGraphemes
          ? {
              kind: 'length',
              message: `Messaggio troppo lungo: al massimo ${MaxChatGraphemes} grafemi.`,
            }
          : undefined;
      });
    },
    {
      submission: {
        action: async () => {
          const text = this.chatModel().text.trim();
          this.pending.set(text);
          this.chatSend.emit({ participant: this.participant(), text });
        },
        ignoreValidators: 'none',
        onInvalid: (field) => field().errorSummary()[0]?.fieldTree().focusBoundControl(),
      },
    },
  );

  /**
   * La bozza resta quando il server rifiuta, così il docente non deve riscrivere il messaggio. Si
   * libera solo quando il messaggio confermato compare nel thread riletto dal server: la conferma
   * viene da lì, non dall'invio.
   */
  private readonly pending = signal('');

  constructor() {
    effect(() => {
      const pending = this.pendingName();
      if (pending !== null && this.participant().displayName === pending && !this.busy()) {
        this.cancelRename();
      }
    });
    effect(() => {
      const text = this.pending();
      if (text === '') return;
      const confirmed = this.chat().some(
        (message) => message.author === 'Teacher' && message.text === text,
      );
      if (confirmed) {
        this.pending.set('');
        this.chatModel.set({ text: '' });
        this.chatForm().reset();
      }
    });
  }

  /** Autore del messaggio, in italiano: il valore del contratto è per il codice. */
  protected authorLabel(message: ParticipantMessage): string {
    return message.author === 'Teacher' ? 'Tu' : this.participant().displayName;
  }

  /** Numero di messaggi non letti dal docente, come la riga del server lo dichiara. */
  protected readonly unreadLabel = computed(() => this.participant().unreadMessages);

  /** Esegue l'azione sulla pagina, che sa come inviarla al server. */
  protected run(key: string): void {
    this.moreOpen.set(false);
    if (key === 'rename') {
      this.nameModel.set({ name: this.participant().displayName });
      this.nameForm().reset();
      this.editingName.set(true);
      setTimeout(() => this.nameForm.name().focusBoundControl());
      return;
    }
    this.action.emit({ participant: this.participant(), key });
  }
}

/** Azione di una card: il pulsante che la pagina sa eseguire, con il suo nome accessibile. */
export interface ParticipantCardAction {
  /** Identificativo stabile dell'azione, riconosciuto dalla pagina. */
  readonly key: string;
  /** Etichetta estesa usata nel menu, nel tooltip e nel nome accessibile. */
  readonly label: string;
  /** Etichetta compatta per il pulsante visibile sulla card. */
  readonly shortLabel?: string;
  /** Icona Lucide registrata dalla pagina. */
  readonly icon: string;
  /** true quando lo stato letto dal server ammette l'azione. */
  readonly enabled: boolean;
  /** Posizione nella card: in primo piano o nel menu «Altre azioni». */
  readonly placement?: 'primary' | 'secondary';
  /** Enfasi visiva del pulsante primario (es. per sbloccare una pausa di recupero). */
  readonly emphasis?: 'default' | 'outline';
  /** true quando l'azione chiede una conferma perché è definitiva. */
  readonly requiresConfirmation?: boolean;
  /** Testo della conferma: la pagina lo scrive, la card lo rende nel dialogo. */
  readonly confirmText?: string;
  readonly confirmTitle?: string;
  readonly confirmLabel?: string;
  /** true quando l'azione apre o chiude il dettaglio: si dichiara con `aria-pressed`. */
  readonly toggle?: boolean;
}

export interface ParticipantRenameEvent {
  readonly participant: SessionParticipantOverview;
  readonly displayName: string;
}

/** Evento richiesto dalla card: l'azione e l'alunno a cui si riferisce. */
export interface ParticipantCardActionEvent {
  readonly participant: SessionParticipantOverview;
  readonly key: string;
}

/** Messaggio da inviare: l'alunno e il testo già normalizzato dalla form della card. */
export interface ParticipantChatSendEvent {
  readonly participant: SessionParticipantOverview;
  readonly text: string;
}
