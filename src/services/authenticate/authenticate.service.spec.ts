import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { authenticate } from './authenticate.service';
import { findUserByEmail } from '@/infra/database/repository/user/user-db.service';
import {
  findValidToken,
  markTokenAsUsed
} from '@/infra/database/repository/authTokens/auth-tokens-db.service';
import { generateTokenPair } from '@/infra/jwt/jwt.service';
import { findAdminByEmail } from '@/infra/database/repository/admins/admins-db.service';

vi.mock('@/shared/lib/db', () => ({
  db: {}
}));
vi.mock('@/infra/database/repository/user/user-db.service');
vi.mock('@/infra/database/repository/authTokens/auth-tokens-db.service');
vi.mock('@/infra/jwt/jwt.service');
vi.mock('@/infra/database/repository/admins/admins-db.service');

const mockUser = {
  id: 'user-123',
  email: 'user@example.com',
  name: 'John',
  lastName: 'Doe',
  cpf: '12345678900',
  phone: '11999999999',
  status: 'pending',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

describe('Authenticate Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Test login code (temporary)', () => {
    beforeEach(() => {
      vi.stubEnv('TEST_LOGIN_CODE', '990000');
      vi.stubEnv('TEST_LOGIN_EMAILS', 'user@example.com');
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      vi.mocked(generateTokenPair).mockReturnValue({
        accessToken: 'a',
        refreshToken: 'r'
      });
    });
    afterEach(() => vi.unstubAllEnvs());

    it('lets an allowed test user in without an issued code', async () => {
      vi.mocked(findAdminByEmail).mockResolvedValue(null);
      vi.mocked(findUserByEmail).mockResolvedValue(mockUser);

      const result = await authenticate({
        email: 'user@example.com',
        code: '990000'
      });

      expect(result.isRight()).toBe(true);
      expect(findValidToken).not.toHaveBeenCalled();
      expect(generateTokenPair).toHaveBeenCalledWith({
        id: 'user-123',
        email: 'user@example.com'
      });
    });

    it('the user code never opens an admin account', async () => {
      vi.stubEnv('TEST_LOGIN_EMAILS', '*');
      vi.mocked(findAdminByEmail).mockResolvedValue({
        id: 'admin-1',
        email: 'admin@example.com'
      } as never);
      vi.mocked(findValidToken).mockResolvedValue(null);

      const result = await authenticate({
        email: 'admin@example.com',
        code: '990000'
      });

      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(401);
    });

    it('lets an admin in with the admin test code', async () => {
      vi.stubEnv('TEST_ADMIN_LOGIN_CODE', '480000');
      vi.stubEnv('TEST_ADMIN_LOGIN_EMAILS', '*');
      vi.mocked(findAdminByEmail).mockResolvedValue({
        id: 'admin-1',
        email: 'admin@example.com'
      } as never);

      const result = await authenticate({
        email: 'admin@example.com',
        code: '480000'
      });

      expect(result.isRight()).toBe(true);
      expect(findValidToken).not.toHaveBeenCalled();
      expect(generateTokenPair).toHaveBeenCalledWith({
        id: 'admin-1',
        email: 'admin@example.com',
        isAdmin: true
      });
    });

    it('does not open other accounts', async () => {
      vi.mocked(findAdminByEmail).mockResolvedValue(null);
      vi.mocked(findUserByEmail).mockResolvedValue({
        ...mockUser,
        id: 'real-1',
        email: 'real@example.com'
      });
      vi.mocked(findValidToken).mockResolvedValue(null);

      const result = await authenticate({
        email: 'real@example.com',
        code: '990000'
      });

      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(401);
    });
  });

  describe('User Not Found', () => {
    it('should return error when email does not exist', async () => {
      vi.mocked(findAdminByEmail).mockResolvedValue(null);
      vi.mocked(findUserByEmail).mockResolvedValue(null);

      const result = await authenticate({
        email: 'notfound@example.com',
        code: '123456'
      });

      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) {
        expect(result.value.reason).toBe('User not found');
        expect(result.value.statusCode).toBe(404);
      }
    });
  });

  describe('Invalid Token', () => {
    it('should return error when token is invalid', async () => {
      vi.mocked(findAdminByEmail).mockResolvedValue(null);
      vi.mocked(findUserByEmail).mockResolvedValue(mockUser);
      vi.mocked(findValidToken).mockResolvedValue(null);

      const result = await authenticate({
        email: 'user@example.com',
        code: 'invalid'
      });

      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) {
        expect(result.value.reason).toBe('Token was not valid');
        expect(result.value.statusCode).toBe(401);
      }

      expect(findValidToken).toHaveBeenCalledWith('invalid', {
        userId: 'user-123'
      });
    });
  });

  describe('Token Ownership', () => {
    // Emulates the repository filter: a code only matches its own owner
    const codeIssuedTo = (owner: { userId?: string; adminId?: string }) =>
      vi.mocked(findValidToken).mockImplementation(async (code, filter) => {
        const matches =
          'adminId' in filter
            ? filter.adminId === owner.adminId
            : filter.userId === owner.userId;

        return matches
          ? {
              id: 'token-123',
              userId: owner.userId ?? null,
              adminId: owner.adminId ?? null,
              token: code,
              type: 'login_code',
              expiresAt: new Date(Date.now() + 600000),
              used: false,
              createdAt: new Date()
            }
          : null;
      });

    it('should reject a code issued to another user', async () => {
      vi.mocked(findAdminByEmail).mockResolvedValue(null);
      vi.mocked(findUserByEmail).mockResolvedValue(mockUser);
      codeIssuedTo({ userId: 'someone-else' });

      const result = await authenticate({
        email: 'user@example.com',
        code: '123456'
      });

      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) {
        expect(result.value.statusCode).toBe(401);
      }
      expect(markTokenAsUsed).not.toHaveBeenCalled();
      expect(generateTokenPair).not.toHaveBeenCalled();
    });

    it('should reject a user code used with an admin e-mail', async () => {
      vi.mocked(findAdminByEmail).mockResolvedValue({
        id: 'admin-123',
        email: 'admin@example.com',
        name: 'Admin',
        lastName: 'User',
        cpf: '12345678900',
        phone: '11999999999',
        role: 'president' as const,
        createdAt: new Date().toISOString()
      });
      codeIssuedTo({ userId: 'user-123' });

      const result = await authenticate({
        email: 'admin@example.com',
        code: '123456'
      });

      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) {
        expect(result.value.statusCode).toBe(401);
      }
      expect(findValidToken).toHaveBeenCalledWith('123456', {
        adminId: 'admin-123'
      });
      expect(generateTokenPair).not.toHaveBeenCalled();
    });
  });

  describe('Admin Authentication', () => {
    it('should successfully authenticate admin', async () => {
      const mockAdmin = {
        id: 'admin-123',
        email: 'admin@example.com',
        name: 'Admin',
        lastName: 'User',
        cpf: '12345678900',
        phone: '11999999999',
        role: 'president' as const,
        createdAt: new Date().toISOString()
      };

      const mockAuthToken = {
        id: 'token-123',
        userId: null,
        adminId: 'admin-123',
        token: '123456',
        type: 'login_code',
        expiresAt: new Date(Date.now() + 600000),
        used: false,
        createdAt: new Date()
      };

      const mockTokens = {
        accessToken: 'admin-access-token',
        refreshToken: 'admin-refresh-token'
      };

      vi.mocked(findAdminByEmail).mockResolvedValue(mockAdmin);
      vi.mocked(findValidToken).mockResolvedValue(mockAuthToken);
      vi.mocked(generateTokenPair).mockReturnValue(mockTokens);
      vi.mocked(markTokenAsUsed).mockResolvedValue();

      const result = await authenticate({
        email: 'admin@example.com',
        code: '123456'
      });

      expect(result.isRight()).toBe(true);
      if (result.isRight()) {
        expect(result.value).toEqual(mockTokens);
      }

      expect(markTokenAsUsed).toHaveBeenCalledWith('token-123');
      expect(generateTokenPair).toHaveBeenCalledWith({
        id: 'admin-123',
        email: 'admin@example.com',
        isAdmin: true
      });
    });
  });

  describe('User Authentication', () => {
    it('should successfully authenticate approved user', async () => {
      const mockApprovedUser = {
        ...mockUser,
        status: 'approved'
      };

      const mockAuthToken = {
        id: 'token-123',
        userId: 'user-123',
        adminId: null,
        token: '123456',
        type: 'login_code',
        expiresAt: new Date(Date.now() + 600000),
        used: false,
        createdAt: new Date()
      };

      const mockTokens = {
        accessToken: 'user-access-token',
        refreshToken: 'user-refresh-token'
      };

      vi.mocked(findAdminByEmail).mockResolvedValue(null);
      vi.mocked(findUserByEmail).mockResolvedValue(mockApprovedUser);
      vi.mocked(findValidToken).mockResolvedValue(mockAuthToken);
      vi.mocked(generateTokenPair).mockReturnValue(mockTokens);
      vi.mocked(markTokenAsUsed).mockResolvedValue();

      const result = await authenticate({
        email: 'user@example.com',
        code: '123456'
      });

      expect(result.isRight()).toBe(true);
      if (result.isRight()) {
        expect(result.value).toEqual(mockTokens);
      }

      expect(markTokenAsUsed).toHaveBeenCalledWith('token-123');
      expect(generateTokenPair).toHaveBeenCalledWith({
        id: 'user-123',
        email: 'user@example.com'
      });
    });
  });

  describe('Token Marking', () => {
    it('should mark token as used after successful authentication', async () => {
      const mockApprovedUser = {
        ...mockUser,
        status: 'approved'
      };

      const mockAuthToken = {
        id: 'token-123',
        userId: 'user-123',
        adminId: null,
        token: '123456',
        type: 'login_code',
        expiresAt: new Date(Date.now() + 600000),
        used: false,
        createdAt: new Date()
      };

      vi.mocked(findAdminByEmail).mockResolvedValue(null);
      vi.mocked(findUserByEmail).mockResolvedValue(mockApprovedUser);
      vi.mocked(findValidToken).mockResolvedValue(mockAuthToken);
      vi.mocked(generateTokenPair).mockReturnValue({
        accessToken: 'token',
        refreshToken: 'refresh'
      });
      vi.mocked(markTokenAsUsed).mockResolvedValue();

      await authenticate({
        email: 'user@example.com',
        code: '123456'
      });

      expect(markTokenAsUsed).toHaveBeenCalledTimes(1);
      expect(markTokenAsUsed).toHaveBeenCalledWith('token-123');
    });
  });
});
