import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createProfile } from './create-profile.service';
import {
  findUserById,
  findUsersByCpf,
  updateUser
} from '@/infra/database/repository/user/user-db.service';
import {
  normalizeRank,
  beltCategoryFromRank,
  generateCardId
} from '@/shared/utils/karate-utils';
import { normalizePhone } from '@/shared/utils/normalizePhone';
import { deleteObject, objectExists } from '@/infra/storage/s3.service';
import { notifySentToReview } from '@/services/notifications/notify-user';

vi.mock('@/shared/lib/db', () => ({
  db: {}
}));
vi.mock('@/infra/database/repository/user/user-db.service');
vi.mock('@/shared/utils/karate-utils');
vi.mock('@/shared/utils/normalizePhone');
// Lista de dojos: qualquer nome em texto (cliente antigo) vira um dojo com
// o mesmo nome; por id, devolve o dojo de teste
vi.mock('@/infra/database/repository/dojos/dojos-db.service', () => ({
  findDojoByName: vi.fn(async (name: string) => ({
    id: `dojo-${name}`,
    name,
    city: 'São Paulo/SP',
    isHeadquarters: false
  })),
  findDojoById: vi.fn(async (id: string) =>
    id === '11111111-1111-4111-8111-111111111111'
      ? {
          id,
          name: 'Puro Impacto',
          city: 'São Paulo/SP',
          isHeadquarters: true
        }
      : null
  )
}));
vi.mock('@/infra/storage/s3.service', () => ({
  objectExists: vi.fn().mockResolvedValue(true),
  deleteObject: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('@/services/notifications/notify-user', () => ({
  notifySentToReview: vi.fn().mockResolvedValue(undefined),
  notifyApproved: vi.fn().mockResolvedValue(undefined)
}));

const mockUser = {
  id: 'user-123',
  email: 'user@example.com',
  name: 'John',
  lastName: 'Doe',
  cpf: '12345678900',
  phone: '11999999999',
  status: 'approved',
  // Documento já conferido: os testes antigos não tratam de documento
  documentVerifiedAt: '2026-01-01T00:00:00.000Z',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

describe('CreateProfile Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(normalizeRank).mockReturnValue('Amarela');
    vi.mocked(beltCategoryFromRank).mockReturnValue('colored');
    vi.mocked(generateCardId).mockReturnValue('CARD-123456');
    vi.mocked(normalizePhone).mockImplementation((phone) =>
      phone.replace(/\D/g, '')
    );
    vi.mocked(findUsersByCpf).mockResolvedValue([]);
  });

  describe('Sent-to-review e-mail', () => {
    // A chave do documento só vale se for da pasta do próprio usuário (UUID)
    const ID = '22222222-2222-4222-8222-222222222222';
    const body = {
      birthDate: '1990-01-01',
      city: 'São Paulo/SP',
      cpf: '12345678909',
      dojo: 'Dojo',
      rank: 'amarela',
      sensei: 'Sensei',
      phone: '11999999999',
      photoUrl: `https://bucket/users/${ID}/profile-photo-1.jpg`,
      documentKey: `documents/${ID}/11111111-1111-4111-8111-111111111111.jpg`
    };
    const newUser = {
      id: ID,
      email: 'novo@example.com',
      name: 'Ana',
      lastName: 'Silva',
      status: 'pending',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const recipient = { id: ID, email: 'novo@example.com', name: 'Ana' };

    beforeEach(() => {
      vi.mocked(updateUser).mockResolvedValue();
    });

    it('sends it when a new profile is complete for the first time', async () => {
      vi.mocked(findUserById).mockResolvedValue(newUser);

      const result = await createProfile({
        id: ID,
        body,
        documentBucketName: 'docs-bucket'
      });

      expect(result.isRight()).toBe(true);
      expect(notifySentToReview).toHaveBeenCalledWith(recipient);
    });

    it('does not send it again when a pending complete profile is edited', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...newUser,
        birthDate: '1990-01-01',
        cpf: '12345678909',
        dojo: 'Dojo',
        rank: 'Amarela',
        sensei: 'Sensei',
        photoUrl: body.photoUrl,
        documentKey: body.documentKey
      });

      const result = await createProfile({ id: ID, body });

      expect(result.isRight()).toBe(true);
      expect(notifySentToReview).not.toHaveBeenCalled();
    });

    it('does not send it while the profile is still missing the photo', async () => {
      vi.mocked(findUserById).mockResolvedValue(newUser);

      const result = await createProfile({
        id: ID,
        body: { ...body, photoUrl: undefined },
        documentBucketName: 'docs-bucket'
      });

      expect(result.isRight()).toBe(true);
      expect(notifySentToReview).not.toHaveBeenCalled();
    });

    it('sends it when a rejected profile is resubmitted', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...newUser,
        status: 'rejected',
        birthDate: '1990-01-01',
        cpf: '12345678909',
        dojo: 'Dojo',
        rank: 'Amarela',
        sensei: 'Sensei',
        photoUrl: body.photoUrl,
        documentKey: body.documentKey
      });

      const result = await createProfile({ id: ID, body });

      expect(result.isRight()).toBe(true);
      expect(notifySentToReview).toHaveBeenCalledWith(recipient);
    });

    it('does not send it when an approved profile changes only the phone', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...mockUser,
        id: ID,
        birthDate: '1990-01-01',
        cpf: '12345678909',
        dojo: 'Dojo',
        dojoId: 'dojo-Dojo',
        rank: 'Amarela',
        sensei: 'Sensei',
        photoUrl: body.photoUrl
      });

      const result = await createProfile({
        id: ID,
        body: { ...body, documentKey: undefined, phone: '11888888888' }
      });

      expect(result.isRight()).toBe(true);
      expect(notifySentToReview).not.toHaveBeenCalled();
    });
  });

  describe('CPF uniqueness', () => {
    const body = {
      birthDate: '1990-01-01',
      city: 'São Paulo/SP',
      cpf: '123.456.789-09',
      dojo: 'Dojo',
      rank: 'amarela',
      sensei: 'Sensei',
      phone: '11999999999'
    };

    it('blocks a CPF already used by another account (409)', async () => {
      vi.mocked(findUserById).mockResolvedValue(mockUser);
      vi.mocked(findUsersByCpf).mockResolvedValue([
        { ...mockUser, id: 'other-account', email: 'outro@example.com' }
      ]);

      const result = await createProfile({ id: 'user-123', body });

      expect(findUsersByCpf).toHaveBeenCalledWith('12345678909');
      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(409);
      expect(updateUser).not.toHaveBeenCalled();
    });

    it('lets the owner save again with the same CPF and stores digits only', async () => {
      const owner = { ...mockUser, cpf: '12345678909' };
      vi.mocked(findUserById).mockResolvedValue(owner);
      vi.mocked(findUsersByCpf).mockResolvedValue([owner]);
      vi.mocked(updateUser).mockResolvedValue();

      const result = await createProfile({ id: 'user-123', body });

      expect(result.isRight()).toBe(true);
      expect(updateUser).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({ cpf: '12345678909' })
      );
    });
  });

  describe('Rank lock', () => {
    const body = {
      birthDate: '1990-01-01',
      city: 'São Paulo/SP',
      cpf: '12345678900',
      dojo: 'Dojo',
      rank: 'verde',
      sensei: 'Sensei',
      phone: '11999999999'
    };

    it('blocks an approved student from changing the rank (422)', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...mockUser,
        rank: 'Amarela'
      });
      vi.mocked(normalizeRank).mockImplementation((rank) =>
        rank === 'verde' ? 'Verde' : 'Amarela'
      );
      const result = await createProfile({ id: 'user-123', body });
      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(422);
      expect(updateUser).not.toHaveBeenCalled();
    });

    it('still blocks after the profile went back to pending (already approved once)', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...mockUser,
        status: 'pending',
        rank: 'Amarela'
      });
      vi.mocked(normalizeRank).mockImplementation((rank) =>
        rank === 'verde' ? 'Verde' : 'Amarela'
      );
      const result = await createProfile({ id: 'user-123', body });
      expect(result.isLeft()).toBe(true);
      expect(updateUser).not.toHaveBeenCalled();
    });

    it('lets a never-approved student fix the rank', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...mockUser,
        status: 'pending',
        documentVerifiedAt: null,
        rank: 'Amarela'
      });
      vi.mocked(normalizeRank).mockImplementation((rank) =>
        rank === 'verde' ? 'Verde' : 'Amarela'
      );
      vi.mocked(updateUser).mockResolvedValue();
      const result = await createProfile({ id: 'user-123', body });
      // Pode falhar por outro motivo (ex.: documento), mas não pela graduação
      if (result.isLeft()) expect(result.value.reason).not.toMatch(/rank/i);
    });
  });

  describe('Profile Creation', () => {
    it('should successfully create user profile', async () => {
      vi.mocked(findUserById).mockResolvedValue(mockUser);
      vi.mocked(updateUser).mockResolvedValue();

      const result = await createProfile({
        id: 'user-123',
        body: {
          birthDate: '1990-01-01',
          city: 'São Paulo',
          cpf: '12345678900',
          dojo: 'Dojo São Paulo',
          rank: 'amarela',
          sensei: 'Sensei Name',
          phone: '11999999999',
          photoUrl: 'http://example.com/photo.jpg'
        }
      });

      expect(result.isRight()).toBe(true);
      if (result.isRight()) {
        expect(result.value.message).toBe('Created');
      }

      expect(findUserById).toHaveBeenCalledWith('user-123');
      expect(normalizeRank).toHaveBeenCalledWith('amarela');
      expect(beltCategoryFromRank).toHaveBeenCalledWith('Amarela');
      expect(generateCardId).toHaveBeenCalled();
      expect(updateUser).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({
          birthDate: '1990-01-01',
          city: 'São Paulo',
          cpf: '12345678900',
          dojo: 'Dojo São Paulo',
          rank: 'Amarela',
          sensei: 'Sensei Name',
          cardId: 'CARD-123456'
        })
      );
    });

    it('should return error when user not found', async () => {
      vi.mocked(findUserById).mockResolvedValue(null);

      const result = await createProfile({
        id: 'user-999',
        body: {
          birthDate: '1990-01-01',
          city: 'São Paulo',
          cpf: '12345678900',
          dojo: 'Dojo São Paulo',
          rank: 'amarela',
          sensei: 'Sensei Name',
          phone: '11999999999',
          photoUrl: 'http://example.com/photo.jpg'
        }
      });

      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) {
        expect(result.value.reason).toBe('User not found');
        expect(result.value.statusCode).toBe(404);
      }

      expect(findUserById).toHaveBeenCalledWith('user-999');
      expect(updateUser).not.toHaveBeenCalled();
    });
  });

  describe('Payment Details', () => {
    it('should create payment details for new profile', async () => {
      vi.mocked(findUserById).mockResolvedValue(mockUser);
      vi.mocked(updateUser).mockResolvedValue();

      await createProfile({
        id: 'user-123',
        body: {
          birthDate: '1990-01-01',
          city: 'São Paulo',
          cpf: '12345678900',
          dojo: 'Dojo São Paulo',
          rank: 'amarela',
          sensei: 'Sensei Name',
          phone: '11999999999',
          photoUrl: 'http://example.com/photo.jpg'
        }
      });

      expect(updateUser).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({
          paymentDetails: expect.objectContaining({
            alreadyPaid: false,
            status: 'pending',
            rank: 'Amarela',
            beltCategory: 'colored',
            cardId: 'CARD-123456',
            updatedAt: expect.any(String)
          })
        })
      );
    });

    it('should preserve existing payment details when updating profile', async () => {
      const mockUserPayment = {
        id: 'user-123',
        email: 'user@example.com',
        name: 'John',
        lastName: 'Doe',
        cpf: '12345678900',
        phone: '11999999999',
        status: 'approved',
        documentVerifiedAt: '2026-01-01T00:00:00.000Z',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        paymentDetails: {
          alreadyPaid: true,
          status: 'approved',
          paymentId: 'payment-123',
          updatedAt: new Date().toISOString()
        }
      };

      vi.mocked(findUserById).mockResolvedValue(mockUserPayment);
      vi.mocked(updateUser).mockResolvedValue();

      await createProfile({
        id: 'user-123',
        body: {
          birthDate: '1990-01-01',
          city: 'São Paulo',
          cpf: '12345678900',
          dojo: 'Dojo São Paulo',
          rank: 'verde',
          sensei: 'Sensei Name',
          phone: '11999999999',
          photoUrl: 'http://example.com/photo.jpg'
        }
      });

      expect(updateUser).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({
          paymentDetails: expect.objectContaining({
            alreadyPaid: true,
            status: 'approved',
            paymentId: 'payment-123',
            rank: 'Amarela',
            beltCategory: 'colored',
            cardId: 'CARD-123456'
          })
        })
      );
    });
  });

  describe('Card ID Generation', () => {
    it('should generate unique card ID for new profile', async () => {
      vi.mocked(findUserById).mockResolvedValue(mockUser);
      vi.mocked(updateUser).mockResolvedValue();

      await createProfile({
        id: 'user-123',
        body: {
          birthDate: '1990-01-01',
          city: 'São Paulo',
          cpf: '12345678900',
          dojo: 'Dojo São Paulo',
          rank: 'amarela',
          sensei: 'Sensei Name',
          phone: '11999999999',
          photoUrl: 'http://example.com/photo.jpg'
        }
      });

      expect(generateCardId).toHaveBeenCalled();
      expect(updateUser).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({
          cardId: 'CARD-123456'
        })
      );
    });
  });

  describe('Card ID Stability', () => {
    it('should keep the existing card ID when updating the profile', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...mockUser,
        cardId: 'KTY-2026-existing'
      });
      vi.mocked(updateUser).mockResolvedValue();

      await createProfile({
        id: 'user-123',
        body: {
          birthDate: '1990-01-01',
          city: 'São Paulo',
          cpf: '12345678900',
          dojo: 'Dojo São Paulo',
          rank: 'amarela',
          sensei: 'Sensei Name',
          phone: '11999999999'
        }
      });

      expect(generateCardId).not.toHaveBeenCalled();
      expect(updateUser).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({
          cardId: 'KTY-2026-existing',
          paymentDetails: expect.objectContaining({
            cardId: 'KTY-2026-existing'
          })
        })
      );
    });
  });

  describe('Phone Normalization', () => {
    it('should normalize phone number removing non-digits', async () => {
      vi.mocked(findUserById).mockResolvedValue(mockUser);
      vi.mocked(updateUser).mockResolvedValue();

      await createProfile({
        id: 'user-123',
        body: {
          birthDate: '1990-01-01',
          city: 'São Paulo',
          cpf: '12345678900',
          dojo: 'Dojo São Paulo',
          rank: 'amarela',
          sensei: 'Sensei Name',
          phone: '(11) 98765-4321',
          photoUrl: 'http://example.com/photo.jpg'
        }
      });

      expect(normalizePhone).toHaveBeenCalledWith('(11) 98765-4321');
      expect(updateUser).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({
          phone: '11987654321'
        })
      );
    });

    it('should normalize phone with country code', async () => {
      vi.mocked(findUserById).mockResolvedValue(mockUser);
      vi.mocked(updateUser).mockResolvedValue();

      await createProfile({
        id: 'user-123',
        body: {
          birthDate: '1990-01-01',
          city: 'São Paulo',
          cpf: '12345678900',
          dojo: 'Dojo São Paulo',
          rank: 'amarela',
          sensei: 'Sensei Name',
          phone: '+55 11 98765-4321',
          photoUrl: 'http://example.com/photo.jpg'
        }
      });

      expect(normalizePhone).toHaveBeenCalledWith('+55 11 98765-4321');
      expect(updateUser).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({
          phone: '5511987654321'
        })
      );
    });
  });

  describe('Review Status', () => {
    const printed = {
      birthDate: '1990-01-01',
      cpf: '12345678900',
      dojo: 'Dojo São Paulo',
      rank: 'Amarela',
      sensei: 'Sensei Name',
      photoUrl: 'https://bucket/users/user-123/profile-photo-1.jpg'
    };
    const body = { ...printed, city: 'São Paulo', phone: '11999999999' };
    const statusOf = () =>
      (vi.mocked(updateUser).mock.calls[0][1] as { status?: string }).status;

    beforeEach(() => {
      vi.mocked(updateUser).mockResolvedValue();
    });

    it('keeps an approved card when only phone/city change', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...mockUser,
        ...printed,
        status: 'approved'
      });

      const result = await createProfile({
        id: 'user-123',
        body: { ...body, city: 'Campinas', phone: '11988887777' }
      });

      expect(statusOf()).toBeUndefined();
      if (result.isRight()) {
        expect(result.value).toMatchObject({
          status: 'approved',
          sentToReview: false
        });
      }
    });

    it.each([
      ['dojo', { dojo: 'Outro Dojo' }],
      [
        'photo',
        { photoUrl: 'https://bucket/users/user-123/profile-photo-2.jpg' }
      ]
    ])('sends an approved user back to review when %s changes', async (_field, change) => {
      vi.mocked(findUserById).mockResolvedValue({
        ...mockUser,
        ...printed,
        status: 'approved'
      });

      const result = await createProfile({
        id: 'user-123',
        body: { ...body, ...change }
      });

      expect(statusOf()).toBe('pending');
      if (result.isRight()) {
        expect(result.value).toMatchObject({
          status: 'pending',
          sentToReview: true
        });
      }
    });

    it('resubmits a rejected user and keeps the previous reason for the admin', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...mockUser,
        ...printed,
        status: 'rejected',
        rejectionCategory: 'photo'
      });

      await createProfile({ id: 'user-123', body });

      const update = vi.mocked(updateUser).mock.calls[0][1];
      expect(update.status).toBe('pending');
      expect(update.resubmittedAt).toEqual(expect.any(String));
      expect(update).not.toHaveProperty('rejectionCategory');
    });

    it('keeps a pending user pending without marking a resubmission', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...mockUser,
        status: 'pending'
      });

      await createProfile({ id: 'user-123', body });

      const update = vi.mocked(updateUser).mock.calls[0][1];
      expect(update.status).toBeUndefined();
      expect(update).not.toHaveProperty('resubmittedAt');
    });
  });

  describe('Identity document (RG/CNH)', () => {
    const ID = '8357de91-5f58-45ba-927a-6d921644d00a';
    const doc = (n: number) =>
      `documents/${ID}/0000000${n}-0000-4000-8000-000000000000.jpg`;
    const body = {
      birthDate: '1990-01-01',
      cpf: '12345678909',
      dojo: 'Dojo',
      rank: 'Amarela',
      sensei: 'Sensei',
      photoUrl: 'https://bucket/users/x/p.jpg',
      city: 'São Paulo/SP',
      phone: '11999999999'
    };
    const newUser = {
      ...mockUser,
      id: ID,
      status: 'pending',
      cpf: undefined,
      documentVerifiedAt: undefined
    };
    const run = (user: object, extra: object = {}) => {
      vi.mocked(findUserById).mockResolvedValue(user as never);
      return createProfile({
        id: ID,
        body: { ...body, ...extra },
        documentBucketName: 'docs'
      });
    };

    beforeEach(() => {
      vi.mocked(updateUser).mockResolvedValue();
      vi.mocked(objectExists).mockResolvedValue(true);
    });

    it('exige documento no primeiro envio para análise (422)', async () => {
      const result = await run(newUser);
      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(422);
      expect(updateUser).not.toHaveBeenCalled();
    });

    it('grava o documento enviado e confere que o upload existe', async () => {
      const result = await run(newUser, { documentKey: doc(1) });
      expect(result.isRight()).toBe(true);
      expect(objectExists).toHaveBeenCalledWith(doc(1), 'docs');
      expect(updateUser).toHaveBeenCalledWith(
        ID,
        expect.objectContaining({ documentKey: doc(1) })
      );
    });

    it('aceita salvar de novo com o documento que já aguarda conferência', async () => {
      const result = await run({
        ...newUser,
        cpf: body.cpf,
        documentKey: doc(1)
      });
      expect(result.isRight()).toBe(true);
      expect(objectExists).not.toHaveBeenCalled();
    });

    it('recusa chave de documento de outro usuário (400)', async () => {
      const other =
        'documents/efc77d4f-530d-458c-96eb-5d5ea92a72d0/00000001-0000-4000-8000-000000000000.jpg';
      const result = await run(newUser, { documentKey: other });
      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(400);
      expect(objectExists).not.toHaveBeenCalled();
    });

    it('recusa documento que não chegou ao bucket (400)', async () => {
      vi.mocked(objectExists).mockResolvedValue(false);
      const result = await run(newUser, { documentKey: doc(1) });
      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(400);
    });

    it('aprovado que troca o CPF precisa mandar documento novo', async () => {
      const approved = {
        ...newUser,
        ...body,
        cpf: '52998224725',
        status: 'approved',
        documentVerifiedAt: '2026-01-01T00:00:00.000Z'
      };
      const without = await run(approved);
      expect(without.isLeft()).toBe(true);

      const withDoc = await run(approved, { documentKey: doc(2) });
      expect(withDoc.isRight()).toBe(true);
      if (withDoc.isRight()) expect(withDoc.value.status).toBe('pending');
    });

    it('aprovado com documento conferido edita telefone sem documento', async () => {
      const approved = {
        ...newUser,
        ...body,
        status: 'approved',
        documentVerifiedAt: '2026-01-01T00:00:00.000Z'
      };
      const result = await run(approved, { phone: '11988887777' });
      expect(result.isRight()).toBe(true);
      if (result.isRight()) expect(result.value.status).toBe('approved');
    });

    it('documento novo de um aprovado volta para análise e apaga o antigo', async () => {
      const approved = {
        ...newUser,
        ...body,
        status: 'approved',
        documentKey: doc(1),
        documentVerifiedAt: '2026-01-01T00:00:00.000Z'
      };
      const result = await run(approved, { documentKey: doc(3) });
      if (result.isRight()) expect(result.value.status).toBe('pending');
      expect(deleteObject).toHaveBeenCalledWith(doc(1), 'docs');
    });
  });

  describe('Dojo da lista', () => {
    const PURO_IMPACTO = '11111111-1111-4111-8111-111111111111';
    const body = {
      birthDate: '1990-01-01',
      cpf: '12345678909',
      rank: 'Verde',
      sensei: 'Shihan Jeovaldo Barreto',
      city: 'São Paulo/SP',
      phone: '11999999999'
    };
    const approved = {
      ...mockUser,
      ...body,
      dojoId: 'dojo-antigo',
      dojo: 'Dojo Antigo',
      photoUrl: 'https://bucket/users/user-123/p.jpg',
      status: 'approved'
    };

    beforeEach(() => {
      vi.mocked(updateUser).mockResolvedValue();
    });

    it('grava o id e o nome oficial do dojo escolhido', async () => {
      vi.mocked(findUserById).mockResolvedValue({
        ...mockUser,
        cpf: body.cpf,
        status: 'pending'
      });
      const result = await createProfile({
        id: 'user-123',
        body: { ...body, dojoId: PURO_IMPACTO }
      });
      expect(result.isRight()).toBe(true);
      expect(updateUser).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({ dojoId: PURO_IMPACTO, dojo: 'Puro Impacto' })
      );
    });

    it('recusa dojo que não está na lista (422)', async () => {
      vi.mocked(findUserById).mockResolvedValue(mockUser);
      const result = await createProfile({
        id: 'user-123',
        body: { ...body, dojoId: '22222222-2222-4222-8222-222222222222' }
      });
      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(422);
      expect(updateUser).not.toHaveBeenCalled();
    });

    it('exige o dojo (422)', async () => {
      vi.mocked(findUserById).mockResolvedValue(mockUser);
      const result = await createProfile({ id: 'user-123', body });
      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(422);
    });

    it('aprovado que troca de dojo volta para análise (novo sensei)', async () => {
      vi.mocked(findUserById).mockResolvedValue(approved);
      const result = await createProfile({
        id: 'user-123',
        body: {
          ...body,
          dojoId: PURO_IMPACTO,
          photoUrl: approved.photoUrl
        }
      });
      if (result.isRight()) {
        expect(result.value).toMatchObject({
          status: 'pending',
          sentToReview: true
        });
      }
    });
  });
});
