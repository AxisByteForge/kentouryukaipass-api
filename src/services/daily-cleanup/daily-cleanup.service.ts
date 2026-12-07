import { deleteStaleAuthTokens } from '@/infra/database/repository/authTokens/auth-tokens-db.service';
import {
  deleteAbandonedUsers,
  listDocumentKeys,
  listPhotoUrls
} from '@/infra/database/repository/user/user-db.service';
import { DOCUMENT_PREFIX } from '@/shared/utils/identityDocument';
import { deleteObjects, listObjects } from '@/infra/storage/s3.service';
import { type Either, right } from '@/shared/types/either';
import type { Failure } from '@/shared/types/failure.type';

// Prazos da limpeza diária
export const CLEANUP_RULES = {
  // Códigos de login usados ou vencidos ficam 24h (investigar problemas do dia)
  authTokenGraceHours: 24,
  // Conta sem CPF, sem foto, sem pagamento e nunca revisada: abandonada após 30 dias
  abandonedUserDays: 30,
  // Foto sem dono só é apagada depois de 24h: o upload vai direto para o S3
  // antes do "Salvar" do perfil, então uma foto recém-enviada ainda pode
  // não estar gravada no usuário
  orphanPhotoGraceHours: 24,
  photoPrefix: 'users/'
} as const;

export interface CleanupStep {
  deleted: number;
  skipped?: string;
  error?: string;
}

export interface CleanupSummary {
  authTokens: CleanupStep;
  abandonedUsers: CleanupStep;
  orphanPhotos: CleanupStep;
  orphanDocuments: CleanupStep;
}

const HOUR_MS = 3_600_000;

/** Chave do objeto no bucket a partir da URL pública salva no usuário. */
export const photoKeyFromUrl = (
  url: string,
  bucketName: string
): string | null => {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== `${bucketName}.s3.amazonaws.com`) return null;
    return decodeURIComponent(parsed.pathname.slice(1)) || null;
  } catch {
    return null;
  }
};

const runStep = async (
  step: () => Promise<CleanupStep>
): Promise<CleanupStep> => {
  try {
    return await step();
  } catch (cause) {
    // Uma etapa com problema não impede as outras
    return {
      deleted: 0,
      error: cause instanceof Error ? cause.message : String(cause)
    };
  }
};

const cleanOrphanPhotos = async (
  bucketName: string,
  now: Date
): Promise<CleanupStep> => {
  if (!bucketName) return { deleted: 0, skipped: 'PROFILE_BUCKET_NAME vazio' };

  const inUse = new Set(
    (await listPhotoUrls())
      .map((url) => photoKeyFromUrl(url, bucketName))
      .filter((key): key is string => Boolean(key))
  );

  // Trava: sem nenhuma foto em uso, algo está errado (banco vazio, consulta
  // falhou, bucket trocado). Melhor não apagar nada do que apagar tudo.
  if (inUse.size === 0) {
    return { deleted: 0, skipped: 'nenhuma foto em uso no banco' };
  }

  const cutoff = now.getTime() - CLEANUP_RULES.orphanPhotoGraceHours * HOUR_MS;
  const objects = await listObjects(bucketName, CLEANUP_RULES.photoPrefix);
  const orphans = objects
    .filter((object) => !inUse.has(object.key))
    .filter((object) => object.lastModified.getTime() < cutoff)
    .map((object) => object.key);

  if (orphans.length === 0) return { deleted: 0 };
  return { deleted: await deleteObjects(bucketName, orphans) };
};

// Documentos (bucket privado): apaga os que nenhum usuário referencia — já
// conferidos e não apagados na hora, trocados ou uploads abandonados.
// Sem a trava "nenhum em uso" das fotos: é normal não haver documento
// pendente (todos aprovados e apagados).
const cleanOrphanDocuments = async (
  bucketName: string,
  now: Date
): Promise<CleanupStep> => {
  if (!bucketName) return { deleted: 0, skipped: 'DOCUMENT_BUCKET_NAME vazio' };

  const inUse = new Set(await listDocumentKeys());
  const cutoff = now.getTime() - CLEANUP_RULES.orphanPhotoGraceHours * HOUR_MS;
  const orphans = (await listObjects(bucketName, DOCUMENT_PREFIX))
    .filter((object) => !inUse.has(object.key))
    .filter((object) => object.lastModified.getTime() < cutoff)
    .map((object) => object.key);

  if (orphans.length === 0) return { deleted: 0 };
  return { deleted: await deleteObjects(bucketName, orphans) };
};

/**
 * Limpeza diária (agendada no EventBridge, ver iac/stacks):
 * 1. códigos de login usados ou vencidos há mais de 24h;
 * 2. contas abandonadas (30 dias sem CPF, foto, pagamento ou revisão);
 * 3. fotos no bucket que nenhum usuário usa mais (trocadas, uploads
 *    abandonados, contas apagadas), com mais de 24h;
 * 4. documentos (RG/CNH) no bucket privado que nenhum usuário referencia,
 *    com mais de 24h.
 * Cada etapa roda mesmo se a anterior falhar; o resumo traz só contagens.
 */
export const dailyCleanup = async (
  options: { bucketName?: string; documentBucketName?: string; now?: Date } = {}
): Promise<Either<Failure, CleanupSummary>> => {
  const bucketName =
    options.bucketName ?? process.env.PROFILE_BUCKET_NAME ?? '';
  const documentBucketName =
    options.documentBucketName ?? process.env.DOCUMENT_BUCKET_NAME ?? '';
  const now = options.now ?? new Date();

  const authTokens = await runStep(async () => ({
    deleted: await deleteStaleAuthTokens(CLEANUP_RULES.authTokenGraceHours)
  }));
  const abandonedUsers = await runStep(async () => ({
    deleted: await deleteAbandonedUsers(CLEANUP_RULES.abandonedUserDays)
  }));
  // Depois das contas: fotos de contas recém-apagadas também saem
  const orphanPhotos = await runStep(() => cleanOrphanPhotos(bucketName, now));
  const orphanDocuments = await runStep(() =>
    cleanOrphanDocuments(documentBucketName, now)
  );

  return right({ authTokens, abandonedUsers, orphanPhotos, orphanDocuments });
};
