# Segurança — HelpDesk Pro

Última auditoria: **23/12/2026** (código, SQL, histórico do git, dependências
e o projeto Supabase publicado). Este arquivo registra o modelo de segurança,
o que foi encontrado e corrigido, e o que continua dependendo de quem
administra. Sem maquiagem: defeito conhecido fica escrito aqui.

## Modelo

- **Demonstração sem cadastro**: dados fictícios só no navegador
  (`localStorage`). Não há servidor nem dado real — "invadir" a demo é
  editar o próprio navegador.
- **Conta real (Supabase)**: a chave `anon` no build é pública por design —
  ela só identifica o projeto. Quem protege os dados é o **Row Level
  Security** no Postgres + Auth. A chave `service_role` nunca entra no
  código, no build nem no histórico do git (varredura feita na auditoria).
- **Papel**: conta nova nasce **solicitante**. Técnico só por promoção manual
  do administrador no banco:
  `update public.perfis set papel = 'tecnico' where id = '<uuid>';`
- **Anexos**: bucket privado, caminho com UUID imprevisível, leitura por URL
  assinada de 1 hora. Só PNG/JPG/GIF/WebP, até 5 MB (validado no app e no bucket).
- **Interface**: React escapa texto por padrão; não há
  `dangerouslySetInnerHTML`/`innerHTML`/`eval` no código. CSP sem script
  inline; CSV com proteção contra injeção de fórmula; importações (`.eml`,
  backup) com teto de tamanho e validação antes de aplicar.

## Achados da auditoria de 23/12/2026

| # | Severidade | Achado | Estado |
|---|-----------|--------|--------|
| 1 | Crítica | Cadastro permitia escolher papel "técnico" → qualquer pessoa lia/alterava todos os chamados da conta real | Corrigido no app e no SQL (`schema.sql` + `supabase/v8-seguranca.sql`); **falta executar a v8 no projeto publicado** |
| 2 | Crítica | Policies de leitura `using (true)` em chamados/comentários/histórico/anexos → qualquer conta logada lia tudo pela API, mesmo com a tela escondendo | Corrigido no SQL; **falta executar a v8** |
| 3 | Alta | Bucket de anexos público com caminho previsível (`uid/timestamp-nome`) | Corrigido: privado + UUID + URL assinada; a parte do bucket entra com a v8 |
| 4 | Média | Autor podia editar o próprio comentário via API (inclusive mover de chamado) | Policy removida na v8/`schema.sql` |
| 5 | Média | Perfis de todos legíveis por qualquer conta | Restrito na v8/`schema.sql` |
| 6 | Média | Sem CSP; script inline no `index.html` | Corrigido (CSP em meta + nginx; tema em arquivo externo) |
| 7 | Baixa | Anexo aceitava qualquer `image/*` (inclusive SVG) | Lista fechada PNG/JPG/GIF/WebP |
| 8 | Baixa | Restauração de backup sem teto de tamanho | Teto de 10 MB / 5.000 chamados |
| 9 | Baixa | Senha mínima de 6 caracteres | 8 na interface; reforçar também no painel do Supabase |

Verificado e **ok** na auditoria: nenhum segredo no histórico do git (só a
chave `anon`, pública); sem XSS por HTML cru; sessão do Supabase com refresh
automático; service worker não cacheia chamadas ao Supabase; artigos da base
são o único conteúdo legível sem login no projeto publicado (são o conteúdo
público da central de ajuda); chamados/comentários/perfis retornam 0 linhas
para acesso anônimo.

## O que ainda depende de quem administra (não é código)

1. **Executar `supabase/v8-seguranca.sql`** no SQL Editor do projeto
   publicado — sem isso, os achados 1–5 continuam valendo no banco real,
   mesmo com o app corrigido. Depois, revisar `perfis`: rebaixar qualquer
   conta técnica que não deveria ser técnica.
2. Painel do Supabase → Auth: manter confirmação de e-mail ligada, senha
   mínima ≥ 8, e avaliar rate limit/CAPTCHA se o cadastro abrir ao público.
3. Executar (opcional) `v4.sql`/`v6.sql`/`v7.sql` para os recursos das ondas
   morarem no banco; sem elas, cadastros ficam no navegador do técnico e as
   permissões finas por cargo valem só na interface.
4. Habilitar provedor SSO (Google/Microsoft) se for usar login corporativo.
5. Validar Realtime no navegador e revisar backups do plano Supabase.

## Resíduos conhecidos (aceitos e documentados)

- Qualquer conta logada que conheça o caminho exato de um anexo consegue
  assinar a URL dele — mitigado pelo UUID imprevisível; o desenho ideal
  (caminho por chamado + policy por dono) fica como evolução.
- Solicitante pode registrar linhas de histórico no próprio chamado pela API
  (a interface usa isso na abertura). Não afeta chamados de terceiros.
- Cargos finos (auditor, atendente etc.) são aplicados na interface e, com a
  `v7.sql`, parcialmente no banco; a matriz completa no servidor exigiria
  policies por permissão.
- GitHub Pages não permite cabeçalhos HTTP: a CSP vai em `<meta>` e
  `X-Frame-Options`/`frame-ancestors` só existem no deploy Docker/nginx.
- Sem MFA na conta real (o Supabase oferece TOTP; não foi ligado).

## Como reportar

Achou algo? Abra uma issue no repositório **sem** dados reais de terceiros,
ou fale direto com o mantenedor. Não teste contra contas/dados de outras
pessoas — a demonstração local existe para isso.
