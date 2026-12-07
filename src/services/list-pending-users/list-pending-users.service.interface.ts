import type { Either } from '@/shared/types/either';
import type { Failure } from '@/shared/types/failure.type';
import type { PublicUserData } from '@/shared/utils/identityDocument';

export interface ListPendingUsersRequest {
  limit: number;
  offset: number;
  /** Para testes; padrão: process.env.DOCUMENT_BUCKET_NAME */
  documentBucketName?: string;
}

export interface PendingUser extends PublicUserData {
  /** Link temporário (15 min) para o admin ver o documento (RG/CNH) */
  documentUrl?: string;
}

export interface ListPendingUsersOutput {
  users: PendingUser[];
  total: number;
  limit: number;
  offset: number;
}

export type ListPendingUsersResponse = Either<Failure, ListPendingUsersOutput>;
