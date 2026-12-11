import type { AdminRole } from '@/shared/utils/adminScope';

export interface AdminsDbData {
  id: string;
  name: string;
  lastName: string;
  email: string;
  cpf: string;
  phone: string;
  role: AdminRole;
  photoUrl?: string | null;
  createdAt: string;
}
