import type { SessionParticipantOverview } from '@core/api';
import type { ParticipantCardAction, ParticipantCardActionEvent } from './participant-card';
import type { SessionChatService } from './session-chat-service';
import type { SessionRegiaService } from './session-regia-service';

/**
 * Azioni offerte su una card partecipante, condivise tra Regia unica e vista Partecipanti.
 *
 * La card espone in primo piano solo 2 gesti quotidiani — «Guarda» (dettaglio/anteprima) e
 * l'azione di stato contestuale (Sblocca / Riprendi / Fai lavorare / Pausa) — mentre sposta le
 * azioni secondarie o distruttive nel menu «Altre azioni», sempre con etichetta leggibile.
 */
export function buildParticipantActions(
  participant: SessionParticipantOverview,
  regia: SessionRegiaService,
): readonly ParticipantCardAction[] {
  const actions: ParticipantCardAction[] = [
    {
      key: 'detail',
      label: 'Dettaglio dell’alunno',
      shortLabel: 'Guarda',
      icon: 'lucideEye',
      enabled: true,
      toggle: true,
      placement: 'primary',
    },
  ];

  // Un solo gesto di stato in primo piano: evita di mostrare insieme Pausa, Riprendi e Abilita.
  const canEnableNow =
    regia.canEnable(participant) && !participant.interactionEnabled && !participant.recoveryBlocked;
  const primaryIsEnable = canEnableNow && !regia.canResumeParticipant(participant);

  if (participant.recoveryBlocked) {
    actions.push({
      key: 'resume',
      label: 'Sblocca il recupero (conserva il lavoro)',
      shortLabel: 'Sblocca',
      icon: 'lucideCirclePlay',
      enabled: regia.canResumeParticipant(participant),
      placement: 'primary',
      emphasis: 'default',
    });
  } else if (regia.canResumeParticipant(participant)) {
    actions.push({
      key: 'resume',
      label: 'Riprendi l’alunno',
      shortLabel: 'Riprendi',
      icon: 'lucideCirclePlay',
      enabled: true,
      placement: 'primary',
    });
  } else if (primaryIsEnable) {
    actions.push({
      key: 'enable',
      label: 'Abilita i controlli',
      shortLabel: 'Fai lavorare',
      icon: 'lucideCircleCheck',
      enabled: true,
      placement: 'primary',
    });
  } else {
    actions.push({
      key: 'pause',
      label: 'Metti in pausa l’alunno',
      shortLabel: 'Pausa',
      icon: 'lucidePause',
      enabled: regia.canPauseParticipant(participant),
      placement: 'primary',
    });
  }

  // Azioni secondarie: tutte disponibili e leggibili dentro il menu «Altre azioni» della card.
  actions.push({
    key: 'rename',
    label: 'Rinomina l’alunno',
    icon: 'lucidePencil',
    enabled: regia.canManageParticipant(participant),
    placement: 'secondary',
  });

  if (!primaryIsEnable) {
    actions.push({
      key: 'enable',
      label: 'Abilita i controlli',
      icon: 'lucideCircleCheck',
      enabled: regia.canEnable(participant),
      placement: 'secondary',
    });
  }

  actions.push(
    {
      key: 'run',
      label: 'Avvia il progetto',
      icon: 'lucidePlay',
      enabled: regia.canRun(participant),
      placement: 'secondary',
    },
    {
      key: 'restart',
      label: 'Riavvia l’esecuzione',
      icon: 'lucideRotateCcw',
      enabled: regia.canRun(participant),
      placement: 'secondary',
    },
    {
      key: 'reset',
      label: 'Azzera il lavoro',
      icon: 'lucideEraser',
      enabled: regia.canReset(participant),
      requiresConfirmation: true,
      confirmText:
        'Il tentativo corrente viene archiviato e ne comincia uno nuovo dal modello iniziale, ' +
        'bloccato. Il lavoro precedente resta nello storico e non si riprende.',
      placement: 'secondary',
    },
    {
      key: 'exclude',
      label: 'Escludi l’alunno',
      icon: 'lucideUserX',
      enabled: regia.canManageParticipant(participant),
      requiresConfirmation: true,
      confirmTitle: `Escludere ${participant.displayName}?`,
      confirmLabel: 'Escludi',
      confirmText:
        'L’alunno non può più accedere a questa sessione. Il suo lavoro resta nello storico.',
      placement: 'secondary',
    },
  );

  return actions;
}

/** Inoltra l'azione richiesta da una card partecipante ai servizi condivisi della sessione. */
export async function executeParticipantAction(
  event: ParticipantCardActionEvent,
  regia: SessionRegiaService,
  chat?: SessionChatService,
): Promise<void> {
  const participant = event.participant;

  switch (event.key) {
    case 'exclude':
      await regia.updateParticipant(participant);
      return;
    case 'enable':
      await regia.enableParticipant(participant);
      return;
    case 'run':
      await regia.runParticipant(participant);
      return;
    case 'restart':
      await regia.restartParticipant(participant);
      return;
    case 'pause':
      await regia.pauseParticipant(participant);
      return;
    case 'resume':
      await regia.resumeParticipant(participant);
      return;
    case 'reset':
      await regia.resetParticipant(participant);
      return;
    case 'detail':
      await regia.toggleDetail(participant);
      return;
    case 'chat':
      if (chat !== undefined) {
        await chat.toggle(participant.participantId);
      }
      return;
    default:
      return;
  }
}
