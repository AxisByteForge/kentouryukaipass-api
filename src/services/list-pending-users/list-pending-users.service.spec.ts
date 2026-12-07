import { describe, it, expect, vi, beforeEach } from 'vitest';
import { listPendingUsers } from './list-pending-users.service';
import { findUsersByStatus } from '@/infra/database/repository/user/user-db.service';
import { getPresignedGetUrl } from '@/infra/storage/s3.service';

vi.mock('@/shared/lib/db', () => ({
  db: {}
}));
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
vi.mock('@/infra/storage/s3.service', () => ({
  getPresignedGetUrl: vi.fn()
}));

const mockPendingUsers = [
  {
    id: 'user-1',
    email: 'user1@example.com',
    name: 'John',
    lastName: 'Doe',
    cpf: '12345678900',
    phone: '11999999999',
    status: 'pending',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'user-2',
    email: 'user2@example.com',
    name: 'Jane',
    lastName: 'Smith',
    cpf: '98765432100',
    phone: '11888888888',
    status: 'pending',
    createdAt: '2026-01-02T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z'
  }
];

describe('ListPendingUsers Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return pending users with pagination info', async () => {
    vi.mocked(findUsersByStatus).mockResolvedValue({
      data: mockPendingUsers,
      total: 2
    });

    const result = await listPendingUsers({
      adminId: 'admin-1',
      limit: 50,
      offset: 0
    });

    expect(result.isRight()).toBe(true);
    if (result.isRight()) {
      expect(result.value.users).toHaveLength(2);
      expect(result.value.total).toBe(2);
      expect(result.value.limit).toBe(50);
      expect(result.value.offset).toBe(0);
    }

    expect(findUsersByStatus).toHaveBeenCalledWith('pending', 50, 0, {
      dojoId: undefined,
      scopeDojoIds: undefined
    });
  });

  it('should return empty list when no pending users exist', async () => {
    vi.mocked(findUsersByStatus).mockResolvedValue({
      data: [],
      total: 0
    });

    const result = await listPendingUsers({
      adminId: 'admin-1',
      limit: 50,
      offset: 0
    });

    expect(result.isRight()).toBe(true);
    if (result.isRight()) {
      expect(result.value.users).toHaveLength(0);
      expect(result.value.total).toBe(0);
    }
  });

  it('should pass custom limit and offset to repository', async () => {
    vi.mocked(findUsersByStatus).mockResolvedValue({
      data: [mockPendingUsers[0]],
      total: 2
    });

    const result = await listPendingUsers({
      adminId: 'admin-1',
      limit: 1,
      offset: 1
    });

    expect(result.isRight()).toBe(true);
    if (result.isRight()) {
      expect(result.value.users).toHaveLength(1);
      expect(result.value.total).toBe(2);
      expect(result.value.limit).toBe(1);
      expect(result.value.offset).toBe(1);
    }

    expect(findUsersByStatus).toHaveBeenCalledWith('pending', 1, 1, {
      dojoId: undefined,
      scopeDojoIds: undefined
    });
  });

  it('entrega link temporário do documento e nunca a chave interna', async () => {
    vi.mocked(getPresignedGetUrl).mockResolvedValue('https://signed-get');
    vi.mocked(findUsersByStatus).mockResolvedValue({
      data: [
        { ...mockPendingUsers[0], documentKey: 'documents/user-1/doc.jpg' },
        mockPendingUsers[1]
      ],
      total: 2
    });

    const result = await listPendingUsers({
      adminId: 'admin-1',
      limit: 50,
      offset: 0,
      documentBucketName: 'docs'
    });

    expect(getPresignedGetUrl).toHaveBeenCalledWith(
      'documents/user-1/doc.jpg',
      'docs',
      900
    );
    if (result.isRight()) {
      const [withDoc, withoutDoc] = result.value.users;
      expect(withDoc.documentUrl).toBe('https://signed-get');
      expect(withDoc.documentPending).toBe(true);
      expect(withDoc).not.toHaveProperty('documentKey');
      expect(withoutDoc.documentUrl).toBeUndefined();
      expect(withoutDoc.documentPending).toBe(false);
    }
  });

  it('should return failure when repository throws an error', async () => {
    vi.mocked(findUsersByStatus).mockRejectedValue(
      new Error('Database connection failed')
    );

    const result = await listPendingUsers({
      adminId: 'admin-1',
      limit: 50,
      offset: 0
    });

    expect(result.isLeft()).toBe(true);
    if (result.isLeft()) {
      expect(result.value.reason).toBe('Failed to fetch pending users');
      expect(result.value.statusCode).toBe(500);
    }
  });
});
