import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createAdmin,
  findAdminByEmail,
  findAdminById
} from '@/infra/database/repository/admins/admins-db.service';
import { listDojos } from '@/infra/database/repository/dojos/dojos-db.service';
import { findUserByEmail } from '@/infra/database/repository/user/user-db.service';
import {
  getAdminScope,
  requirePresident
} from '@/services/admin-scope/admin-scope.service';
import { right } from '@/shared/types/either';
import { createAdminAsPresident, getAdminMe } from './admin-team.service';

vi.mock('@/shared/lib/db', () => ({ db: {} }));
vi.mock('@/infra/database/repository/admins/admins-db.service');
vi.mock('@/infra/database/repository/dojos/dojos-db.service');
vi.mock('@/infra/database/repository/user/user-db.service');
vi.mock('@/services/admin-scope/admin-scope.service');

const admin = {
  id: 'sensei-1',
  name: 'Marcos',
  lastName: 'Tanaka',
  email: 'marcos@example.com',
  cpf: '',
  phone: '',
  role: 'sensei' as const,
  createdAt: ''
};
const dojo = (id: string) => ({
  id,
  name: `Dojo ${id}`,
  city: 'São Paulo/SP',
  isHeadquarters: false,
  senseis: []
});

describe('AdminTeam Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requirePresident).mockResolvedValue(
      right({ adminId: 'p', role: 'president', email: 'p@x.com', dojoIds: [] })
    );
  });

  it('sensei vê só os dojos dele no próprio perfil', async () => {
    vi.mocked(getAdminScope).mockResolvedValue(
      right({
        adminId: 'sensei-1',
        role: 'sensei',
        email: admin.email,
        dojoIds: ['b']
      })
    );
    vi.mocked(findAdminById).mockResolvedValue(admin);
    vi.mocked(listDojos).mockResolvedValue([dojo('a'), dojo('b')]);

    const result = await getAdminMe('sensei-1');
    if (result.isRight()) {
      expect(result.value.role).toBe('sensei');
      expect(result.value.dojos.map((d) => d.id)).toEqual(['b']);
    }
  });

  it('cria sensei com e-mail normalizado', async () => {
    vi.mocked(findAdminByEmail).mockResolvedValue(null);
    vi.mocked(findUserByEmail).mockResolvedValue(null);
    vi.mocked(createAdmin).mockResolvedValue(admin);

    const result = await createAdminAsPresident({
      adminId: 'p',
      email: '  Marcos@Example.com ',
      name: 'Marcos',
      lastName: 'Tanaka',
      role: 'sensei'
    });
    expect(result.isRight()).toBe(true);
    expect(createAdmin).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'marcos@example.com', role: 'sensei' })
    );
  });

  it('recusa e-mail que já é de praticante (perderia a carteirinha)', async () => {
    vi.mocked(findAdminByEmail).mockResolvedValue(null);
    vi.mocked(findUserByEmail).mockResolvedValue({
      id: 'u',
      email: 'marcos@example.com',
      name: 'Marcos',
      lastName: 'Tanaka',
      status: 'approved',
      createdAt: '',
      updatedAt: ''
    });

    const result = await createAdminAsPresident({
      adminId: 'p',
      email: 'marcos@example.com',
      name: 'Marcos',
      lastName: 'Tanaka',
      role: 'sensei'
    });
    if (result.isLeft()) expect(result.value.statusCode).toBe(409);
    expect(createAdmin).not.toHaveBeenCalled();
  });
});
