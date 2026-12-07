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
  reviewedAt?: string | null;
  rejectionCategory?: string | null;
  rejectionNote?: string | null;
  resubmittedAt?: string | null;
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
