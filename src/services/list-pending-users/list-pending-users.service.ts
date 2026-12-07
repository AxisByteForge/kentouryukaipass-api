import { findUsersByStatus } from '@/infra/database/repository/user/user-db.service';
import { getPresignedGetUrl } from '@/infra/storage/s3.service';
import type {
  ListPendingUsersRequest,
  ListPendingUsersResponse
} from './list-pending-users.service.interface';
import { left, right } from '@/shared/types/either';
import {
  DOCUMENT_URL_TTL_SECONDS,
  withoutDocumentKey
} from '@/shared/utils/identityDocument';

export const listPendingUsers = async (
  input: ListPendingUsersRequest
): Promise<ListPendingUsersResponse> => {
  try {
    const { data, total } = await findUsersByStatus(
      'pending',
      input.limit,
      input.offset
    );

    // Documento (RG/CNH) para o admin conferir: link temporário (15 min) ao
    // bucket privado. A chave em si nunca sai da API.
    const bucketName =
      input.documentBucketName ?? process.env.DOCUMENT_BUCKET_NAME ?? '';
    const users = await Promise.all(
      data.map(async (user) => ({
        ...withoutDocumentKey(user),
        documentUrl:
          user.documentKey && bucketName
            ? await getPresignedGetUrl(
                user.documentKey,
                bucketName,
                DOCUMENT_URL_TTL_SECONDS
              )
            : undefined
      }))
    );

    return right({
      users,
      total,
      limit: input.limit,
      offset: input.offset
    });
  } catch {
    return left({ reason: 'Failed to fetch pending users', statusCode: 500 });
  }
};
