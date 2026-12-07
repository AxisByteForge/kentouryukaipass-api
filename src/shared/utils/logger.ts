type LoggerEvent =
  | {
      body?: string | null;
      path?: string;
      httpMethod?: string;
    }
  | undefined;

type LoggerResponse = Record<string, unknown>;

type LoggerPayload = {
  request: {
    body: unknown;
    path: string | null;
    method: string | null;
  };
  response: LoggerResponse;
  error?: unknown;
};

// Nunca vão para o log: credenciais (código de login, tokens, URL assinada)
// e dados pessoais do praticante.
const SENSITIVE_KEYS = new Set([
  'password',
  'newPassword',
  'oldPassword',
  'confirmPassword',
  'code',
  'accessToken',
  'refreshToken',
  'uploadUrl',
  'documentUrl',
  'documentKey',
  'email',
  'cpf',
  'phone',
  'birthDate'
]);

const sanitizePayload = (payload: unknown): unknown => {
  if (payload === null || typeof payload !== 'object') {
    return payload;
  }

  if (Array.isArray(payload)) {
    return payload.map(sanitizePayload);
  }

  return Object.entries(payload).reduce<Record<string, unknown>>(
    (acc, [key, value]) => {
      if (SENSITIVE_KEYS.has(key)) {
        acc[key] = '[REDACTED]';
        return acc;
      }

      acc[key] = sanitizePayload(value);
      return acc;
    },
    {}
  );
};

const parseJson = (value: string): unknown => {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

// O corpo da resposta é uma string JSON (ex.: tokens do login): abre,
// limpa e loga o objeto
const sanitizeResponse = (response: LoggerResponse): LoggerResponse => {
  if (typeof response?.body !== 'string') {
    return sanitizePayload(response) as LoggerResponse;
  }
  return {
    ...response,
    body: sanitizePayload(parseJson(response.body))
  };
};

const logger = (
  event: LoggerEvent,
  response: LoggerResponse,
  error?: unknown
): void => {
  const parsedBody = event?.body ? parseJson(event.body) : undefined;

  const logObject: LoggerPayload = {
    request: {
      body: sanitizePayload(parsedBody),
      path: event?.path ?? null,
      method: event?.httpMethod ?? null
    },
    response: sanitizeResponse(response)
  };

  if (error instanceof Error) {
    logObject.error = {
      message: error.message,
      name: error.name,
      stack: error.stack
    };
  } else if (error !== undefined) {
    logObject.error = error;
  }

  console.log(JSON.stringify(logObject));
};

export { logger };
