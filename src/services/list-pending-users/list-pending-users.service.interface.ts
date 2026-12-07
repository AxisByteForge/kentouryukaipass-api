import type { Either } from '@/shared/types/either';
import type { Failure } from '@/shared/types/failure.type';
import type { ReviewDenial } from '@/shared/utils/adminScope';
import type { PublicUserData } from '@/shared/utils/identityDocument';

export interface ListPendingUsersRequest {
  adminId: string;
  /** id do dojo, ou 'none' para praticantes sem dojo (só presidente) */
  dojoId?: string;
  /** Faixa exata (ex.: 'Branca', 'Preta') */
  rank?: string;
  limit: number;
  offset: number;
  /** Para testes; padrão: process.env.DOCUMENT_BUCKET_NAME */
  documentBucketName?: string;
}

export interface PendingUser extends PublicUserData {
  /** Link temporário (15 min) para o admin ver o documento (RG/CNH) */
  documentUrl?: string;
  /** Por que ESTE admin não pode decidir (faixa preta, próprio cadastro) */
  reviewBlockedBy?: ReviewDenial;
}

export interface ListPendingUsersOutput {
  users: PendingUser[];
  total: number;
  limit: number;
  offset: number;
}

export type ListPendingUsersResponse = Either<Failure, ListPendingUsersOutput>;
