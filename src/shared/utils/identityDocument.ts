import { randomUUID } from 'node:crypto';
import type { UserDbData } from '@/infra/database/repository/user/user-db.interface';

// Documento com CPF (RG ou CNH) enviado no cadastro. Fica no bucket PRIVADO
// DOCUMENT_BUCKET_NAME (sem leitura pública), só até o admin decidir:
// - aprovado → apagado; fica só documentVerifiedAt;
// - recusado por causa do documento → apagado (precisa mandar outro);
// - recusado por outro motivo → mantido para o reenvio.
// A limpeza diária apaga os que nenhum usuário referencia (+24h) e o bucket
// expira tudo em 90 dias como rede de segurança.

export const DOCUMENT_PREFIX = 'documents/';

/** Validade das URLs temporárias (envio pelo praticante, leitura pelo admin) */
export const DOCUMENT_URL_TTL_SECONDS = 15 * 60;

export const documentKeyFor = (userId: string) =>
  `${DOCUMENT_PREFIX}${userId}/${randomUUID()}.jpg`;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const KEY_PATTERN = new RegExp(`^${DOCUMENT_PREFIX}(${UUID})/${UUID}\\.jpg$`);

export type PublicUserData = Omit<UserDbData, 'documentKey'> & {
  /** Há documento enviado aguardando a conferência do admin */
  documentPending: boolean;
};

/** Usuário para respostas da API: troca a chave interna por um indicador. */
export const withoutDocumentKey = <T extends UserDbData>(
  user: T
): Omit<T, 'documentKey'> & { documentPending: boolean } => {
  const { documentKey, ...rest } = user;
  return { ...rest, documentPending: Boolean(documentKey) };
};

/** A chave foi gerada para este usuário (impede apontar o documento de outro). */
export const isOwnDocumentKey = (key: string, userId: string): boolean => {
  const match = KEY_PATTERN.exec(key);
  return Boolean(match && match[1] === userId.toLowerCase());
};
