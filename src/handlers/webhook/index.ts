import { APIGatewayProxyEvent } from 'aws-lambda';
import {
  getPayment,
  PaymentNotFoundError
} from '@/infra/mercado-pago/mercado-pago.service';
import { payCard } from '@/services/pay-card/pay-card.service';
import { verifyMercadoPagoSignature } from '@/shared/utils/verifyMercadoPagoSignature';

function extractPaymentId(
  event: APIGatewayProxyEvent,
  body: any
): string | null {
  if (body?.data?.id) return body.data.id as string;
  if (event.queryStringParameters?.id) return event.queryStringParameters.id;
  if (event.queryStringParameters?.['data.id']) {
    return event.queryStringParameters['data.id'];
  }
  return null;
}

const header = (event: APIGatewayProxyEvent, name: string) => {
  const headers = event.headers ?? {};
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name);
  return key ? headers[key] : undefined;
};

async function mercadoPagoWebhook(event: APIGatewayProxyEvent) {
  try {
    const body = event.body ? JSON.parse(event.body) : {};

    // Formato antigo (IPN: { topic, resource } ou ?topic=&id=). Por causa do
    // notification_url da preferência, o MP manda cada aviso nos dois
    // formatos; o IPN não traz assinatura válida. Confirma com 200 sem
    // processar nada — o aviso no formato novo (assinado) faz o trabalho.
    const topic = body?.topic ?? event.queryStringParameters?.topic;
    if (topic && !body?.type) {
      return {
        statusCode: 200,
        body: JSON.stringify({ message: 'IPN notification ignored.' })
      };
    }

    // Assinatura do Mercado Pago: o data.id do manifesto é o da URL da
    // notificação (?data.id=...); body.data.id só como fallback.
    const signature = verifyMercadoPagoSignature({
      xSignature: header(event, 'x-signature'),
      xRequestId: header(event, 'x-request-id'),
      dataId:
        event.queryStringParameters?.['data.id'] ??
        (body?.data?.id != null ? String(body.data.id) : undefined),
      secret: process.env.MERCADO_PAGO_WEBHOOK_SECRET
    });

    if (!signature.valid) {
      console.warn('[webhook] assinatura recusada', {
        reason: signature.reason
      });
      return {
        statusCode: signature.reason === 'missing_secret' ? 500 : 401,
        body: JSON.stringify({ message: 'Invalid signature' })
      };
    }

    const paymentId = extractPaymentId(event, body);

    if (!paymentId) {
      return {
        statusCode: 400,
        body: JSON.stringify({
          message: 'Payment identifier not provided.'
        })
      };
    }

    // Resposta não-2xx faz o Mercado Pago reenviar a notificação por dias.
    // Pagamento inexistente (ex.: o id fictício do botão "testar URL" do
    // painel) ou sem usuário nosso (outra venda na mesma conta) não vai
    // mudar com reenvio: confirma com 200 e ignora.
    let payment: Awaited<ReturnType<typeof getPayment>>;
    try {
      payment = await getPayment(paymentId);
    } catch (error) {
      if (error instanceof PaymentNotFoundError) {
        console.warn('[webhook] pagamento não encontrado, ignorado', {
          paymentId
        });
        return {
          statusCode: 200,
          body: JSON.stringify({ message: 'Payment not found; ignored.' })
        };
      }
      throw error;
    }

    if (!payment.userId) {
      console.warn('[webhook] pagamento sem usuário do sistema, ignorado', {
        paymentId
      });
      return {
        statusCode: 200,
        body: JSON.stringify({
          message: 'Payment without associated user; ignored.'
        })
      };
    }

    const result = await payCard({
      userId: payment.userId,
      action: 'complete-payment',
      paymentStatus: payment.status,
      paymentId
    });

    if (result.isLeft()) {
      const { reason, statusCode } = result.value;
      return {
        statusCode,
        body: JSON.stringify({ message: reason })
      };
    }

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: 'Payment synchronized successfully.',
        result: result.value
      })
    };
  } catch (error) {
    return {
      statusCode: 500,
      body: JSON.stringify({
        message:
          error instanceof Error
            ? error.message
            : 'Internal error processing Mercado Pago webhook.'
      })
    };
  }
}

export { mercadoPagoWebhook };
