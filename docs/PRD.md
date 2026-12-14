# Kentouryukai Pass — Produto e regras de negócio

> Documento vivo. Mudança em valor, prazo ou regra de faixa deve ser refletida aqui **no mesmo PR**
> que altera o código.

## Problema

A filiação de praticantes de karatê da Kentouryukai (filiada à federação IFK) era controlada manualmente: ficha em papel, conferência
pelo sensei responsável e cobrança da anuidade por fora. Isso gerava cadastro inconsistente,
dificuldade de saber quem está em dia e nenhum registro digital verificável em evento ou exame de faixa.

## Solução

Carteirinha digital com cadastro online, aprovação por administrador e pagamento da anuidade
integrado, entregue via **site mobile-first** para funcionar em qualquer dispositivo (iOS, Android
e desktop) sem depender de publicação em lojas de aplicativos. O praticante se cadastra pelo site,
preenche o perfil, é aprovado por um administrador e paga a anuidade — recebendo um `cardId` que
identifica sua carteirinha do ano.

## Personas

| Persona | Quem é | O que precisa |
| --- | --- | --- |
| **Praticante** | Aluno de karatê filiado à Kentouryukai | Se cadastrar, enviar foto, pagar a anuidade e ter a carteirinha válida |
| **Admin** | Presidente Jeovaldo Pereira Barreto e quem ele designar | Ver e decidir todos os cadastros, cadastrar dojos e senseis, cancelar carteirinhas |
| **Sensei** | Responsável por um ou mais dojos | Conferir e aprovar/recusar os alunos dos próprios dojos |

## Jornada do praticante

1. **Cadastro** — informa nome, sobrenome e e-mail. Entra com status `pending`.
2. **Login** — pede um código de 6 dígitos por e-mail e autentica com ele. Não existe senha.
3. **Perfil** — completa data de nascimento, CPF, telefone, cidade, dojo, faixa e sensei.
   Neste momento o sistema gera o `cardId`.
4. **Foto** — recebe uma URL pré-assinada e envia a foto direto para o S3.
   **Documento** — envia também a foto de um documento com CPF (RG ou CNH), obrigatória para
   todos, para o admin conferir nome e CPF. Fica em bucket privado e é apagada após a análise.
5. **Espera aprovação** — recebe o e-mail "Cadastro enviado para análise"; o sensei do dojo (ou
   um admin) revisa e aprova ou rejeita.
6. **Pagamento** — ao ser aprovado recebe o e-mail "Cadastro aprovado: pague a anuidade", com
   botão para a carteirinha no site; entra com o código, gera o checkout do Mercado Pago e paga.
   O e-mail leva ao site (e não direto ao checkout) para o valor ser calculado na hora do
   pagamento (o desconto depende da data) e o pagamento ficar ligado à conta logada.
7. **Carteirinha ativa** — com pagamento aprovado, `paymentDetails.alreadyPaid` vira `true` e a
   carteirinha vale por 12 meses. No site o praticante vê **só a frente**; o botão de download
   gera um PDF com **frente e verso** (o verso traz o código e o QR Code de validação).
8. **Validação** — qualquer pessoa (organizador de evento, banca de exame) lê o QR Code do verso
   e abre `/validar/<cardId>`, que mostra a frente da carteirinha e se ela é válida.

## Regras de negócio

### Status do usuário

| Status | Significado | Consequência |
| --- | --- | --- |
| `pending` | Cadastro aguardando revisão | Não pode pagar a anuidade (403); não consegue renovar token |
| `approved` | Aprovado pelo administrador | Pode pagar e usar a carteirinha |
| `rejected` | Recusado | Bloqueado para pagamento e renovação de token; vê o motivo e pode corrigir e reenviar |
| `revoked` | Carteirinha cancelada pela federação | Carteirinha inválida (inclusive no QR Code); não pode pagar; vê o motivo |

### Dojos e permissões dos admins

- O praticante escolhe o **dojo** numa lista cadastrada pelo admin. A matriz é a
  **Puro Impacto** (São Paulo/SP).
- Existem só dois papéis: **Admin** e **Sensei** (o antigo "presidente" virou admin).
- **Admin** (presidente Jeovaldo Pereira Barreto e quem mais ele designar): vê e decide todos os
  praticantes, cadastra dojos e senseis, define os senseis responsáveis de cada dojo (um dojo
  pode ter vários senseis, e um sensei pode cuidar de vários dojos) e é o único que
  cancela/reativa carteirinha.
- **Sensei**: vê e aprova/recusa só os alunos dos dojos em que é responsável. Não decide
  **faixa preta** nem o próprio cadastro: esses ficam com o admin. É cadastrado pelo admin
  com nome, e-mail, **CPF e telefone** (obrigatórios no cadastro novo).
- Só senseis são vinculados a dojos (o admin já vê todos). Dojo sem sensei aparece como
  "Cuidado pelo presidente Jeovaldo Pereira Barreto" e os alunos ficam com os admins.
- Aluno que troca de dojo volta para análise, agora do sensei do dojo novo.
- **Remoção de dados (LGPD):** só o admin (presidente) remove um praticante ou um sensei. É **irreversível**:
  apaga CPF, telefone, e-mail, foto e documento (inclusive no S3). O aluno vira "Removido" e mantém só o
  `cardId`, o dojo/faixa e o registro de pagamento (obrigação contábil); o QR Code antigo passa a mostrar
  "cancelada" sem dados pessoais. O sensei mantém o **nome**, para o "Analisado por X" dos cadastros que
  decidiu. Pedido de remoção feito pelo próprio aluno (botão no perfil) ficou para uma etapa futura.
- O dojo tem **endereço completo** (CEP, rua, número, complemento, bairro, cidade/UF). No perfil
  o aluno vê, por padrão, os dojos da cidade que informou e pode marcar "meu dojo fica em outra
  cidade ou estado" para ver todos (se a cidade dele não tem dojo, a lista já vem completa).
- O admin pode **apagar** um dojo (exclusão lógica): ele some das listas, mas os alunos mantêm o
  nome impresso e precisam escolher outro dojo ao salvar o perfil. A matriz não pode ser apagada.
- **Graduação:** o aluno escolhe no primeiro cadastro (e corrige enquanto não foi aprovado). Depois
  da primeira aprovação ele não muda mais a faixa (define a anuidade e sai na carteirinha).
- O admin filtra por dojo, faixa, situação da carteirinha (válida, vencida, sem pagamento)
  e vê quem aprovou cada cadastro.

Todo usuário nasce `pending`. A decisão é de um **admin** (admin ou sensei do dojo):

- **Aprovar** exige perfil completo (nascimento, CPF, dojo, graduação, Sensei e foto) e o
  documento com CPF (RG/CNH), e só vale para cadastros `pending`. Ao aprovar, o documento é
  apagado e fica registrado só que foi conferido (`documentVerifiedAt`); depois disso só é
  pedido de novo se o CPF mudar. O CPF precisa ter dígitos verificadores válidos.
- **Recusar** exige um motivo (`photo`, `document`, `data_mismatch`, `rank_mismatch`, `not_recognized`,
  `other`) e, para `other`, uma observação. O praticante vê motivo e observação na tela.
  Recusa por `document` apaga o documento e o praticante precisa enviar outro.
- Fica registrado quem decidiu (`reviewedBy`) e quando (`reviewedAt`).
- **Reenvio:** um recusado que salva o perfil volta para `pending` com `resubmittedAt`; o admin
  vê "Reenviado após recusa" com o motivo anterior.
- **Alteração após aprovação:** mudar dado impresso (nascimento, CPF, dojo, graduação, Sensei
  ou foto) devolve o cadastro para `pending`; telefone e cidade não.
- **Cancelamento:** o admin pode cancelar a carteirinha de um aprovado (motivo obrigatório,
  mín. 10 caracteres) e reativá-la depois. O pagamento não é alterado.

### Autenticação

- Login sem senha: código numérico de 6 dígitos enviado por e-mail.
- O código expira em **10 minutos**.
- Ao pedir um novo código, os anteriores do mesmo usuário são invalidados.
- **Rate limit:** a partir de 2 códigos gerados no último minuto, a API responde `429` com
  `lastTokenTime` e `retryAfter` (último envio + 1 minuto).
- Admins e senseis ficam em tabela separada (`admins`, coluna `role`) e recebem `isAdmin: true`
  no token; o papel e os dojos são lidos do banco a cada requisição.

### Faixas (karatê)

Faixas aceitas, normalizadas sem o prefixo "Faixa" e com inicial maiúscula, na ordem de
graduação do Kyokushin (da iniciante à mais alta):

`Branca`, `Laranja`, `Azul`, `Amarela`, `Verde`, `Marrom`, `Preta`

Não existe faixa Vermelha. O kyu/dan exato ainda não é registrado, só a cor.

Para efeito de cobrança existem duas categorias:

- `black` — faixa **Preta**
- `colored` — todas as demais

### Anuidade

Valores em BRL, configuráveis por variável de ambiente da Lambda
(`src/shared/lib/config/pricing.ts`). Padrões, usados quando a variável falta ou é inválida:

| Categoria | Com desconto | Sem desconto |
| --- | --- | --- |
| Faixa Preta (`black`) | **R$ 85** (`PRICE_BLACK_DISCOUNT`) | **R$ 105** (`PRICE_BLACK`) |
| Demais faixas (`colored`) | **R$ 55** (`PRICE_COLORED_DISCOUNT`) | **R$ 85** (`PRICE_COLORED`) |

- O desconto vale até o fim do dia **`DISCOUNT_DEADLINE`** (formato `MM-DD`, padrão `03-08`)
  do ano corrente, 23:59:59 UTC. O ano é o da data do pagamento.
- Mudar valor: editar o `.env` e fazer deploy (o deploy sobrescreve mudanças feitas direto no
  console da Lambda). O texto "até 8 de março" da tela de pagamento do site é fixo.
- Usuário sem faixa registrada é cobrado como `colored`.
- Pagamento processado pelo Mercado Pago Checkout Pro.
- O webhook é idempotente: reentrega do mesmo `paymentId` com o mesmo status não reprocessa.

### Validade

- A carteirinha vale **12 meses a partir da aprovação do pagamento** (`paymentDetails.paidAt`),
  gravados em `paymentDetails.validUntil` e exibidos como `MM/AAAA`.
- Pagamentos aprovados antes dessa regra usam `paymentDetails.updatedAt` como data de pagamento.
- Válida = usuário `approved` **e** anuidade paga **e** `validUntil` no futuro
  (`getCardValidity`, em `src/shared/utils/getCardValidity.ts`).
- Pagar de novo (renovação) recomeça a contagem de 12 meses a partir do novo pagamento.

### Carteirinha (`cardId`)

Formato: `KTY-<ano>-<uuid>` — por exemplo `KTY-2026-9f1c…`.
Gerado na **primeira** vez que o perfil é salvo e mantido depois disso: ele está impresso no QR
Code do verso. Também é a chave de idempotência do checkout. Único no banco
(`users_card_id_idx`). O campo "Nº registro" da frente mostra a forma curta
`KTY-<ano>-<8 primeiros hex>`.

### Validação pública

- `GET /api/v1/cards/validate?cardId=…` e a página `/validar/:cardId` do site não exigem login.
- Mostram só o que está impresso na frente: nome, foto, cidade, dojo, faixa, sensei e validade.
  **CPF e data de nascimento ficam mascarados** (LGPD); e-mail, telefone e pagamento nunca saem.
- Resultado: "Carteirinha válida até MM/AAAA" ou "inválida" com o motivo (vencida, não paga,
  cadastro não aprovado), além da data e hora da consulta.

### Aprovação

- Só admin ou sensei (com as travas acima) aprova ou rejeita.
- A tela de pendentes lista do mais antigo para o mais novo, com filtro por dojo e por faixa
  (ex.: só brancas, só pretas), e avisa quando o cadastro precisa de outro admin (faixa preta
  ou o próprio sensei).
- A decisão é binária: `approved` ou `rejected`. Guarda-se só a última decisão (quem e quando),
  não um histórico completo.

## Fora de escopo hoje

- Aplicativos nativos para App Store e Play Store (a prioridade é o site mobile-first).
- Renovação automática de anuidade de um ano para o outro.
- Emissão da carteirinha pela API — o site (`kentouryukaipass-web`) renderiza a frente na tela e gera o PDF
  frente e verso no navegador.
- Histórico de graduações e exames de faixa.
- Notificação de vencimento.
- Cadastrar outro **admin** pelo site (o site só cadastra senseis; admin novo é inserido direto
  no banco).
- Painel de relatórios ou exportação.

## Métricas que importam

- Taxa de conclusão: cadastros criados → perfis completos → pagamentos aprovados.
- Tempo médio entre cadastro e aprovação pelo administrador.
- Proporção de pagamentos feitos dentro do prazo de desconto.
- Taxa de erro do webhook do Mercado Pago.

Nada disso é instrumentado ainda — hoje só existe log estruturado em CloudWatch.
