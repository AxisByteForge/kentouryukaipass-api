import { getPresignedPutUrl } from '@/infra/storage/s3.service';
import { type Either, left, right } from '@/shared/types/either';
import type { Failure } from '@/shared/types/failure.type';
import {
  DOCUMENT_URL_TTL_SECONDS,
  documentKeyFor
} from '@/shared/utils/identityDocument';

export interface SendDocumentOutput {
  /** Vai no "Salvar perfil" (campo documentKey) depois do upload */
  documentKey: string;
  uploadUrl: string;
}

/**
 * URL temporária para o praticante enviar a foto do documento (RG/CNH) direto
 * ao bucket privado. O documento só passa a valer quando o perfil é salvo
 * com essa chave.
 */
export const sendDocument = async (input: {
  userId: string;
  bucketName?: string;
}): Promise<Either<Failure, SendDocumentOutput>> => {
  const bucketName = input.bucketName ?? process.env.DOCUMENT_BUCKET_NAME;
  if (!bucketName) {
    return left({ reason: 'Document storage not configured', statusCode: 500 });
  }

  const documentKey = documentKeyFor(input.userId);
  const uploadUrl = await getPresignedPutUrl(
    documentKey,
    bucketName,
    DOCUMENT_URL_TTL_SECONDS
  );

  return right({ documentKey, uploadUrl });
};
