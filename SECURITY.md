# Política de segurança

## Reportando uma vulnerabilidade

**Não abra issue pública para falha de segurança.**

Use o [Security Advisory privado do GitHub](https://github.com/AxisByteForge/kentouryukaipass-api/security/advisories/new)
ou procure os mantenedores em canal privado.

Inclua: descrição, passos de reprodução, impacto e versão/commit afetado. Retornamos em até
5 dias úteis com uma avaliação inicial. Pedimos que a divulgação pública aguarde a correção.

## Escopo

Os dados tratados aqui são pessoais e sensíveis sob a LGPD: nome, CPF, data de nascimento,
telefone, e-mail, foto e dados de filiação. Tratamos com prioridade qualquer falha que permita:

- Autenticar-se como outra pessoa ou escalar para administrador.
- Ler ou alterar dados de outro usuário.
- Manipular status de pagamento ou aprovação sem autorização.
- Injeção de SQL, exposição de segredo ou leitura de variável de ambiente.

Fora de escopo: ataque de negação de serviço por volume, engenharia social, falha em serviço de
terceiros (Mercado Pago, Resend, AWS) e relatório gerado só por scanner automático, sem impacto
demonstrado.

## Limitações conhecidas

Falhas já mapeadas internamente e registradas em [`docs/TASKS.md`](docs/TASKS.md) — reportá-las
de novo não é necessário, mas análise mais profunda é bem-vinda:

- Rate limit de envio de código não cobre admins e senseis.
- Não há revogação de token já emitido (o papel e os dojos, porém, são relidos do banco a cada
  requisição de admin).
- Códigos de login fixos de teste ainda ativos durante a fase de testes (desligar antes do lançamento).
- A rota pública `GET /cards/validate` não tem rate limit próprio (o `cardId` tem 122 bits aleatórios).

## Práticas do projeto

- Senha não existe no sistema: autenticação é por código de uso único com validade de 10 minutos.
- JWT assinado em RS256, com chave privada apenas no ambiente de execução.
- Segredos de produção no SSM Parameter Store (SecureString); `.env` é git-ignored e nunca deve
  ser commitado. Role IAM da Lambda com o mínimo necessário.
- Webhook do Mercado Pago com validação de `x-signature` (HMAC-SHA256, falha fechada).
- Código de login vinculado ao usuário que o pediu.
- Documento de identidade (RG/CNH) em bucket privado, visto pelo admin por link de 15 min e
  apagado após a análise.
- Sensei só acessa alunos dos próprios dojos; erro 500 não expõe mensagem interna.
- Logs passam por `src/shared/utils/logger.ts`, que redige campos sensíveis. Ao adicionar campo
  sensível novo, inclua a chave em `SENSITIVE_KEYS`.
- Nenhum dado de cartão trafega pela API — o pagamento acontece no domínio do Mercado Pago.
- Upload de foto por URL pré-assinada com validade de 1 hora, restrita a `image/jpeg`.

## Se um segredo vazar

1. Rotacione a credencial no provedor imediatamente (AWS, Mercado Pago, Resend, banco).
2. Atualize o parâmetro no SSM (`npm run secrets:push -- <NOME>`) e reinicie a Lambda
   (`npm run secrets:reload`).
3. Reescrever o histórico do Git **não** basta: considere o segredo comprometido de forma permanente.
4. Havendo indício de acesso a dado pessoal, acione o responsável pela federação — a LGPD prevê
   comunicação à ANPD e aos titulares em caso de incidente com risco relevante.
