import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createAdmin,
  findAdminByCpf,
  findAdminByEmail,
  findAdminById,
  findDeletedAdminByEmail,
  restoreAdmin,
  softDeleteAdmin,
  updateAdmin
} from '@/infra/database/repository/admins/admins-db.service';
import { listDojos } from '@/infra/database/repository/dojos/dojos-db.service';
import { findUserByEmail } from '@/infra/database/repository/user/user-db.service';
import {
  getAdminScope,
  requireAdminRole
} from '@/services/admin-scope/admin-scope.service';
import { getPresignedUploadUrl } from '@/infra/storage/s3.service';
import { left, right } from '@/shared/types/either';
import {
  createAdminAsAdmin,
  createSenseiPhotoUpload,
  deleteAdminAsAdmin,
  getAdminMe,
  senseiPhotoUrlPrefix,
  updateAdminAsAdmin
} from './admin-team.service';

vi.mock('@/shared/lib/db', () => ({ db: {} }));
vi.mock('@/infra/database/repository/admins/admins-db.service');
vi.mock('@/infra/database/repository/dojos/dojos-db.service');
vi.mock('@/infra/database/repository/user/user-db.service');
vi.mock('@/services/admin-scope/admin-scope.service');
vi.mock('@/infra/storage/s3.service', () => ({
  getPresignedUploadUrl: vi.fn()
}));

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

  describe('foto do sensei', () => {
    it('só o admin gera a URL de envio (403)', async () => {
      vi.mocked(requireAdminRole).mockResolvedValue(
        left({ reason: 'Only an admin can do this', statusCode: 403 })
      );
      const result = await createSenseiPhotoUpload('sensei-1');
      expect(result.isLeft()).toBe(true);
      expect(getPresignedUploadUrl).not.toHaveBeenCalled();
    });

    it('envia para a pasta senseis/ (fora de users/, que a limpeza diária varre)', async () => {
      process.env.PROFILE_BUCKET_NAME = 'bucket-teste';
      vi.mocked(getPresignedUploadUrl).mockResolvedValue({
        photoUrl: 'https://bucket-teste.s3.amazonaws.com/x.jpg',
        uploadUrl: 'https://upload'
      });
      const result = await createSenseiPhotoUpload('p');
      expect(result.isRight()).toBe(true);
      const [key, bucket] = vi.mocked(getPresignedUploadUrl).mock.calls[0];
      expect(key).toMatch(/^senseis\/[0-9a-f-]{36}\/photo-\d+\.jpg$/);
      expect(bucket).toBe('bucket-teste');
    });

    it('o prefixo aceito é o da pasta senseis/ do bucket de fotos', () => {
      expect(senseiPhotoUrlPrefix('b')).toBe(
        'https://b.s3.amazonaws.com/senseis/'
      );
    });

    it('guarda a foto ao cadastrar e não apaga ao editar sem foto', async () => {
      vi.mocked(findAdminByEmail).mockResolvedValue(null);
      vi.mocked(findUserByEmail).mockResolvedValue(null);
      vi.mocked(findAdminByCpf).mockResolvedValue(null);
      vi.mocked(createAdmin).mockResolvedValue({
        ...admin,
        photoUrl: 'https://b.s3.amazonaws.com/senseis/a/photo-1.jpg'
      });
      const created = await createAdminAsAdmin({
        adminId: 'p',
        email: 'novo@example.com',
        name: 'Novo',
        lastName: 'Sensei',
        cpf: '52998224725',
        phone: '11987654321',
        role: 'sensei',
        photoUrl: 'https://b.s3.amazonaws.com/senseis/a/photo-1.jpg'
      });
      expect(createAdmin).toHaveBeenCalledWith(
        expect.objectContaining({
          photoUrl: 'https://b.s3.amazonaws.com/senseis/a/photo-1.jpg'
        })
      );
      if (created.isRight()) {
        expect(created.value.photoUrl).toContain('/senseis/');
      }

      vi.mocked(findAdminById).mockResolvedValue(admin);
      vi.mocked(updateAdmin).mockResolvedValue(admin);
      await updateAdminAsAdmin({
        adminId: 'p',
        memberId: 'sensei-1',
        name: 'Marcos',
        lastName: 'Tanaka',
        cpf: '52998224725',
        phone: '11987654321'
      });
      expect(updateAdmin).toHaveBeenCalledWith(
        'sensei-1',
        expect.objectContaining({ photoUrl: undefined })
      );
    });
  });

  describe('exclusão lógica de sensei', () => {
    it('só o admin apaga (403)', async () => {
      vi.mocked(requireAdminRole).mockResolvedValue(
        left({ reason: 'Only an admin can do this', statusCode: 403 })
      );
      const result = await deleteAdminAsAdmin({
        adminId: 's',
        memberId: 'sensei-1'
      });
      expect(result.isLeft()).toBe(true);
      expect(softDeleteAdmin).not.toHaveBeenCalled();
    });

    it('não apaga a si mesmo (422)', async () => {
      const result = await deleteAdminAsAdmin({ adminId: 'p', memberId: 'p' });
      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(422);
      expect(softDeleteAdmin).not.toHaveBeenCalled();
    });

    it('acesso inexistente ou já apagado (404)', async () => {
      vi.mocked(findAdminById).mockResolvedValue(null);
      const result = await deleteAdminAsAdmin({ adminId: 'p', memberId: 'x' });
      if (result.isLeft()) expect(result.value.statusCode).toBe(404);
      expect(softDeleteAdmin).not.toHaveBeenCalled();
    });

    it('não apaga admin, só sensei (422)', async () => {
      vi.mocked(findAdminById).mockResolvedValue({ ...admin, role: 'admin' });
      const result = await deleteAdminAsAdmin({
        adminId: 'p',
        memberId: 'sensei-1'
      });
      if (result.isLeft()) expect(result.value.statusCode).toBe(422);
      expect(softDeleteAdmin).not.toHaveBeenCalled();
    });

    it('apaga um sensei', async () => {
      vi.mocked(findAdminById).mockResolvedValue(admin);
      const result = await deleteAdminAsAdmin({
        adminId: 'p',
        memberId: 'sensei-1'
      });
      expect(result.isRight()).toBe(true);
      expect(softDeleteAdmin).toHaveBeenCalledWith('sensei-1');
    });

    it('cadastrar o e-mail de um sensei apagado reativa o registro', async () => {
      vi.mocked(findAdminByEmail).mockResolvedValue(null);
      vi.mocked(findUserByEmail).mockResolvedValue(null);
      vi.mocked(findAdminByCpf).mockResolvedValue(null);
      vi.mocked(findDeletedAdminByEmail).mockResolvedValue(admin);
      vi.mocked(restoreAdmin).mockResolvedValue(admin);
      const result = await createAdminAsAdmin({
        adminId: 'p',
        email: 'Marcos@Example.com',
        name: 'Marcos',
        lastName: 'Tanaka',
        cpf: '52998224725',
        phone: '11987654321',
        role: 'sensei'
      });
      expect(result.isRight()).toBe(true);
      expect(restoreAdmin).toHaveBeenCalledWith(
        'sensei-1',
        expect.objectContaining({ name: 'Marcos' })
      );
      expect(createAdmin).not.toHaveBeenCalled();
    });
  });
});
