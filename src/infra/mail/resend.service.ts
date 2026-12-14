import { Resend } from 'resend';

const getResendClient = (): Resend => {
  const apiKey = process.env.RESEND_API_KEY;

  return new Resend(apiKey);
};

// Logo servido pelo site (kentouryukaipass-web/public/email). PNG porque nem
// todo cliente de e-mail exibe webp/svg.
export const siteUrl = () =>
  (process.env.WEB_APP_URL || 'https://pass.kentouryukai.com.br').replace(
    /\/+$/,
    ''
  );

const SHIHAN = 'Shihan Jeovaldo Barreto';

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

interface EmailLayout {
  /** <title> do documento */
  title: string;
  /** Texto de prévia exibido na caixa de entrada */
  preheader: string;
  /** Conteúdo principal (HTML já escapado) */
  body: string;
}

// Layout em tabelas e estilos inline: é o que funciona em Gmail, Outlook e
// Apple Mail. Cores da marca: vermelho #d71920, preto #090909.
const emailLayout = ({
  title,
  preheader,
  body
}: EmailLayout) => `<!DOCTYPE html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light" />
    <title>${title}</title>
  </head>
  <body style="margin: 0; padding: 0; background-color: #f4f2f7;">
    <div style="display: none; max-height: 0; overflow: hidden; opacity: 0;">
      ${preheader}
    </div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f4f2f7;">
      <tr>
        <td align="center" style="padding: 32px 16px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 520px; background-color: #ffffff; border-radius: 16px; overflow: hidden; font-family: Arial, Helvetica, sans-serif; color: #171717;">
            <tr>
              <td style="height: 6px; background-color: #d71920; font-size: 0; line-height: 0;">&nbsp;</td>
            </tr>
            <tr>
              <td align="center" style="padding: 32px 32px 8px;">
                <img src="${siteUrl()}/email/logo-kentouryukai.png" width="96" height="96" alt="Kentouryukai Karate" style="display: block; width: 96px; height: 96px; border: 0;" />
                <p style="margin: 16px 0 0; font-size: 12px; letter-spacing: 3px; text-transform: uppercase; color: #8a8790;">Kentouryukai Karate</p>
                <h1 style="margin: 4px 0 0; font-size: 22px; font-weight: bold; color: #090909;">Kentouryukai <span style="color: #d71920;">Pass</span></h1>
              </td>
            </tr>
${body}
            <tr>
              <td style="padding: 0 32px 28px;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td style="border-left: 3px solid #d71920; padding: 2px 0 2px 12px; font-size: 14px; line-height: 1.5; color: #171717;">
                      <strong>Oss!</strong><br />
                      ${SHIHAN}<br />
                      <span style="color: #8a8790;">Kentouryukai Karate</span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding: 16px 32px 24px; border-top: 1px solid #ece9f0; font-size: 12px; line-height: 1.5; color: #9a97a0;">
                Kentouryukai Pass · carteirinha digital dos praticantes Kentouryukai<br />
                E-mail automático, não responda. <a href="${siteUrl()}" style="color: #d71920; text-decoration: none;">${siteUrl().replace(/^https?:\/\//, '')}</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

const paragraphs = (lines: string[]) => `            <tr>
              <td style="padding: 24px 32px 8px; font-size: 16px; line-height: 1.5;">
${lines.map((line, i) => `                <p style="margin: 0${i < lines.length - 1 ? ' 0 12px' : ''};">${line}</p>`).join('\n')}
              </td>
            </tr>`;

const button = (href: string, label: string) => `            <tr>
              <td align="center" style="padding: 20px 32px 28px;">
                <a href="${href}" style="display: inline-block; padding: 14px 28px; border-radius: 12px; background-color: #d71920; color: #ffffff; font-size: 16px; font-weight: bold; text-decoration: none;">${label}</a>
              </td>
            </tr>`;

const greeting = (name?: string) =>
  name?.trim() ? `Olá, ${escapeHtml(name.trim())}!` : 'Olá!';

const signatureText = ['Oss!', SHIHAN, 'Kentouryukai Karate'];

// ---------------------------------------------------------------- código

export const verificationCodeHtml = (code: string) =>
  emailLayout({
    title: 'Seu código de acesso',
    preheader: `Seu código de acesso é ${code}. Ele vale por 10 minutos.`,
    body: `${paragraphs(['Olá!', 'Use o código abaixo para entrar na sua carteirinha digital:'])}
            <tr>
              <td align="center" style="padding: 20px 32px;">
                <div style="display: inline-block; padding: 16px 28px; border-radius: 12px; background-color: #090909; color: #ffffff; font-family: 'Courier New', Courier, monospace; font-size: 34px; font-weight: bold; letter-spacing: 8px;">${code}</div>
                <p style="margin: 12px 0 0; font-size: 14px; color: #55525a;">O código vale por <strong>10 minutos</strong>.</p>
              </td>
            </tr>
            <tr>
              <td style="padding: 8px 32px 24px; font-size: 14px; line-height: 1.5; color: #6b6870;">
                Se você não pediu este código, ignore este e-mail. Sua conta continua segura.
              </td>
            </tr>`
  });

const verificationCodeText = (code: string) =>
  [
    'Kentouryukai Pass',
    '',
    'Olá!',
    '',
    `Seu código de acesso é: ${code}`,
    'O código vale por 10 minutos.',
    '',
    'Se você não pediu este código, ignore este e-mail.',
    '',
    ...signatureText,
    '',
    siteUrl()
  ].join('\n');

// ------------------------------------------------------ enviado p/ análise

export const sentToReviewHtml = (name?: string) =>
  emailLayout({
    title: 'Cadastro enviado para análise',
    preheader:
      'Recebemos seus dados. Avisaremos por e-mail assim que o cadastro for analisado.',
    body: `${paragraphs([
      greeting(name),
      'Recebemos o seu cadastro no <strong>Kentouryukai Pass</strong> e ele foi enviado para <strong>análise</strong>.',
      'O sensei do seu dojo (ou a federação) vai conferir seus dados, a foto e o documento. Assim que o cadastro for aprovado, você recebe outro e-mail para pagar a anuidade e ativar a carteirinha.',
      'Você pode acompanhar a situação a qualquer momento no site.'
    ])}
${button(`${siteUrl()}/carteirinha`, 'Acompanhar meu cadastro')}`
  });

const sentToReviewText = (name?: string) =>
  [
    'Kentouryukai Pass',
    '',
    name?.trim() ? `Olá, ${name.trim()}!` : 'Olá!',
    '',
    'Recebemos o seu cadastro e ele foi enviado para análise.',
    'O sensei do seu dojo (ou a federação) vai conferir seus dados, a foto e o documento.',
    'Assim que for aprovado, você recebe outro e-mail para pagar a anuidade e ativar a carteirinha.',
    '',
    `Acompanhe em: ${siteUrl()}/carteirinha`,
    '',
    ...signatureText
  ].join('\n');

// ------------------------------------------------------------- aprovado

export const approvedHtml = (name?: string) =>
  emailLayout({
    title: 'Cadastro aprovado',
    preheader:
      'Seu cadastro foi aprovado! Pague a anuidade para ativar a carteirinha.',
    body: `${paragraphs([
      greeting(name),
      'Boa notícia: o seu cadastro no <strong>Kentouryukai Pass</strong> foi <strong style="color: #1a7f37;">aprovado</strong>!',
      'Agora falta só pagar a anuidade para ativar a sua carteirinha digital. Entre no site com o seu e-mail, receba o código de acesso e clique em <strong>Pagar anuidade</strong> (Pix, cartão ou boleto, pelo Mercado Pago).',
      'Assim que o pagamento for confirmado, a carteirinha fica válida por 12 meses e você pode baixar o PDF.'
    ])}
${button(`${siteUrl()}/carteirinha`, 'Pagar a anuidade')}`
  });

const approvedText = (name?: string) =>
  [
    'Kentouryukai Pass',
    '',
    name?.trim() ? `Olá, ${name.trim()}!` : 'Olá!',
    '',
    'Seu cadastro foi aprovado!',
    'Agora falta só pagar a anuidade para ativar a carteirinha digital.',
    'Entre no site com o seu e-mail, receba o código de acesso e clique em "Pagar anuidade" (Pix, cartão ou boleto, pelo Mercado Pago).',
    '',
    `Pagar em: ${siteUrl()}/carteirinha`,
    '',
    'Com o pagamento confirmado, a carteirinha vale por 12 meses.',
    '',
    ...signatureText
  ].join('\n');

// ---------------------------------------------------------------- envio

export const sendEmail = async (
  to: string,
  subject: string,
  htmlContent: string,
  textContent?: string
): Promise<string> => {
  const client = getResendClient();
  const fromEmail = process.env.RESEND_FROM_EMAIL ?? '';

  const { data, error } = await client.emails.send({
    from: fromEmail,
    to: [to],
    subject,
    html: htmlContent,
    ...(textContent ? { text: textContent } : {})
  });

  if (error) {
    throw new Error(`Send mail error: ${error.message}`);
  }

  return data?.id || '';
};

export const sendVerificationCode = async (
  to: string,
  code: string
): Promise<string> =>
  sendEmail(
    to,
    'Seu código de acesso - Kentouryukai Pass',
    verificationCodeHtml(code),
    verificationCodeText(code)
  );

export const sendSentToReviewEmail = async (
  to: string,
  name?: string
): Promise<string> =>
  sendEmail(
    to,
    'Cadastro enviado para análise - Kentouryukai Pass',
    sentToReviewHtml(name),
    sentToReviewText(name)
  );

export const sendApprovedEmail = async (
  to: string,
  name?: string
): Promise<string> =>
  sendEmail(
    to,
    'Cadastro aprovado: pague a anuidade - Kentouryukai Pass',
    approvedHtml(name),
    approvedText(name)
  );
