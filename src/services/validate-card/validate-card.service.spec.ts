import { describe, it, expect, vi, beforeEach } from 'vitest';
import { validateCard } from './validate-card.service';
import { findUserByCardId } from '@/infra/database/repository/user/user-db.service';

vi.mock('@/shared/lib/db', () => ({
  db: {}
}));
vi.mock('@/infra/database/repository/user/user-db.service');

const daysFromNow = (days: number) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

const baseUser = {
  id: 'user-123',
  email: 'user@example.com',
  name: 'João',
  lastName: 'Silva',
  cpf: '12345678900',
  phone: '11999999999',
  birthDate: '1990-01-01',
  city: 'São Paulo',
  dojo: 'Dojo Central',
  rank: 'Preta',
  sensei: 'Tanaka',
  photoUrl: 'https://bucket.s3.amazonaws.com/users/user-123/profile-photo.jpg',
  cardId: 'KTY-2026-abc',
  status: 'approved',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
};

describe('ValidateCard Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return 404 for an unknown card', async () => {
    vi.mocked(findUserByCardId).mockResolvedValue(null);

    const result = await validateCard({ cardId: 'KTY-2026-unknown' });

    expect(result.isLeft()).toBe(true);
    if (result.isLeft()) {
      expect(result.value).toEqual({
        reason: 'Card not found',
        statusCode: 404
      });
    }
  });

  it('should report a valid card', async () => {
    vi.mocked(findUserByCardId).mockResolvedValue({
      ...baseUser,
      paymentDetails: {
        alreadyPaid: true,
        status: 'approved',
        paidAt: daysFromNow(-10),
        validUntil: daysFromNow(355),
        updatedAt: daysFromNow(-10)
      }
    });

    const result = await validateCard({ cardId: 'KTY-2026-abc' });

    expect(findUserByCardId).toHaveBeenCalledWith('KTY-2026-abc');
    expect(result.isRight()).toBe(true);
    if (result.isRight()) {
      expect(result.value.isValid).toBe(true);
      expect(result.value.reason).toBe('valid');
      expect(result.value.name).toBe('João');
      expect(result.value.rank).toBe('Preta');
    }
  });

  it('should report an expired card', async () => {
    vi.mocked(findUserByCardId).mockResolvedValue({
      ...baseUser,
      paymentDetails: {
        alreadyPaid: true,
        status: 'approved',
        paidAt: daysFromNow(-400),
        validUntil: daysFromNow(-35),
        updatedAt: daysFromNow(-400)
      }
    });

    const result = await validateCard({ cardId: 'KTY-2026-abc' });

    expect(result.isRight()).toBe(true);
    if (result.isRight()) {
      expect(result.value.isValid).toBe(false);
      expect(result.value.reason).toBe('expired');
    }
  });

  it('should report an unpaid card', async () => {
    vi.mocked(findUserByCardId).mockResolvedValue(baseUser);

    const result = await validateCard({ cardId: 'KTY-2026-abc' });

    expect(result.isRight()).toBe(true);
    if (result.isRight()) {
      expect(result.value.isValid).toBe(false);
      expect(result.value.reason).toBe('unpaid');
    }
  });

  it('should report a card of a user that is not approved', async () => {
    vi.mocked(findUserByCardId).mockResolvedValue({
      ...baseUser,
      status: 'rejected'
    });

    const result = await validateCard({ cardId: 'KTY-2026-abc' });

    expect(result.isRight()).toBe(true);
    if (result.isRight()) {
      expect(result.value.isValid).toBe(false);
      expect(result.value.reason).toBe('not_approved');
    }
  });

  it('should never expose sensitive data', async () => {
    vi.mocked(findUserByCardId).mockResolvedValue({
      ...baseUser,
      paymentDetails: {
        alreadyPaid: true,
        status: 'approved',
        paymentId: 'mp-1',
        paidAt: daysFromNow(-1),
        updatedAt: daysFromNow(-1)
      }
    });

    const result = await validateCard({ cardId: 'KTY-2026-abc' });

    expect(result.isRight()).toBe(true);
    if (result.isRight()) {
      const keys = Object.keys(result.value);
      for (const forbidden of [
        'id',
        'cpf',
        'email',
        'phone',
        'birthDate',
        'paymentDetails',
        'status'
      ]) {
        expect(keys).not.toContain(forbidden);
      }
      const serialized = JSON.stringify(result.value);
      expect(serialized).not.toContain('12345678900');
      expect(serialized).not.toContain('user@example.com');
      expect(serialized).not.toContain('11999999999');
    }
  });

  it('aluno removido: QR Code mostra "cancelada" sem nenhum dado pessoal', async () => {
    vi.mocked(findUserByCardId).mockResolvedValue({
      ...baseUser,
      name: 'Removido',
      lastName: '',
      status: 'revoked',
      deletedAt: '2026-12-12T00:00:00.000Z'
    });
    const result = await validateCard({ cardId: 'KTY-2026-abc' });
    expect(result.isRight()).toBe(true);
    if (result.isRight()) {
      expect(result.value.isValid).toBe(false);
      expect(result.value.reason).toBe('revoked');
      expect(result.value.name).toBe('');
      expect(result.value.photoUrl).toBeUndefined();
      expect(result.value.dojo).toBeUndefined();
      expect(result.value.city).toBeUndefined();
    }
  });
});
