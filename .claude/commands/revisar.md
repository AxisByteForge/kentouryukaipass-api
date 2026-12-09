---
description: Revisa o diff atual contra as convenções e armadilhas deste repositório
---

Revise as mudanças pendentes (`git diff` e `git diff --staged`; se não houver nada, compare
`develop` com `main`). Foco em $ARGUMENTS se algo foi especificado.

Verifique, nesta ordem de prioridade:

**Correção**
- Service retorna `Either` em vez de lançar exceção para erro de negócio?
- Todo caminho de erro tem `statusCode` coerente com a tabela de `docs/CONVENTIONS.md`?
- Rota nova foi registrada em `src/index.ts`?
- Input validado com Zod no handler (não no service)?
- Rota autenticada chama `verifyToken` antes de qualquer outra coisa? Rota de admin checa `isAdmin`
  e respeita o escopo do sensei (dojos dele, sem faixa preta, sem o próprio cadastro)?

**Segurança**
- Algum segredo, token, chave ou dado pessoal real no diff?
- Dado sensível novo que precise entrar em `SENSITIVE_KEYS` do logger?
- Variável de ambiente nova foi adicionada ao `environment` do CDK (ou `iac/secrets.ts`, se
  segredo) **e** ao `.env.example`?
- Erro 500 ou resposta pública expõe mensagem interna ou dado pessoal?
- Mudança em autenticação ou pagamento: analise com rigor extra e cite as dívidas já conhecidas
  em `docs/TASKS.md` se forem relevantes ao que mudou.

**Consistência**
- Imports usam o alias `@/`?
- Teste `.spec.ts` acompanha o service novo ou alterado?
- Mudança de schema Drizzle tem migration commitada?
- Documentação que descreve o comportamento alterado foi atualizada no mesmo diff
  (`docs/API.md` para endpoint, `docs/PRD.md` para regra de negócio)?

Relate por severidade, com `arquivo:linha`. Aponte o que está errado e por quê — não reescreva o
código a menos que eu peça. Se o diff estiver correto, diga isso sem inventar ressalvas.
