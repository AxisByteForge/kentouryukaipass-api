import {
  findUserById,
  updateUser
} from '@/infra/database/repository/user/user-db.service';
import type {
  ApproveUserServiceRequest,
  ApproveUserUseCaseResponse
} from './approve-user.service.interface';
import { left, right } from '@/shared/types/either';
import { isProfileComplete } from '@/shared/utils/review';
import { deleteObject } from '@/infra/storage/s3.service';
import { notifyApproved } from '@/services/notifications/notify-user';
import { getAdminScope } from '@/services/admin-scope/admin-scope.service';
import {
  REVIEW_DENIAL_MESSAGES,
  reviewDenial
} from '@/shared/utils/adminScope';

export const approveUser = async (
  input: ApproveUserServiceRequest
): Promise<ApproveUserUseCaseResponse> => {
  const user = await findUserById(input.userId);

  if (!user) {
    return left({
      reason: `User with ID ${input.userId} not found`,
      statusCode: 404
    });
  }

  // Sensei: só o dojo dele, sem faixa preta e sem o próprio cadastro.
  const scope = await getAdminScope(input.adminId);
  if (scope.isLeft()) return left(scope.value);
  const denial = reviewDenial(scope.value, user);
  if (denial) {
    return left({
      reason: REVIEW_DENIAL_MESSAGES[denial],
      // Aluno de outro dojo: responde como inexistente (não vaza que existe)
      statusCode: denial === 'not_your_dojo' ? 404 : 403
    });
  }

  // Só cadastros em análise são decididos: evita recusar quem já está
  // aprovado (e possivelmente pago) ou decidir duas vezes.
  if (user.status !== 'pending') {
    return left({
      reason: `User is not pending review (current status: ${user.status})`,
      statusCode: 409
    });
  }

  const reviewedAt = new Date().toISOString();
  const documentBucket =
    input.documentBucketName ?? process.env.DOCUMENT_BUCKET_NAME ?? '';

  // Documento conferido não fica guardado: depois da decisão, apaga do
  // bucket privado. Falha aqui não desfaz a decisão (a limpeza diária e a
  // expiração do bucket garantem a remoção).
  const discardDocument = async () => {
    if (!user.documentKey || !documentBucket) return;
    await deleteObject(user.documentKey, documentBucket).catch(() => {
      console.warn('[approve-user] documento não apagado; fica para a limpeza');
    });
  };

  if (input.status === 'approved') {
    if (!isProfileComplete(user)) {
      return left({
        reason:
          'Profile incomplete: cannot approve before the profile is filled',
        statusCode: 422
      });
    }

    if (!user.documentKey && !user.documentVerifiedAt) {
      return left({
        reason: 'Identity document missing: cannot approve without RG/CNH',
        statusCode: 422
      });
    }

    await updateUser(input.userId, {
      status: 'approved',
      reviewedBy: input.adminId,
      reviewedAt,
      rejectionCategory: null,
      rejectionNote: null,
      resubmittedAt: null,
      ...(user.documentKey && {
        documentKey: null,
        documentVerifiedAt: reviewedAt
      })
    });
    await discardDocument();
    // Avisa que já pode pagar (falha no e-mail não desfaz a aprovação)
    await notifyApproved({ id: user.id, email: user.email, name: user.name });

    return right({ message: 'User approved successfully' });
  }

  const note = input.rejectionNote?.trim() || null;

  if (!input.rejectionCategory) {
    return left({ reason: 'Rejection reason is required', statusCode: 400 });
  }

  if (input.rejectionCategory === 'other' && !note) {
    return left({
      reason: 'Rejection note is required when the reason is "other"',
      statusCode: 400
    });
  }

  await updateUser(input.userId, {
    status: 'rejected',
    reviewedBy: input.adminId,
    reviewedAt,
    rejectionCategory: input.rejectionCategory,
    rejectionNote: note,
    resubmittedAt: null,
    // Recusado pelo documento: o atual não serve, precisa mandar outro.
    // Outros motivos: mantém para o reenvio não exigir novo upload.
    ...(input.rejectionCategory === 'document' && { documentKey: null })
  });
  if (input.rejectionCategory === 'document') await discardDocument();

  return right({ message: 'User rejected successfully' });
};
