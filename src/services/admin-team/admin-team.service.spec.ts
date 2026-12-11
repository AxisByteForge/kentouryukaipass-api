import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createAdmin,
  findAdminByCpf,
  findAdminByEmail,
  findAdminById,
  updateAdmin
} from '@/infra/database/repository/admins/admins-db.service';
import { listDojos } from '@/infra/database/repository/dojos/dojos-db.service';
import { findUserByEmail } from '@/infra/database/repository/user/user-db.service';
import {
  getAdminScope,
  requireAdminRole
} from '@/services/admin-scope/admin-scope.service';
import { right } from '@/shared/types/either';
import {
  createAdminAsAdmin,
  getAdminMe,
  updateAdminAsAdmin
} from './admin-team.service';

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
  cpf: '52998224725',
  phone: '11987654321',
  role: 'sensei' as const,
  createdAt: ''
};
const dojo = (id: string) => ({
  id,
  name: `Dojo ${id}`,
  city: 'São Paulo/SP',
  isHeadquarters: false,
  zipCode: null,
  street: null,
  number: null,
  complement: null,
  neighborhood: null,
  senseis: []
});

describe('AdminTeam Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAdminRole).mockResolvedValue(
      right({ adminId: 'p', role: 'admin', email: 'p@x.com', dojoIds: [] })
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
    vi.mocked(findAdminByCpf).mockResolvedValue(null);
    vi.mocked(createAdmin).mockResolvedValue(admin);

    const result = await createAdminAsAdmin({
      adminId: 'p',
      email: '  Marcos@Example.com ',
      name: 'Marcos',
      lastName: 'Tanaka',
      cpf: '52998224725',
      phone: '11987654321',
      role: 'sensei'
    });
    expect(result.isRight()).toBe(true);
    expect(createAdmin).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'marcos@example.com',
        cpf: '52998224725',
        phone: '11987654321',
        role: 'sensei'
      })
    );
  });

  it('recusa CPF que já está em outro acesso (409)', async () => {
    vi.mocked(findAdminByEmail).mockResolvedValue(null);
    vi.mocked(findUserByEmail).mockResolvedValue(null);
    vi.mocked(findAdminByCpf).mockResolvedValue({ ...admin, id: 'outro' });
    const result = await createAdminAsAdmin({
      adminId: 'p',
      email: 'novo@example.com',
      name: 'Novo',
      lastName: 'Sensei',
      cpf: '52998224725',
      phone: '11987654321',
      role: 'sensei'
    });
    if (result.isLeft()) expect(result.value.statusCode).toBe(409);
    expect(createAdmin).not.toHaveBeenCalled();
  });

  it('completa CPF e telefone de um sensei já cadastrado', async () => {
    vi.mocked(findAdminById).mockResolvedValue({
      ...admin,
      cpf: '',
      phone: ''
    });
    vi.mocked(findAdminByCpf).mockResolvedValue(null);
    vi.mocked(updateAdmin).mockResolvedValue(admin);
    const result = await updateAdminAsAdmin({
      adminId: 'p',
      memberId: 'sensei-1',
      name: ' Marcos ',
      lastName: 'Tanaka',
      cpf: '52998224725',
      phone: '11987654321'
    });
    expect(result.isRight()).toBe(true);
    expect(updateAdmin).toHaveBeenCalledWith('sensei-1', {
      name: 'Marcos',
      lastName: 'Tanaka',
      cpf: '52998224725',
      phone: '11987654321'
    });
  });

  it('manter o próprio CPF ao editar não conta como repetido', async () => {
    vi.mocked(findAdminById).mockResolvedValue(admin);
    vi.mocked(findAdminByCpf).mockResolvedValue(admin);
    vi.mocked(updateAdmin).mockResolvedValue(admin);
    const result = await updateAdminAsAdmin({
      adminId: 'p',
      memberId: 'sensei-1',
      name: 'Marcos',
      lastName: 'Tanaka',
      cpf: '52998224725',
      phone: '11987654321'
    });
    expect(result.isRight()).toBe(true);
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

    const result = await createAdminAsAdmin({
      adminId: 'p',
      email: 'marcos@example.com',
      name: 'Marcos',
      lastName: 'Tanaka',
      cpf: '52998224725',
      phone: '11987654321',
      role: 'sensei'
    });
    if (result.isLeft()) expect(result.value.statusCode).toBe(409);
    expect(createAdmin).not.toHaveBeenCalled();
  });
});
