import {
  sendApprovedEmail,
  sendSentToReviewEmail
} from '@/infra/mail/resend.service';

interface Recipient {
  id: string;
  email: string;
  name?: string;
}

/**
 * Avisos por e-mail ao praticante. Nunca derrubam a operação que os disparou
 * (o cadastro já foi salvo/decidido): falha só vai para o log, sem e-mail.
 */
const notify = async (
  kind: string,
  user: Recipient,
  send: (to: string, name?: string) => Promise<string>
): Promise<void> => {
  // Sem e-mail ou anonimizado (removido-<id>@removido.invalid): não envia
  if (!user.email || user.email.endsWith('.invalid')) return;
  try {
    await send(user.email, user.name);
  } catch (error) {
    console.error(`[notify] falha ao enviar e-mail "${kind}"`, {
      userId: user.id,
      reason: error instanceof Error ? error.message : String(error)
    });
  }
};

/** Cadastro completo entrou em análise (primeiro envio, reenvio ou alteração). */
export const notifySentToReview = (user: Recipient) =>
  notify('sent-to-review', user, sendSentToReviewEmail);

/** Cadastro aprovado: já pode pagar a anuidade. */
export const notifyApproved = (user: Recipient) =>
  notify('approved', user, sendApprovedEmail);
