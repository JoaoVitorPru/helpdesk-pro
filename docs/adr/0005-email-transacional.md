# ADR 0005 — E-mail transacional pelo Supabase Auth, sem domínio próprio

**Contexto.** Confirmação, convite e recuperação de senha saem pelo
Supabase Auth. Sem domínio próprio verificado (SPF/DKIM/DMARC + SMTP), o
remetente de teste só entrega para o e-mail do dono do projeto — ou
seja, para terceiros o e-mail de confirmação não sai de verdade hoje.

**Decisão.** Templates próprios em português
(`supabase/email-templates/`), link para rota do app com `token_hash` que
só conclui no clique (`verifyOtp`) — scanner de e-mail que pré-abre o
link não consome a confirmação —, validade única de 24 h declarada no
app e nos templates, e texto honesto sobre o canal de resposta. Nenhum
e-mail é enviado pelo app fora do Auth: resposta "como e-mail" no
chamado é prévia + registro simulado, rotulado nos dois modos.

**Custo aceito / decisão pendente do dono.** Ligar de verdade pede
domínio próprio + SMTP (custo e decisão, documentados no README em
"Próximos passos"). Até lá, conta nova de terceiro depende de confirmação
manual no painel — limitação declarada, não escondida.

**Mudaria se** o domínio for comprado: configurar SMTP no painel,
SPF/DKIM/DMARC no DNS, desligar tracking de abertura/clique (reescreve
link e pode consumir o token) e testar entrega para fora.
