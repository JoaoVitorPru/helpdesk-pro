-- v22 — anexos PDF e log (texto) além de imagem (Onda 3 da maratona, 27/12/2026)
--
-- POR QUE EXISTE: hoje o bucket privado `anexos` só aceita imagem
-- (image/png|jpeg|gif|webp, schema.sql). O cliente recusa PDF/log com
-- mensagem honesta e NÃO finge aceitar: na conta real o upload seria
-- recusado pelo Storage. Esta migração amplia só o mime do bucket —
-- é o passo de servidor que falta.
--
-- O QUE ELA NÃO FAZ SOZINHA: depois de executá-la, o cliente ainda
-- precisa da parte dele (validarAnexo aceitando application/pdf e
-- text/plain com teto de tamanho, galeria mostrando PDF/log como
-- download em vez de <img>, e caminhoDoAnexo/url segura para o novo
-- tipo). Até lá, nada muda para quem usa — por isso ela é segura de
-- aplicar antes, e o app não promete o que ainda não entrega.
--
-- Segurança: bucket continua PRIVADO, mesmo teto de 5 MB, mesmas
-- policies de leitura/escrita (dono da pasta/técnico/solicitante do
-- chamado). PDF/log são servidos por URL assinada temporária, como a
-- imagem. SVG continua fora (é XML e pode carregar script).
--
-- Idempotente: pode rodar duas vezes. NÃO executada no banco real por
-- esta onda — aplicar pelo painel/SQL editor quando decidir liberar
-- PDF/log, e só então ligar a parte do cliente.

begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'anexos', 'anexos', false, 5242880,
  array[
    'image/png', 'image/jpeg', 'image/gif', 'image/webp',
    'application/pdf', 'text/plain'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

commit;
