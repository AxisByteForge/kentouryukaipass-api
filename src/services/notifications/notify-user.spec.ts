import { describe, it, expect, vi, beforeEach } from 'vitest';
import { notifyApproved, notifySentToReview } from './notify-user';
import {
  approvedHtml,
  sendApprovedEmail,
  sendSentToReviewEmail,
  sentToReviewHtml
} from '@/infra/mail/resend.service';

vi.mock('@/infra/mail/resend.service', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@/infra/mail/resend.service')>();
  return {
    ...original,
    sendApprovedEmail: vi.fn().mockResolvedValue('email-id'),
    sendSentToReviewEmail: vi.fn().mockResolvedValue('email-id')
  };
});

const user = { id: 'user-1', email: 'aluno@example.com', name: 'Ana' };

describe('notify-user', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sends the sent-to-review e-mail', async () => {
    await notifySentToReview(user);
    expect(sendSentToReviewEmail).toHaveBeenCalledWith(
      'aluno@example.com',
      'Ana'
    );
  });

  it('sends the approved e-mail', async () => {
    await notifyApproved(user);
    expect(sendApprovedEmail).toHaveBeenCalledWith('aluno@example.com', 'Ana');
  });

  it('never throws when the e-mail fails, and does not log the address', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(sendApprovedEmail).mockRejectedValueOnce(
      new Error('resend down')
    );

    await expect(notifyApproved(user)).resolves.toBeUndefined();

    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain(
      'aluno@example.com'
    );
    errorLog.mockRestore();
  });

  it('skips users without e-mail or anonymized (removed)', async () => {
    await notifySentToReview({ id: 'user-1', email: '' });
    await notifyApproved({
      id: 'user-1',
      email: 'removido-user-1@removido.invalid'
    });
    expect(sendSentToReviewEmail).not.toHaveBeenCalled();
    expect(sendApprovedEmail).not.toHaveBeenCalled();
  });
});

describe('e-mail templates', () => {
  it('escapes the name and links to the card page', () => {
    const html = approvedHtml('<b>Ana</b>');
    expect(html).toContain('Olá, &lt;b&gt;Ana&lt;/b&gt;!');
    expect(html).not.toContain('<b>Ana</b>');
    expect(html).toMatch(/href="https:\/\/[^"]+\/carteirinha"/);
    expect(html).toContain('Pagar a anuidade');
  });

  it('falls back to a plain greeting without a name', () => {
    expect(sentToReviewHtml()).toContain('Olá!');
    expect(sentToReviewHtml()).toContain('análise');
  });
});
