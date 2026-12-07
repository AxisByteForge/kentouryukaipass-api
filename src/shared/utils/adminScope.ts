import { onlyDigits } from './cpf';
import { beltCategoryFromRank } from './karate-utils';

/**
 * Permissões dos admins (coluna admins.role):
 * - president: vê e decide todos os praticantes, aprova faixa preta, cancela
 *   carteirinha, cadastra dojos e admins.
 * - sensei: só vê e decide os praticantes dos dojos em que é responsável
 *   (dojos.responsible_admin_id), exceto faixa preta e o próprio cadastro.
 * Praticante sem dojo, ou de dojo sem responsável: só o presidente.
 */
export const ADMIN_ROLES = ['president', 'sensei'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export interface AdminScope {
  adminId: string;
  role: AdminRole;
  email: string;
  cpf?: string;
  /** Dojos em que o admin é responsável (vazio para o presidente) */
  dojoIds: string[];
}

export const isPresident = (scope: AdminScope): boolean =>
  scope.role === 'president';

/** Filtro de dojo para as listas: undefined = todos (presidente). */
export const visibleDojoIds = (scope: AdminScope): string[] | undefined =>
  isPresident(scope) ? undefined : scope.dojoIds;

/** O filtro de dojo escolhido na tela está dentro do que o admin pode ver? */
export const canSeeDojoFilter = (scope: AdminScope, dojoId?: string): boolean =>
  !dojoId || isPresident(scope) || scope.dojoIds.includes(dojoId);

export const canSeeUser = (
  scope: AdminScope,
  user: { dojoId?: string | null }
): boolean =>
  isPresident(scope) ||
  (Boolean(user.dojoId) && scope.dojoIds.includes(user.dojoId as string));

export type ReviewDenial = 'not_your_dojo' | 'black_belt' | 'own_profile';

/** Pode aprovar/recusar este praticante? */
export const reviewDenial = (
  scope: AdminScope,
  user: {
    dojoId?: string | null;
    rank?: string;
    email: string;
    cpf?: string;
  }
): ReviewDenial | null => {
  if (isPresident(scope)) return null;
  if (!canSeeUser(scope, user)) return 'not_your_dojo';
  if (beltCategoryFromRank(user.rank) === 'black') return 'black_belt';
  const sameEmail =
    user.email.trim().toLowerCase() === scope.email.trim().toLowerCase();
  const sameCpf =
    Boolean(scope.cpf && user.cpf) &&
    onlyDigits(scope.cpf as string) === onlyDigits(user.cpf as string);
  if (sameEmail || sameCpf) return 'own_profile';
  return null;
};

export const REVIEW_DENIAL_MESSAGES: Record<ReviewDenial, string> = {
  not_your_dojo: 'This practitioner is not from a dojo you are responsible for',
  black_belt: 'Only the president can review black belts',
  own_profile: 'Your own profile must be reviewed by the president'
};
