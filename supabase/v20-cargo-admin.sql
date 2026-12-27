-- HelpDesk Pro — CARGO DE PESSOA pelo administrador (rodada de coerência 2).
-- ORDEM: ... v18-auditoria-onda3.sql → v19-perfil.sql → v20-cargo-admin.sql
-- POR ÚLTIMO. Idempotente e transacional: pode executar mais de uma vez.
--
-- O problema: na conta real o cargo efetivo é public.perfis.cargo (o RLS
-- inteiro decide por ele), mas não havia caminho pelo app para o
-- administrador trocar o cargo de outra pessoa — a tela gravava uma
-- atribuição local por nome que não valia nada no servidor e ainda
-- mostrava "Técnico" para quem não tinha atribuição (auditor incluso).
--
-- O que nasce aqui: public.definir_cargo_pessoa(p_pessoa, p_cargo), RPC
-- security definer restrita a administrador ATIVO, que define papel+cargo
-- de OUTRA pessoa numa transação só:
--   * cargo precisa ser um dos seis conhecidos;
--   * coerência papel×cargo igual à do trigger coerencia_papel_cargo:
--     'solicitante' ⇒ papel solicitante; qualquer outro cargo ⇒ papel
--     tecnico. Papel e cargo mudam juntos — sem isso o trigger desfaria
--     a troca em silêncio (promover solicitante a atendente, por exemplo);
--   * ninguém muda o PRÓPRIO cargo por aqui (nem para se promover — quem
--     chama já é admin — nem para se rebaixar sem querer e se trancar
--     fora; outro administrador faz a troca);
--   * o último administrador ativo não pode ser rebaixado;
--   * pessoa inexistente é erro, nunca sucesso fingido.
-- Nenhuma policy nova e nenhum grant em tabela: o cliente continua sem
-- UPDATE em perfis.cargo/papel (v9/v19 seguem valendo); só a RPC, com
-- execute para authenticated, alcança a linha — e ela mesma confere o
-- cargo de quem chama. A troca entra na auditoria pelo trigger existente
-- de perfis. Vale no próximo acesso da pessoa (a sessão dela lê o perfil
-- ao entrar; o RLS já passa a decidir pelo cargo novo na hora).
--
-- Sem este arquivo, a tela "Cargos e permissões" mostra o cargo real do
-- servidor e avisa que trocar ainda não está ativado — nada finge sucesso.
-- Reexecutar arquivo antigo depois deste reabre furos (policy permissiva
-- soma por OR): o último executado deve ser sempre o mais novo.

begin;

create or replace function public.definir_cargo_pessoa(p_pessoa uuid, p_cargo text)
returns table (id uuid, nome text, papel text, cargo text)
language plpgsql security definer set search_path = '' as $$
declare
  v_papel text;
  v_admins integer;
begin
  -- Só administrador ativo. meu_cargo() (v15) já devolve null para conta
  -- desativada, então admin desligado não troca cargo de ninguém.
  if coalesce(public.meu_cargo(), '') <> 'admin' then
    raise exception 'Só o administrador pode trocar o cargo de outra pessoa.';
  end if;
  if p_pessoa is null or p_cargo is null
     or p_cargo not in ('admin', 'tecnico_senior', 'tecnico', 'atendente', 'solicitante', 'auditor') then
    raise exception 'Cargo inválido.';
  end if;
  if p_pessoa = auth.uid() then
    raise exception 'Você não troca o seu próprio cargo por aqui. Peça a outro administrador.';
  end if;

  -- Trava a linha alvo: duas trocas simultâneas não se atropelam.
  perform 1 from public.perfis where perfis.id = p_pessoa for update;
  if not found then
    raise exception 'Pessoa não encontrada.';
  end if;

  -- Último administrador ativo fica: rebaixá-lo trancaria todo mundo fora
  -- da administração (quem chama é admin, então isto só dispara se o
  -- chamador deixar de contar como admin ativo no meio do caminho).
  if p_cargo <> 'admin' then
    select count(*) into v_admins
      from public.perfis
     where perfis.cargo = 'admin' and coalesce(perfis.ativo, true);
    if v_admins <= 1 and exists (
      select 1 from public.perfis
       where perfis.id = p_pessoa and perfis.cargo = 'admin'
         and coalesce(perfis.ativo, true)
    ) then
      raise exception 'Este é o último administrador ativo; promova outra pessoa antes.';
    end if;
  end if;

  v_papel := case when p_cargo = 'solicitante' then 'solicitante' else 'tecnico' end;
  return query
    update public.perfis
       set papel = v_papel::public.papel_usuario,
           cargo = p_cargo
     where perfis.id = p_pessoa
    returning perfis.id, perfis.nome, perfis.papel::text, perfis.cargo;
end $$;

revoke all on function public.definir_cargo_pessoa(uuid, text) from public, anon;
grant execute on function public.definir_cargo_pessoa(uuid, text) to authenticated;

commit;

-- Conferência rápida (opcional, no SQL Editor):
--   select proname from pg_proc
--    where pronamespace = 'public'::regnamespace
--      and proname = 'definir_cargo_pessoa';
--   select nome, papel, cargo from public.perfis order by nome;
