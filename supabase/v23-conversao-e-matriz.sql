-- HelpDesk Pro — CHAMADO CONVERTIDO nasce de quem pediu + MATRIZ que o
-- servidor consulta para apertar (Onda 3 do sprint, 28/12/2026).
-- ORDEM: ... v21-performance-rls.sql → v22-anexos-pdf-log.sql →
-- v23-conversao-e-matriz.sql POR ÚLTIMO. Idempotente e transacional:
-- pode executar mais de uma vez. Reexecutar arquivo antigo depois deste
-- reabre furos (policy permissiva soma por OR): o último executado deve
-- ser sempre o mais novo.
--
-- Problema 1: chamado convertido de e-mail/chat na conta real nascia no
-- nome de quem converteu (a policy de criação exige
-- solicitante_id = auth.uid()), e quem pediu não via o chamado no
-- portal. Nasce aqui public.criar_chamado_convertido(...), RPC security
-- definer que:
--   * só aceita quem já podia converter: e-mail = admin/sênior/técnico
--     (email.gerenciar), chat = admin/sênior/técnico/atendente
--     (chat.atender) — piso fixo do servidor, igual ao da RLS atual;
--   * E exige a permissão na matriz editável (tenho_permissao): tirar a
--     permissão do cargo na tela passa a valer também no servidor;
--   * e-mail: procura quem pediu em auth.users + perfis ATIVO e com
--     e-mail CONFIRMADO (conta criada com e-mail alheio sem confirmar não
--     recebe chamado no nome dela); achou, o chamado nasce na conta da
--     pessoa (ela vê no portal, empresa e departamento vêm do perfil
--     dela); não achou, nasce no nome de quem converteu, como hoje, e
--     devolve vinculado=false para o app avisar sem fingir vínculo.
--     Resíduo aceito e declarado: quem gerencia a caixa descobre, ao
--     converter, se o remetente tem conta — é o que permite vincular, e
--     cada conversão é um chamado auditado, não uma consulta livre;
--   * chat: o dono é o visitante_id da conversa (conta autenticada que
--     abriu o chat), nunca o e-mail digitado nela — e-mail falso no chat
--     não injeta chamado no portal de terceiro; conversa sem conta
--     (central pública) nasce no nome de quem converteu, com aviso;
--   * é idempotente pelo id que o cliente reserva: repetir a mesma
--     conversão devolve o chamado já criado (ja_existia=true), nunca um
--     segundo igual;
--   * não afrouxa nada: nenhuma policy de chamados muda, o trigger
--     blindar_chamado_insert continua rodando no insert, e solicitante/
--     auditor continuam sem converter (nem para si, nem para outro).
-- Sem este arquivo, o app detecta a RPC ausente e converte do jeito
-- antigo, com o aviso de que ficou no nome de quem converteu.
--
-- Problema 2: a matriz de cargos (cargos_permissoes) era editável na
-- tela, mas o servidor decidia só pelo cargo fixo: retirar uma
-- permissão na tela escondia no app e continuava liberada pela API.
-- Nasce public.tenho_permissao(p): admin sempre pode; os demais só se a
-- matriz do cargo tiver a permissão (sem linha na matriz = não pode,
-- fecha em vez de abrir). A matriz padrão é semeada aqui (só onde ainda
-- não há linha — edição do admin nunca é sobrescrita), espelhando
-- CARGOS_PADRAO de src/lib/permissoes.ts.
-- Com ela, policies RESTRITIVAS (AS RESTRICTIVE = AND sobre as
-- permissivas atuais) amarram a ESCRITA das tabelas cuja permissão é
-- inequívoca e cujo padrão da matriz já bate com o piso atual:
-- caixa de e-mail, status, CMDB, campo, governança do assistente,
-- retenção, importação, contratos, automação, catálogo, integrações,
-- equipes e a própria matriz. Efeito honesto e só num sentido:
--   * retirar permissão na tela agora fecha também no servidor;
--   * conceder além do piso continua NÃO liberando (a policy permissiva
--     por cargo segue mandando) — a tela já trava essas caixas e avisa.
-- O que NÃO entra, de propósito: leitura (select) continua pelo piso de
-- cargo, e tabelas com dono próprio (chat do visitante, filtros, votos)
-- ou piso mais largo que o padrão da matriz (ativos, artigos, empresas,
-- registros de backup) ficam fora para não quebrar fluxo que hoje
-- funciona — o desenho completo está em docs/adr/0006.
--
-- Conferência rápida (opcional, no SQL Editor):
--   select cargo_id, cardinality(permissoes) from public.cargos_permissoes;
--   select proname from pg_proc where pronamespace = 'public'::regnamespace
--     and proname in ('tenho_permissao', 'criar_chamado_convertido');

begin;

-- ---------------------------------------------------------------------------
-- 1) Matriz padrão semeada (só onde não há linha; edição nunca sobrescrita)
-- ---------------------------------------------------------------------------
insert into public.cargos_permissoes (cargo_id, nome, descricao, papel, permissoes, sistema) values
  ('admin', 'Administrador', 'Acesso total: operação, cadastros, cargos, backup e plataforma.', 'tecnico',
   array['dashboard.ver','chamados.ver_todos','chamados.abrir','chamados.comentar','chamados.gerenciar','chat.atender','email.gerenciar','catalogo.gerenciar','conhecimento.gerenciar','ativos.gerenciar','automacao.gerenciar','itil.ver','itil.gerenciar','plantao.ver','plantao.gerenciar','aprovacoes.decidir','contratos.gerenciar','relatorios.ver','empresas.gerenciar','integracoes.gerenciar','auditoria.ver','cargos.ver','cargos.editar','backup.gerenciar','config.gerenciar','status.gerenciar','campo.gerenciar','cmdb.gerenciar','importacao.gerenciar','assistente.gerenciar','retencao.gerenciar'], true),
  ('tecnico_senior', 'Técnico sênior', 'Opera tudo e decide aprovações, ITIL e plantão; não edita cargos nem restaura backup.', 'tecnico',
   array['dashboard.ver','chamados.ver_todos','chamados.abrir','chamados.comentar','chamados.gerenciar','chat.atender','email.gerenciar','catalogo.gerenciar','conhecimento.gerenciar','ativos.gerenciar','automacao.gerenciar','itil.ver','itil.gerenciar','plantao.ver','plantao.gerenciar','aprovacoes.decidir','contratos.gerenciar','relatorios.ver','empresas.gerenciar','integracoes.gerenciar','auditoria.ver','cargos.ver','config.gerenciar','status.gerenciar','campo.gerenciar','cmdb.gerenciar','importacao.gerenciar','assistente.gerenciar','retencao.gerenciar'], false),
  ('tecnico', 'Técnico', 'Atende chamados, chat e e-mail, vê ITIL e plantão; cadastros só de leitura.', 'tecnico',
   array['dashboard.ver','chamados.ver_todos','chamados.abrir','chamados.comentar','chamados.gerenciar','chat.atender','email.gerenciar','conhecimento.gerenciar','itil.ver','plantao.ver','relatorios.ver','campo.gerenciar','cmdb.gerenciar'], false),
  ('atendente', 'Atendente (N1)', 'Primeiro atendimento: abre, comenta e assume chamados simples, atende chat; sem gestão.', 'tecnico',
   array['dashboard.ver','chamados.ver_todos','chamados.abrir','chamados.comentar','chamados.gerenciar','chat.atender','plantao.ver','campo.gerenciar'], false),
  ('auditor', 'Auditor (somente leitura)', 'Enxerga operação, relatórios, ITIL, plantão, cargos e auditoria — não altera nada.', 'tecnico',
   array['dashboard.ver','chamados.ver_todos','itil.ver','plantao.ver','relatorios.ver','auditoria.ver','cargos.ver'], false),
  ('solicitante', 'Solicitante', 'Quem pede ajuda: abre e acompanha os próprios chamados, usa catálogo e central de ajuda.', 'solicitante',
   array['chamados.abrir','chamados.comentar'], false)
on conflict (cargo_id) do nothing;

-- ---------------------------------------------------------------------------
-- 2) tenho_permissao: a matriz editável consultada pelo servidor
-- ---------------------------------------------------------------------------
create or replace function public.tenho_permissao(p_permissao text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when coalesce(public.meu_cargo(), '') = 'admin' then true
    else exists (
      select 1 from public.cargos_permissoes cp
       where cp.cargo_id = public.meu_cargo()
         and p_permissao = any (cp.permissoes)
    )
  end;
$$;
revoke all on function public.tenho_permissao(text) from public, anon;
grant execute on function public.tenho_permissao(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Escrita amarrada à matriz (restritiva: só aperta, nunca afrouxa)
-- ---------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('caixa_email',            'email.gerenciar'),
      ('status_servicos',        'status.gerenciar'),
      ('status_incidentes',      'status.gerenciar'),
      ('status_historico',       'status.gerenciar'),
      ('cmdb_itens',             'cmdb.gerenciar'),
      ('cmdb_relacionamentos',   'cmdb.gerenciar'),
      ('cmdb_vinculos',          'cmdb.gerenciar'),
      ('ordens_servico',         'campo.gerenciar'),
      ('governanca_assistente',  'assistente.gerenciar'),
      ('politica_retencao',      'retencao.gerenciar'),
      ('solicitantes_importados','importacao.gerenciar'),
      ('contratos',              'contratos.gerenciar'),
      ('regras_automacao',       'automacao.gerenciar'),
      ('servicos_catalogo',      'catalogo.gerenciar'),
      ('webhooks_saida',         'integracoes.gerenciar'),
      ('integracoes_conectadas', 'integracoes.gerenciar'),
      ('equipes',                'config.gerenciar'),
      ('equipe_membros',         'config.gerenciar'),
      ('cargos_permissoes',      'cargos.editar')
    ) as t(tabela, permissao)
  loop
    -- Tabela que ainda não existe (cadeia parcial) não trava o arquivo:
    -- a restritiva dela entra quando a cadeia completa tiver rodado.
    if to_regclass('public.' || r.tabela) is null then
      continue;
    end if;
    execute format('drop policy if exists %I on public.%I', 'matriz_' || r.tabela || '_ins', r.tabela);
    execute format(
      'create policy %I on public.%I as restrictive for insert to authenticated with check ((select public.tenho_permissao(%L)))',
      'matriz_' || r.tabela || '_ins', r.tabela, r.permissao);
    execute format('drop policy if exists %I on public.%I', 'matriz_' || r.tabela || '_upd', r.tabela);
    execute format(
      'create policy %I on public.%I as restrictive for update to authenticated using ((select public.tenho_permissao(%L))) with check ((select public.tenho_permissao(%L)))',
      'matriz_' || r.tabela || '_upd', r.tabela, r.permissao, r.permissao);
    execute format('drop policy if exists %I on public.%I', 'matriz_' || r.tabela || '_del', r.tabela);
    execute format(
      'create policy %I on public.%I as restrictive for delete to authenticated using ((select public.tenho_permissao(%L)))',
      'matriz_' || r.tabela || '_del', r.tabela, r.permissao);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 4) Conversão: chamado nasce na conta de quem pediu (se ela existir)
-- ---------------------------------------------------------------------------
create or replace function public.criar_chamado_convertido(
  p_id uuid,
  p_origem text,          -- 'email' | 'chat'
  p_email text,           -- e-mail de quem pediu (pode ser nulo no chat)
  p_titulo text,
  p_descricao text,
  p_categoria text,
  p_prioridade text,
  p_departamento text,
  p_empresa_id text,
  p_triagem jsonb,
  p_conversa_id text default null  -- chat: conversa de origem (visitante_id manda)
)
returns table (
  chamado_id uuid,
  chamado_codigo text,
  dono_id uuid,
  dono_nome text,
  vinculado boolean,
  ja_existia boolean
)
language plpgsql security definer set search_path = '' as $$
declare
  v_cargo text := public.meu_cargo();
  v_permissao text;
  v_dono uuid;
  v_dono_nome text;
  v_departamento text;
  v_empresa text;
  v_titulo text;
  v_descricao text;
begin
  if auth.uid() is null or v_cargo is null then
    raise exception 'Sessão inválida. Entre novamente.';
  end if;
  if p_id is null or p_origem not in ('email', 'chat') then
    raise exception 'Conversão inválida.';
  end if;

  -- Piso fixo do servidor (igual à RLS de hoje) E matriz editável:
  -- conceder na tela não abre o piso; retirar na tela fecha aqui também.
  if p_origem = 'email' then
    v_permissao := 'email.gerenciar';
    if v_cargo not in ('admin', 'tecnico_senior', 'tecnico') then
      raise exception 'Seu cargo não gerencia a caixa de e-mail.';
    end if;
  else
    v_permissao := 'chat.atender';
    if v_cargo not in ('admin', 'tecnico_senior', 'tecnico', 'atendente') then
      raise exception 'Seu cargo não atende o chat.';
    end if;
  end if;
  if not public.tenho_permissao(v_permissao) then
    raise exception 'A permissão % foi retirada do seu cargo na matriz de permissões.', v_permissao;
  end if;

  -- Idempotência: o mesmo id reservado devolve o chamado já criado.
  -- Quem chama já passou pelo piso acima (equipe), então devolver o
  -- código/dono não expõe nada que a fila já não mostre.
  return query
    select c.id, c.codigo, c.solicitante_id, coalesce(p.nome, 'Usuário removido'),
           c.solicitante_id is distinct from auth.uid(), true
      from public.chamados c
      left join public.perfis p on p.id = c.solicitante_id
     where c.id = p_id;
  if found then
    return;
  end if;

  -- Quem pediu: no chat, a conta autenticada da conversa; no e-mail, a
  -- conta ATIVA e com e-mail CONFIRMADO daquele endereço. E-mail repetido
  -- não existe em auth.users (único no Supabase); desativado ou não
  -- confirmado não recebe chamado novo no nome dele.
  if p_origem = 'chat' and nullif(trim(coalesce(p_conversa_id, '')), '') is not null then
    select p.id, p.nome,
           left(coalesce(nullif(trim(p.departamento), ''), 'Administrativo'), 80),
           p.empresa_id
      into v_dono, v_dono_nome, v_departamento, v_empresa
      from public.conversas_chat cv
      join public.perfis p on p.id = cv.visitante_id
     where cv.id = p_conversa_id
       and coalesce(p.ativo, true)
     limit 1;
  elsif p_origem = 'email' and nullif(trim(coalesce(p_email, '')), '') is not null then
    select p.id, p.nome,
           left(coalesce(nullif(trim(p.departamento), ''), 'Administrativo'), 80),
           p.empresa_id
      into v_dono, v_dono_nome, v_departamento, v_empresa
      from auth.users u
      join public.perfis p on p.id = u.id
     where lower(u.email) = lower(trim(p_email))
       and u.email_confirmed_at is not null
       and coalesce(p.ativo, true)
     limit 1;
  end if;

  if v_dono is null then
    -- Sem conta: nasce no nome de quem converteu, como antes da v23, e
    -- o app avisa (vinculado=false). Nada de inventar usuário.
    select p.id, p.nome into v_dono, v_dono_nome
      from public.perfis p where p.id = auth.uid();
    v_departamento := left(coalesce(nullif(trim(p_departamento), ''), 'Administrativo'), 80);
    v_empresa := p_empresa_id;
  end if;

  -- Mesmos tetos da tabela, sem erro cru: título curto ganha prefixo e
  -- descrição curta ganha a nota de origem (igual ao cliente de e-mail).
  v_titulo := left(trim(coalesce(p_titulo, '')), 200);
  if length(v_titulo) < 8 then
    v_titulo := left('Pedido de ' || v_dono_nome || ': ' || coalesce(nullif(v_titulo, ''), 'sem assunto'), 200);
  end if;
  v_descricao := left(coalesce(p_descricao, ''), 20000);
  if length(trim(v_descricao)) < 20 then
    v_descricao := trim(v_descricao) || E'\n\n(Pedido curto recebido por ' ||
      case when p_origem = 'email' then 'e-mail' else 'chat' end || '.)';
  end if;

  return query
    insert into public.chamados (
      id, titulo, descricao, categoria, prioridade, departamento,
      solicitante_id, empresa_id, origem, email_remetente, triagem
    ) values (
      p_id, v_titulo, v_descricao,
      case when p_categoria in ('Windows','Microsoft 365','Impressora','Rede','Active Directory','Hardware','Segurança','Telefonia','Sistemas','Backup','Outro')
           then p_categoria else 'Outro' end,
      case when p_prioridade in ('baixa','media','alta','critica') then p_prioridade else 'media' end,
      v_departamento, v_dono, v_empresa,
      case when p_origem = 'email' then 'email' else 'portal' end,
      left(nullif(trim(coalesce(p_email, '')), ''), 254),
      case when p_origem = 'email' then p_triagem end
    )
    on conflict (id) do nothing
    returning chamados.id, chamados.codigo, chamados.solicitante_id,
              v_dono_nome, chamados.solicitante_id <> auth.uid(), false;
  if found then
    return;
  end if;
  -- Corrida com o mesmo id: o outro envio criou primeiro; devolve ele.
  return query
    select c.id, c.codigo, c.solicitante_id, coalesce(p.nome, 'Usuário removido'),
           c.solicitante_id is distinct from auth.uid(), true
      from public.chamados c
      left join public.perfis p on p.id = c.solicitante_id
     where c.id = p_id;
end $$;

revoke all on function public.criar_chamado_convertido(uuid, text, text, text, text, text, text, text, text, jsonb, text) from public, anon;
grant execute on function public.criar_chamado_convertido(uuid, text, text, text, text, text, text, text, text, jsonb, text) to authenticated;

commit;
