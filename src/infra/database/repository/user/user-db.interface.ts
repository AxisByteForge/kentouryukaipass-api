export interface UserDbData {
  id: string;
  name: string;
  lastName: string;
  email: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  birthDate?: string;
  city?: string;
  cpf?: string;
  phone?: string;
  /** Dojo da lista (decide qual sensei analisa) */
  dojoId?: string | null;
  /** Nome do dojo, como sai na carteirinha */
  dojo?: string;
  rank?: string;
  sensei?: string;
  photoUrl?: string;
  /** Chave do documento no bucket privado (só enquanto aguarda conferência) */
  documentKey?: string | null;
  /** Quando o admin aprovou o cadastro com o documento conferido */
  documentVerifiedAt?: string | null;
  cardId?: string;
  // Review — null limpa o campo no updateUser
  reviewedBy?: string | null;
  /** Nome de quem decidiu (só nas listas do admin) */
  reviewedByName?: string;
  reviewedAt?: string | null;
  rejectionCategory?: string | null;
  rejectionNote?: string | null;
  resubmittedAt?: string | null;
  /** Conta removida e anonimizada (nunca aparece em lista ou login) */
  deletedAt?: string;
  paymentDetails?: {
    alreadyPaid: boolean;
    status: string;
    preferenceId?: string;
    paymentId?: string;
    amount?: number;
    currency?: string;
    discountApplied?: boolean;
    beltCategory?: string;
    rank?: string;
    cardId?: string;
    paidAt?: string;
    validUntil?: string;
    updatedAt: string;
  };
}
