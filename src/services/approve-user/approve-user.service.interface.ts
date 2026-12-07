import type { Either } from '@/shared/types/either';
import type { Failure } from '@/shared/types/failure.type';
import type { RejectionCategory } from '@/shared/utils/review';

export interface ApproveUserServiceRequest {
  userId: string;
  status: 'approved' | 'rejected';
  /** Admin que tomou a decisão (registrado em reviewedBy) */
  adminId: string;
  /** Obrigatório na recusa */
  rejectionCategory?: RejectionCategory;
  /** Obrigatório quando rejectionCategory = 'other' */
  rejectionNote?: string;
  /** Para testes; padrão: process.env.DOCUMENT_BUCKET_NAME */
  documentBucketName?: string;
}

export interface ApproveUserOutput {
  message: string;
}

export type ApproveUserUseCaseResponse = Either<Failure, ApproveUserOutput>;
