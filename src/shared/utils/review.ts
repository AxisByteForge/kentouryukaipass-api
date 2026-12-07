import { normalizeRank } from './karate-utils';

// Motivos de recusa do cadastro. O texto exibido fica no site; a API guarda
// só a chave. "other" exige uma observação do admin.
export const REJECTION_CATEGORIES = [
  'photo',
  'document',
  'data_mismatch',
  'rank_mismatch',
  'not_recognized',
  'other'
] as const;

export type RejectionCategory = (typeof REJECTION_CATEGORIES)[number];

export const REJECTION_NOTE_MAX = 500;

/** Dados impressos na carteirinha: mudar algum deles exige nova análise. */
export const REVIEW_SENSITIVE_FIELDS = [
  'birthDate',
  'cpf',
  'dojo',
  'rank',
  'sensei',
  'photoUrl'
] as const;

type SensitiveField = (typeof REVIEW_SENSITIVE_FIELDS)[number];
type ProfileSnapshot = Partial<Record<SensitiveField, string | undefined>>;

const normalize: Record<SensitiveField, (value: string) => string> = {
  birthDate: (value) => value.slice(0, 10),
  cpf: (value) => value.replace(/\D/g, ''),
  dojo: (value) => value.trim().replace(/\s+/g, ' ').toLowerCase(),
  rank: (value) => (normalizeRank(value) ?? value.trim()).toLowerCase(),
  sensei: (value) => value.trim().replace(/\s+/g, ' ').toLowerCase(),
  photoUrl: (value) => value.trim()
};

/**
 * Campos sensíveis que mudariam com o novo perfil. Campo ausente em `next`
 * (ex.: foto não reenviada) não conta como mudança.
 */
export const changedSensitiveFields = (
  current: ProfileSnapshot,
  next: ProfileSnapshot
): SensitiveField[] =>
  REVIEW_SENSITIVE_FIELDS.filter((field) => {
    const incoming = next[field];
    if (incoming === undefined) return false;
    const before = current[field];
    if (!before) return Boolean(incoming);
    return normalize[field](before) !== normalize[field](incoming);
  });

/** Perfil com tudo que a carteirinha precisa para ser aprovada. */
export const isProfileComplete = (user: ProfileSnapshot): boolean =>
  REVIEW_SENSITIVE_FIELDS.every((field) => Boolean(user[field]?.trim()));
