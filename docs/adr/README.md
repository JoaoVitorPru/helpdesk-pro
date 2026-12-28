# Decisões de arquitetura (ADRs)

Registro curto das decisões grandes do HelpDesk Pro: o contexto, a
decisão, o que ela custa e o que faria mudar de ideia. É o material para
defender o projeto numa entrevista sem inventar na hora.

| ADR | Decisão |
| --- | --- |
| [0001](0001-demo-e-conta-real.md) | Demonstração local e conta real no mesmo app, sem fingir uma pela outra |
| [0002](0002-rls-como-fronteira.md) | RLS no Postgres é a fronteira de segurança; a tela só orienta |
| [0003](0003-outbox-e-mescla.md) | Outbox persistente + mescla de 3 vias para cadastros; trava otimista para chamado |
| [0004](0004-sem-backend-proprio.md) | Sem backend próprio: regras puras no navegador, caminho desenhado para Edge Function |
| [0005](0005-email-transacional.md) | E-mail transacional pelo Supabase Auth, sem domínio próprio por enquanto |
| [0006](0006-matriz-no-servidor.md) | Matriz de permissões consultada pelo servidor para apertar (nunca afrouxar) + chamado convertido nasce de quem pediu |
