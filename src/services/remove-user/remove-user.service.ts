import { deleteObject } from '@/infra/storage/s3.service';
import { anonymizeUser } from '@/infra/database/repository/user/user-db.service';
import { requireAdminRole } from '@/services/admin-scope/admin-scope.service';
import { photoKeyFromUrl } from '@/services/daily-cleanup/daily-cleanup.service';
import { type Either, left, right } from '@/shared/types/either';
import type { Failure } from '@/shared/types/failure.type';

/**
 * Remove um praticante (só o admin/presidente): apaga os dados pessoais de
 * forma irreversível (ver `anonymizeUser`) e depois a foto e o documento no
 * S3. O banco é a fonte da verdade: se apagar o arquivo falhar, ele já não é
 * referenciado por ninguém e a limpeza diária o remove em até 24h.
 */
export const removeUserAsAdmin = async (input: {
  adminId: string;
  userId: string;
}): Promise<Either<Failure, { message: string }>> => {
  const allowed = await requireAdminRole(input.adminId);
  if (allowed.isLeft()) return left(allowed.value);

  const removed = await anonymizeUser(input.userId);
  if (!removed) {
    return left({ reason: 'User not found', statusCode: 404 });
  }

  const photoBucket = process.env.PROFILE_BUCKET_NAME ?? '';
  const documentBucket = process.env.DOCUMENT_BUCKET_NAME ?? '';
  const files: Array<{ key: string | null; bucket: string }> = [
    {
      key: removed.photoUrl
        ? photoKeyFromUrl(removed.photoUrl, photoBucket)
        : null,
      bucket: photoBucket
    },
    { key: removed.documentKey ?? null, bucket: documentBucket }
  ];
  for (const { key, bucket } of files) {
    if (!key || !bucket) continue;
    try {
      await deleteObject(key, bucket);
    } catch {
      // Sem dado pessoal em log: só avisa que ficou para a limpeza diária
      console.warn(
        '[remove-user] arquivo não apagado; fica para a limpeza diária'
      );
    }
  }

  return right({ message: 'Removed' });
};
