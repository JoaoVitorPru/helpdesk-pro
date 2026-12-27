# ADR 0004 — Sem backend próprio (e o desenho de quando houver)

**Contexto.** O projeto roda sem custo: GitHub Pages + plano gratuito do
Supabase. Um servidor próprio (API, worker, cron) custaria hospedagem e
operação. Mas algumas regras hoje rodam no navegador de quem está
logado: motor de regras de automação, aprovação de catálogo,
distribuição automática, lembretes de SLA e o reflexo de problema ITIL.

**Decisão.** Regras são funções puras em `src/lib/` (sem React, sem
banco), executadas no navegador e rotuladas como tal onde importa. O
desenho de servidor, sem simular que existe, é:

- **Edge Function + Database Webhook** em `chamados`/`comentarios` para
  regras por evento e aprovação: a função importa o mesmo núcleo puro
  (`regras.ts`, `aprovacoes.ts`), valida o evento e grava com
  `service_role` guardada como segredo da função.
- **pg_cron** (ou cron da Edge Function) para regras por tempo,
  lembrete de aguardando e auto-fechamento: varre por `atualizado_em`
  com a mesma marca de idempotência do histórico.
- **E-mail de entrada/saída**: provedor (Postmark/Mailgun/SendGrid
  Inbound) → Edge Function que valida a assinatura, casa `[CH-xxxx]` no
  assunto (`codigoNoAssunto` em `src/lib/email.ts`) e insere chamado ou
  comentário; saída por Database Webhook em `comentarios`.
- **Presença entre aparelhos**: Supabase Realtime Presence (hoje a
  colisão é só entre abas do mesmo navegador, rotulado na tela).

**Custo aceito.** Sem ninguém logado, regra por tempo não dispara e
aprovação pode ser pulada chamando a API direto (ADR 0002). É a troca
consciente por custo zero; nenhum desses itens é simulado como se
rodasse no servidor.

**Mudaria se** houvesse um cliente real pagando: o primeiro passo é a
Edge Function de regras/aprovação, porque o núcleo já é portável.
