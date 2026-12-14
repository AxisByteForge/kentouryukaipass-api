import {
  findUserById,
  findUsersByCpf,
  updateUser
} from '@/infra/database/repository/user/user-db.service';
import {
  normalizeRank,
  beltCategoryFromRank,
  generateCardId
} from '@/shared/utils/karate-utils';
import { normalizePhone } from '@/shared/utils/normalizePhone';
import {
  CreateProfileServiceRequest,
  CreateProfileUseCaseResponse
} from './create-profile.service.interface';
import { left, right } from '@/shared/types/either';
import {
  changedSensitiveFields,
  isProfileComplete
} from '@/shared/utils/review';
import { notifySentToReview } from '@/services/notifications/notify-user';
import { isOwnDocumentKey } from '@/shared/utils/identityDocument';
import { deleteObject, objectExists } from '@/infra/storage/s3.service';
import {
  findDojoById,
  findDojoByName
} from '@/infra/database/repository/dojos/dojos-db.service';

export const createProfile = async (
  input: CreateProfileServiceRequest
): Promise<CreateProfileUseCaseResponse> => {
  const user = await findUserById(input.id);

  if (!user) {
    return left({
      reason: 'User not found',
      statusCode: 404
    });
  }

  // Um CPF = uma pessoa = uma carteirinha. Bloqueia o mesmo CPF em outra
  // conta (ex.: a pessoa se cadastrou de novo com outro e-mail).
  const cpf = input.body.cpf.replace(/\D/g, '');
  const sameCpf = await findUsersByCpf(cpf);
  if (sameCpf.some((other) => other.id !== user.id)) {
    return left({
      reason: 'CPF already registered to another account',
      statusCode: 409
    });
  }

  // Documento com CPF (RG/CNH): chave enviada precisa ser da pasta deste
  // usuário e o upload precisa ter chegado ao bucket privado.
  const documentBucket =
    input.documentBucketName ?? process.env.DOCUMENT_BUCKET_NAME ?? '';
  const incomingDocument = input.body.documentKey?.trim() || undefined;
  const newDocument =
    incomingDocument !== undefined && incomingDocument !== user.documentKey;
  if (newDocument && incomingDocument) {
    if (!isOwnDocumentKey(incomingDocument, user.id)) {
      return left({ reason: 'Invalid identity document', statusCode: 400 });
    }
    if (!documentBucket) {
      return left({
        reason: 'Document storage not configured',
        statusCode: 500
      });
    }
    if (!(await objectExists(incomingDocument, documentBucket))) {
      return left({
        reason: 'Identity document upload not found',
        statusCode: 400
      });
    }
  }

  // Dojo da lista: decide qual sensei analisa. Clientes antigos mandam o
  // nome em texto; vale só se bater com um dojo cadastrado.
  const dojo = input.body.dojoId
    ? await findDojoById(input.body.dojoId)
    : input.body.dojo
      ? await findDojoByName(input.body.dojo)
      : null;
  if (!dojo) {
    return left({
      reason: 'Choose a dojo from the list',
      statusCode: 422
    });
  }

  const normalizedRank = normalizeRank(input.body.rank);

  // Graduação: o aluno escolhe no primeiro cadastro (e pode corrigir enquanto
  // não foi aprovado). Depois da primeira aprovação só a federação muda — a
  // faixa define o valor da anuidade e vem impressa na carteirinha.
  const wasApproved =
    Boolean(user.documentVerifiedAt) ||
    user.status === 'approved' ||
    user.status === 'revoked';
  if (wasApproved && user.rank && normalizedRank !== normalizeRank(user.rank)) {
    return left({
      reason: 'Rank can only be changed by an administrator',
      statusCode: 422
    });
  }
  // Keep the existing cardId: it is printed on the card's QR code, so changing
  // it on every profile update would invalidate cards already issued.
  const cardId = user.cardId || generateCardId();
  const now = new Date().toISOString();

  // Prepare payment details update
  const currentPaymentDetails = user.paymentDetails || {
    alreadyPaid: false,
    status: 'pending',
    updatedAt: now
  };

  const updatedPaymentDetails = {
    ...currentPaymentDetails,
    rank: normalizedRank,
    beltCategory: beltCategoryFromRank(normalizedRank),
    cardId,
    updatedAt: now
  };

  // Status após salvar:
  // - recusado → volta para análise (reenvio após correção)
  // - aprovado → volta para análise só se mudou dado impresso na carteirinha
  // - pendente → continua pendente
  const changed = changedSensitiveFields(user, {
    ...input.body,
    dojo: dojo.name,
    rank: normalizedRank ?? input.body.rank
  });
  // Trocar de dojo (mesmo com nome igual) muda quem analisa
  if (user.dojoId && user.dojoId !== dojo.id && !changed.includes('dojo')) {
    changed.push('dojo');
  }
  // - documento novo também é revisado (aprovado → volta para análise)
  const resubmitted = user.status === 'rejected';
  const backToReview =
    resubmitted ||
    (user.status === 'approved' && (changed.length > 0 || newDocument));
  const status = backToReview ? 'pending' : user.status;

  // Documento obrigatório para todo cadastro que vai (ou continua) em
  // análise, exceto quando um documento já foi conferido e o CPF não mudou.
  // CPF trocado exige documento novo (o anterior era de outro CPF).
  const cpfChanged = changed.includes('cpf') && Boolean(user.cpf);
  const needsDocument =
    status === 'pending' && (!user.documentVerifiedAt || cpfChanged);
  const hasDocument = cpfChanged
    ? newDocument
    : Boolean(newDocument || user.documentKey);
  if (needsDocument && !hasDocument) {
    return left({
      reason: 'Identity document (RG or CNH with CPF) is required',
      statusCode: 422
    });
  }

  await updateUser(input.id, {
    ...(backToReview && { status: 'pending' }),
    ...(resubmitted && { resubmittedAt: now }),
    ...(newDocument && { documentKey: incomingDocument }),
    birthDate: input.body.birthDate,
    city: input.body.city,
    cpf,
    dojoId: dojo.id,
    dojo: dojo.name,
    rank: normalizedRank,
    sensei: input.body.sensei,
    photoUrl: input.body.photoUrl,
    phone: normalizePhone(input.body.phone),
    cardId,
    paymentDetails: updatedPaymentDetails
  });

  // O documento substituído não serve mais: apaga já (a limpeza diária
  // pegaria de qualquer forma).
  if (newDocument && user.documentKey && documentBucket) {
    await deleteObject(user.documentKey, documentBucket).catch(() => {
      console.warn('[create-profile] documento antigo não apagado');
    });
  }

  // E-mail "enviado para análise": quando o cadastro completo entra na fila
  // (primeiro envio completo, reenvio após recusa ou alteração depois de
  // aprovado). Editar um cadastro que já estava em análise não reenvia.
  const completeNow = isProfileComplete({
    birthDate: input.body.birthDate,
    cpf,
    dojo: dojo.name,
    rank: normalizedRank ?? input.body.rank,
    sensei: input.body.sensei,
    photoUrl: input.body.photoUrl ?? user.photoUrl
  });
  const enteredReview =
    status === 'pending' &&
    completeNow &&
    (backToReview || !isProfileComplete(user));
  if (enteredReview) {
    await notifySentToReview({
      id: user.id,
      email: user.email,
      name: user.name
    });
  }

  return right({
    message: 'Created',
    status,
    sentToReview: backToReview
  });
};
