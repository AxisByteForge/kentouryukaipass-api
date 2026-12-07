import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteStaleAuthTokens } from '@/infra/database/repository/authTokens/auth-tokens-db.service';
import {
  deleteAbandonedUsers,
  listDocumentKeys,
  listPhotoUrls
} from '@/infra/database/repository/user/user-db.service';
import { deleteObjects, listObjects } from '@/infra/storage/s3.service';
import { dailyCleanup, photoKeyFromUrl } from './daily-cleanup.service';

vi.mock('@/shared/lib/db', () => ({ db: {} }));
vi.mock('@/infra/database/repository/authTokens/auth-tokens-db.service');
vi.mock('@/infra/database/repository/user/user-db.service');
vi.mock('@/infra/storage/s3.service', () => ({
  listObjects: vi.fn(),
  deleteObjects: vi.fn()
}));

const BUCKET = 'fotos';
const NOW = new Date('2026-12-04T06:00:00Z');
const url = (key: string) => `https://${BUCKET}.s3.amazonaws.com/${key}`;
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

const run = async () => {
  const result = await dailyCleanup({ bucketName: BUCKET, now: NOW });
  if (result.isLeft()) throw new Error('unexpected left');
  return result.value;
};

describe('DailyCleanup Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(deleteStaleAuthTokens).mockResolvedValue(7);
    vi.mocked(deleteAbandonedUsers).mockResolvedValue(2);
    vi.mocked(listPhotoUrls).mockResolvedValue([url('users/a/atual.jpg')]);
    vi.mocked(listDocumentKeys).mockResolvedValue([]);
    vi.mocked(listObjects).mockResolvedValue([]);
    vi.mocked(deleteObjects).mockImplementation(
      async (_b, keys) => keys.length
    );
  });

  it('uses the agreed deadlines: 24h for codes, 30 days for abandoned accounts', async () => {
    const summary = await run();

    expect(deleteStaleAuthTokens).toHaveBeenCalledWith(24);
    expect(deleteAbandonedUsers).toHaveBeenCalledWith(30);
    expect(summary.authTokens).toEqual({ deleted: 7 });
    expect(summary.abandonedUsers).toEqual({ deleted: 2 });
  });

  it('deletes only photos nobody uses that are older than 24h', async () => {
    vi.mocked(listObjects).mockResolvedValue([
      { key: 'users/a/atual.jpg', lastModified: hoursAgo(500) },
      { key: 'users/a/antiga.jpg', lastModified: hoursAgo(48) },
      { key: 'users/b/abandonada.jpg', lastModified: hoursAgo(30) },
      { key: 'users/c/recem-enviada.jpg', lastModified: hoursAgo(2) }
    ]);

    const summary = await run();

    expect(listObjects).toHaveBeenCalledWith(BUCKET, 'users/');
    expect(deleteObjects).toHaveBeenCalledWith(BUCKET, [
      'users/a/antiga.jpg',
      'users/b/abandonada.jpg'
    ]);
    expect(summary.orphanPhotos).toEqual({ deleted: 2 });
  });

  it('never deletes photos when no photo is in use (safety lock)', async () => {
    vi.mocked(listPhotoUrls).mockResolvedValue([]);
    vi.mocked(listObjects).mockResolvedValue([
      { key: 'users/a/foto.jpg', lastModified: hoursAgo(500) }
    ]);

    const summary = await run();

    expect(deleteObjects).not.toHaveBeenCalled();
    expect(summary.orphanPhotos.deleted).toBe(0);
    expect(summary.orphanPhotos.skipped).toBeDefined();
  });

  it('skips photos when the bucket is not configured', async () => {
    const result = await dailyCleanup({ bucketName: '', now: NOW });

    expect(listObjects).not.toHaveBeenCalled();
    expect(result.isRight() && result.value.orphanPhotos.skipped).toBeTruthy();
  });

  it('keeps going when one step fails, reporting the error', async () => {
    vi.mocked(deleteStaleAuthTokens).mockRejectedValue(new Error('db fora'));
    vi.mocked(listObjects).mockResolvedValue([
      { key: 'users/a/antiga.jpg', lastModified: hoursAgo(48) }
    ]);

    const summary = await run();

    expect(summary.authTokens).toEqual({ deleted: 0, error: 'db fora' });
    expect(summary.abandonedUsers).toEqual({ deleted: 2 });
    expect(summary.orphanPhotos).toEqual({ deleted: 1 });
  });
});

describe('photoKeyFromUrl', () => {
  it('extracts the key of a photo in the bucket', () => {
    expect(photoKeyFromUrl(url('users/a/foto%20nova.jpg'), BUCKET)).toBe(
      'users/a/foto nova.jpg'
    );
  });

  it('ignores other hosts and invalid URLs', () => {
    expect(
      photoKeyFromUrl('https://outro.s3.amazonaws.com/users/a.jpg', BUCKET)
    ).toBeNull();
    expect(photoKeyFromUrl('não é url', BUCKET)).toBeNull();
  });

  it('apaga documentos sem dono com +24h, mesmo sem nenhum pendente no banco', async () => {
    vi.mocked(listDocumentKeys).mockResolvedValue([
      'documents/u1/pendente.jpg'
    ]);
    vi.mocked(listObjects).mockImplementation(async (bucket) =>
      bucket === 'docs'
        ? [
            { key: 'documents/u1/pendente.jpg', lastModified: hoursAgo(72) },
            { key: 'documents/u2/conferido.jpg', lastModified: hoursAgo(48) },
            { key: 'documents/u3/recem.jpg', lastModified: hoursAgo(2) }
          ]
        : []
    );

    const result = await dailyCleanup({
      bucketName: BUCKET,
      documentBucketName: 'docs',
      now: NOW
    });

    expect(deleteObjects).toHaveBeenCalledWith('docs', [
      'documents/u2/conferido.jpg'
    ]);
    if (result.isRight())
      expect(result.value.orphanDocuments).toEqual({ deleted: 1 });

    vi.mocked(listDocumentKeys).mockResolvedValue([]);
    vi.mocked(deleteObjects).mockClear();
    await dailyCleanup({
      bucketName: BUCKET,
      documentBucketName: 'docs',
      now: NOW
    });
    expect(deleteObjects).toHaveBeenCalledWith('docs', [
      'documents/u1/pendente.jpg',
      'documents/u2/conferido.jpg'
    ]);
  });
});
