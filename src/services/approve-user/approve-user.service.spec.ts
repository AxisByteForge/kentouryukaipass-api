import { describe, it, expect, vi, beforeEach } from 'vitest';
import { approveUser } from './approve-user.service';
import {
  findUserById,
  updateUser
} from '@/infra/database/repository/user/user-db.service';
import { deleteObject } from '@/infra/storage/s3.service';
import { getAdminScope } from '@/services/admin-scope/admin-scope.service';
import { right } from '@/shared/types/either';
import { notifyApproved } from '@/services/notifications/notify-user';

vi.mock('@/shared/lib/db', () => ({
  db: {}
}));
vi.mock('@/infra/database/repository/user/user-db.service');
vi.mock('@/services/admin-scope/admin-scope.service', async () => {
  const { right } = await import('@/shared/types/either');
  const scope = {
    adminId: 'admin-1',
    role: 'admin',
    email: 'admin@example.com',
    dojoIds: []
  };
  return {
    getAdminScope: vi.fn(async () => right(scope)),
    requireAdminRole: vi.fn(async () => right(scope))
  };
});
vi.mock('@/infra/storage/s3.service', () => ({
  deleteObject: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('@/services/notifications/notify-user', () => ({
  notifyApproved: vi.fn().mockResolvedValue(undefined),
  notifySentToReview: vi.fn().mockResolvedValue(undefined)
}));

const completeProfile = {
  birthDate: '1995-04-12',
  cpf: '12345678909',
  dojo: 'Dojo Central',
  rank: 'Marrom',
  sensei: 'Sensei Exemplo',
  photoUrl: 'https://bucket/users/user-123/profile-photo-1.jpg'
};

const mockUser = {
  id: 'user-123',
  email: 'user@example.com',
  name: 'John',
  lastName: 'Doe',
  phone: '11999999999',
  status: 'pending',
  documentKey: 'documents/user-123/doc.jpg',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...completeProfile
};

describe('ApproveUser Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(updateUser).mockResolvedValue();
  });

  describe('Approval', () => {
    it('approves a pending user with a complete profile and records the reviewer', async () => {
      vi.mocked(findUserById).mockResolvedValue(mockUser);

      const result = await approveUser({
        userId: 'user-123',
        status: 'approved',
        adminId: 'admin-1'
      });

      expect(result.isRight()).toBe(true);
      if (result.isRight()) {
        expect(result.value.message).toBe('User approved successfully');
      }
      expect(updateUser).toHaveBeenCalledWith('user-123', {
        status: 'approved',
        reviewedBy: 'admin-1',
        reviewedAt: expect.any(String),
        rejectionCategory: null,
        rejectionNote: null,
        resubmittedAt: null,
        documentKey: null,
        documentVerifiedAt: expect.any(String)
      });
      expect(notifyApproved).toHaveBeenCalledWith({
        id: 'user-123',
        email: 'user@example.com',
        name: 'John'
      });
    });

    it('does not send the approval e-mail when the approval is refused', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...mockUser,
        status: 'approved'
      });

      const result = await approveUser({
        userId: 'user-123',
        status: 'approved',
        adminId: 'admin-1'
      });

      expect(result.isLeft()).toBe(true);
      expect(notifyApproved).not.toHaveBeenCalled();
    });

    it('refuses to approve an incomplete profile (422)', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...mockUser,
        photoUrl: undefined
      });

      const result = await approveUser({
        userId: 'user-123',
        status: 'approved',
        adminId: 'admin-1'
      });

      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(422);
      expect(updateUser).not.toHaveBeenCalled();
    });
  });

  describe('Rejection', () => {
    it('rejects with a reason and keeps the optional note', async () => {
      vi.mocked(findUserById).mockResolvedValue(mockUser);

      const result = await approveUser({
        userId: 'user-123',
        status: 'rejected',
        adminId: 'admin-1',
        rejectionCategory: 'photo',
        rejectionNote: '  Foto escura, sem o rosto visível  '
      });

      expect(result.isRight()).toBe(true);
      if (result.isRight()) {
        expect(result.value.message).toBe('User rejected successfully');
      }
      expect(updateUser).toHaveBeenCalledWith('user-123', {
        status: 'rejected',
        reviewedBy: 'admin-1',
        reviewedAt: expect.any(String),
        rejectionCategory: 'photo',
        rejectionNote: 'Foto escura, sem o rosto visível',
        resubmittedAt: null
      });
      expect(notifyApproved).not.toHaveBeenCalled();
    });

    it('allows rejecting an incomplete profile', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...mockUser,
        cpf: undefined
      });

      const result = await approveUser({
        userId: 'user-123',
        status: 'rejected',
        adminId: 'admin-1',
        rejectionCategory: 'data_mismatch'
      });

      expect(result.isRight()).toBe(true);
    });

    it('requires a reason (400)', async () => {
      vi.mocked(findUserById).mockResolvedValue(mockUser);

      const result = await approveUser({
        userId: 'user-123',
        status: 'rejected',
        adminId: 'admin-1'
      });

      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(400);
      expect(updateUser).not.toHaveBeenCalled();
    });

    it('requires a note when the reason is "other" (400)', async () => {
      vi.mocked(findUserById).mockResolvedValue(mockUser);

      const result = await approveUser({
        userId: 'user-123',
        status: 'rejected',
        adminId: 'admin-1',
        rejectionCategory: 'other',
        rejectionNote: '   '
      });

      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(400);
      expect(updateUser).not.toHaveBeenCalled();
    });
  });

  describe('Guards', () => {
    it('returns 404 when the user does not exist', async () => {
      vi.mocked(findUserById).mockResolvedValue(null);

      const result = await approveUser({
        userId: 'missing',
        status: 'approved',
        adminId: 'admin-1'
      });

      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) {
        expect(result.value.statusCode).toBe(404);
        expect(result.value.reason).toBe('User with ID missing not found');
      }
    });

    it.each([
      'approved',
      'rejected'
    ])('refuses to decide a user that is already %s (409)', async (status) => {
      vi.mocked(findUserById).mockResolvedValue({ ...mockUser, status });

      const result = await approveUser({
        userId: 'user-123',
        status: 'rejected',
        adminId: 'admin-1',
        rejectionCategory: 'photo'
      });

      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(409);
      expect(updateUser).not.toHaveBeenCalled();
    });
  });

  describe('Identity document', () => {
    const decide = (extra: object) =>
      approveUser({
        userId: 'user-123',
        adminId: 'admin-1',
        documentBucketName: 'docs',
        ...extra
      } as Parameters<typeof approveUser>[0]);

    it('não aprova sem documento (422)', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...mockUser,
        documentKey: undefined
      });
      const result = await decide({ status: 'approved' });
      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(422);
      expect(updateUser).not.toHaveBeenCalled();
    });

    it('aprova quem já tinha documento conferido (sem documento novo)', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...mockUser,
        documentKey: undefined,
        documentVerifiedAt: '2026-01-01T00:00:00.000Z'
      });
      const result = await decide({ status: 'approved' });
      expect(result.isRight()).toBe(true);
      expect(deleteObject).not.toHaveBeenCalled();
    });

    it('apaga o documento do bucket ao aprovar', async () => {
      vi.mocked(findUserById).mockResolvedValue(mockUser);
      await decide({ status: 'approved' });
      expect(deleteObject).toHaveBeenCalledWith(
        'documents/user-123/doc.jpg',
        'docs'
      );
    });

    it('recusa pelo documento: descarta para o praticante mandar outro', async () => {
      vi.mocked(findUserById).mockResolvedValue(mockUser);
      await decide({ status: 'rejected', rejectionCategory: 'document' });
      expect(updateUser).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({ documentKey: null })
      );
      expect(deleteObject).toHaveBeenCalled();
    });

    it('recusa por outro motivo: mantém o documento para o reenvio', async () => {
      vi.mocked(findUserById).mockResolvedValue(mockUser);
      await decide({ status: 'rejected', rejectionCategory: 'photo' });
      expect(updateUser).toHaveBeenCalledWith(
        'user-123',
        expect.not.objectContaining({ documentKey: null })
      );
      expect(deleteObject).not.toHaveBeenCalled();
    });
  });

  describe('Permissão do sensei', () => {
    const sensei = {
      adminId: 'sensei-1',
      role: 'sensei' as const,
      email: 'sensei@example.com',
      dojoIds: ['dojo-a']
    };
    const fromDojoA = { ...mockUser, dojoId: 'dojo-a', rank: 'Verde' };

    beforeEach(() => {
      vi.mocked(getAdminScope).mockResolvedValue(right(sensei));
    });

    it('aprova faixa colorida do próprio dojo', async () => {
      vi.mocked(findUserById).mockResolvedValue(fromDojoA);
      const result = await approveUser({
        userId: 'user-123',
        status: 'approved',
        adminId: 'sensei-1'
      });
      expect(result.isRight()).toBe(true);
    });

    it('não decide aluno de outro dojo (404, como se não existisse)', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...fromDojoA,
        dojoId: 'dojo-x'
      });
      const result = await approveUser({
        userId: 'user-123',
        status: 'approved',
        adminId: 'sensei-1'
      });
      if (result.isLeft()) expect(result.value.statusCode).toBe(404);
      expect(updateUser).not.toHaveBeenCalled();
    });

    it('faixa preta só o admin (403), nem para recusar', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...fromDojoA,
        rank: 'Preta'
      });
      const result = await approveUser({
        userId: 'user-123',
        status: 'rejected',
        rejectionCategory: 'photo',
        adminId: 'sensei-1'
      });
      if (result.isLeft()) expect(result.value.statusCode).toBe(403);
      expect(updateUser).not.toHaveBeenCalled();
    });

    it('não aprova o próprio cadastro (403)', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...fromDojoA,
        email: 'sensei@example.com'
      });
      const result = await approveUser({
        userId: 'user-123',
        status: 'approved',
        adminId: 'sensei-1'
      });
      if (result.isLeft()) expect(result.value.statusCode).toBe(403);
      expect(updateUser).not.toHaveBeenCalled();
    });
  });
});
