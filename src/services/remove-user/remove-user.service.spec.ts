import { beforeEach, describe, expect, it, vi } from 'vitest';
import { anonymizeUser } from '@/infra/database/repository/user/user-db.service';
import { deleteObject } from '@/infra/storage/s3.service';
import { requireAdminRole } from '@/services/admin-scope/admin-scope.service';
import { left, right } from '@/shared/types/either';
import { removeUserAsAdmin } from './remove-user.service';

vi.mock('@/shared/lib/db', () => ({ db: {} }));
vi.mock('@/infra/database/repository/user/user-db.service');
vi.mock('@/services/admin-scope/admin-scope.service');
vi.mock('@/infra/storage/s3.service', () => ({ deleteObject: vi.fn() }));

describe('RemoveUser Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PROFILE_BUCKET_NAME = 'fotos';
    process.env.DOCUMENT_BUCKET_NAME = 'docs';
    vi.mocked(requireAdminRole).mockResolvedValue(
      right({ adminId: 'p', role: 'admin', email: 'p@x.com', dojoIds: [] })
    );
  });

  it('só o admin remove (sensei → 403) e nada é apagado', async () => {
    vi.mocked(requireAdminRole).mockResolvedValue(
      left({ reason: 'Only an admin can do this', statusCode: 403 })
    );
    const result = await removeUserAsAdmin({ adminId: 's', userId: 'u' });
    expect(result.isLeft()).toBe(true);
    if (result.isLeft()) expect(result.value.statusCode).toBe(403);
    expect(anonymizeUser).not.toHaveBeenCalled();
    expect(deleteObject).not.toHaveBeenCalled();
  });

  it('usuário inexistente ou já removido (404)', async () => {
    vi.mocked(anonymizeUser).mockResolvedValue(null);
    const result = await removeUserAsAdmin({ adminId: 'p', userId: 'u' });
    if (result.isLeft()) expect(result.value.statusCode).toBe(404);
    expect(deleteObject).not.toHaveBeenCalled();
  });

  it('anonimiza e apaga a foto e o documento no S3', async () => {
    vi.mocked(anonymizeUser).mockResolvedValue({
      photoUrl: 'https://fotos.s3.amazonaws.com/users/u/profile-photo-1.jpg',
      documentKey: 'documents/u/abc.jpg'
    });
    const result = await removeUserAsAdmin({ adminId: 'p', userId: 'u' });
    expect(result.isRight()).toBe(true);
    expect(deleteObject).toHaveBeenCalledWith(
      'users/u/profile-photo-1.jpg',
      'fotos'
    );
    expect(deleteObject).toHaveBeenCalledWith('documents/u/abc.jpg', 'docs');
  });

  it('sem foto nem documento, não chama o S3', async () => {
    vi.mocked(anonymizeUser).mockResolvedValue({});
    const result = await removeUserAsAdmin({ adminId: 'p', userId: 'u' });
    expect(result.isRight()).toBe(true);
    expect(deleteObject).not.toHaveBeenCalled();
  });

  it('falha ao apagar arquivo não desfaz a remoção (a limpeza diária pega)', async () => {
    vi.mocked(anonymizeUser).mockResolvedValue({
      documentKey: 'documents/u/abc.jpg'
    });
    vi.mocked(deleteObject).mockRejectedValue(new Error('S3 fora'));
    const result = await removeUserAsAdmin({ adminId: 'p', userId: 'u' });
    expect(result.isRight()).toBe(true);
  });
});
