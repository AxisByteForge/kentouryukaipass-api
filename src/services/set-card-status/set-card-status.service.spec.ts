import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setCardStatus } from './set-card-status.service';
import {
  findUserById,
  updateUser
} from '@/infra/database/repository/user/user-db.service';
import { requirePresident } from '@/services/admin-scope/admin-scope.service';
import { left } from '@/shared/types/either';

vi.mock('@/shared/lib/db', () => ({ db: {} }));
vi.mock('@/infra/database/repository/user/user-db.service');
vi.mock('@/services/admin-scope/admin-scope.service', async () => {
  const { right } = await import('@/shared/types/either');
  const scope = {
    adminId: 'admin-1',
    role: 'president',
    email: 'presidente@example.com',
    dojoIds: []
  };
  return {
    getAdminScope: vi.fn(async () => right(scope)),
    requirePresident: vi.fn(async () => right(scope))
  };
});

const user = (status: string) => ({
  id: 'user-1',
  email: 'a@x.com',
  name: 'Ana',
  lastName: 'Souza',
  status,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
});

const reason = 'Uso indevido da carteirinha em evento não autorizado';

describe('SetCardStatus Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(updateUser).mockResolvedValue();
  });

  it('só o presidente cancela ou reativa (sensei recebe 403)', async () => {
    vi.mocked(requirePresident).mockResolvedValueOnce(
      left({ reason: 'Only the president can do this', statusCode: 403 })
    );

    const result = await setCardStatus({
      userId: 'user-1',
      action: 'revoke',
      adminId: 'sensei-1',
      reason
    });

    expect(result.isLeft()).toBe(true);
    if (result.isLeft()) expect(result.value.statusCode).toBe(403);
    expect(findUserById).not.toHaveBeenCalled();
    expect(updateUser).not.toHaveBeenCalled();
  });

  describe('revoke', () => {
    it('cancels an approved card, records the admin and the reason', async () => {
      vi.mocked(findUserById).mockResolvedValue(user('approved'));

      const result = await setCardStatus({
        userId: 'user-1',
        action: 'revoke',
        adminId: 'admin-1',
        reason: `  ${reason}  `
      });

      expect(result.isRight()).toBe(true);
      expect(updateUser).toHaveBeenCalledWith('user-1', {
        status: 'revoked',
        reviewedBy: 'admin-1',
        reviewedAt: expect.any(String),
        rejectionCategory: null,
        rejectionNote: reason
      });
    });

    it('requires a meaningful reason (400)', async () => {
      vi.mocked(findUserById).mockResolvedValue(user('approved'));

      const result = await setCardStatus({
        userId: 'user-1',
        action: 'revoke',
        adminId: 'admin-1',
        reason: 'errado'
      });

      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(400);
      expect(updateUser).not.toHaveBeenCalled();
    });

    it.each([
      'pending',
      'rejected',
      'revoked'
    ])('refuses to cancel a %s user (409)', async (status) => {
      vi.mocked(findUserById).mockResolvedValue(user(status));

      const result = await setCardStatus({
        userId: 'user-1',
        action: 'revoke',
        adminId: 'admin-1',
        reason
      });

      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(409);
    });
  });

  describe('reinstate', () => {
    it('reactivates a cancelled card and clears the reason', async () => {
      vi.mocked(findUserById).mockResolvedValue(user('revoked'));

      const result = await setCardStatus({
        userId: 'user-1',
        action: 'reinstate',
        adminId: 'admin-2'
      });

      expect(result.isRight()).toBe(true);
      if (result.isRight()) expect(result.value.status).toBe('approved');
      expect(updateUser).toHaveBeenCalledWith('user-1', {
        status: 'approved',
        reviewedBy: 'admin-2',
        reviewedAt: expect.any(String),
        rejectionCategory: null,
        rejectionNote: null
      });
    });

    it('only reinstates cancelled cards (409)', async () => {
      vi.mocked(findUserById).mockResolvedValue(user('approved'));

      const result = await setCardStatus({
        userId: 'user-1',
        action: 'reinstate',
        adminId: 'admin-1'
      });

      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(409);
    });
  });

  it('returns 404 for an unknown user', async () => {
    vi.mocked(findUserById).mockResolvedValue(null);

    const result = await setCardStatus({
      userId: 'nope',
      action: 'reinstate',
      adminId: 'admin-1'
    });

    expect(result.isLeft()).toBe(true);
    if (result.isLeft()) expect(result.value.statusCode).toBe(404);
  });
});
