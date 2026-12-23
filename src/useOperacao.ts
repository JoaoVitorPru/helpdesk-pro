// Estado React dos cadastros de operação (macros, catálogo, ativos, regras,
// webhooks, auditoria, caixa de e-mail, expediente), persistido por escopo.
import { useCallback, useEffect, useRef, useState } from 'react';
import { anexarAuditoria, novoRegistro, type AcaoAuditoria } from './lib/auditoria';
import { definirPoliticaSla, type Usuario } from './lib/domain';
import {
  carregarOperacao,
  restaurarOperacao,
  salvarParte,
  type DadosOperacao,
  type Escopo,
  type ParteOperacao,
} from './lib/operacao';

export type AtualizarOperacao = <K extends ParteOperacao>(
  parte: K,
  valor: DadosOperacao[K] | ((atual: DadosOperacao[K]) => DadosOperacao[K]),
) => void;

export type Auditar = (acao: AcaoAuditoria, alvo: string, detalhe?: string, ator?: Pick<Usuario, 'nome' | 'papel'> | 'sistema') => void;

export function useOperacao(escopo: Escopo, usuario: Pick<Usuario, 'nome' | 'papel'> | null) {
  const [op, setOp] = useState<DadosOperacao>(() => carregarOperacao(escopo));
  const [escopoCarregado, setEscopoCarregado] = useState(escopo);
  // Troca de modo (demo ↔ conta real): carrega o outro escopo durante a renderização.
  if (escopoCarregado !== escopo) {
    setEscopoCarregado(escopo);
    setOp(carregarOperacao(escopo));
  }
  const opRef = useRef(op);
  useEffect(() => {
    opRef.current = op;
  }, [op]);
  const usuarioRef = useRef(usuario);
  useEffect(() => {
    usuarioRef.current = usuario;
  }, [usuario]);

  // A política de SLA vale para todas as funções de domínio desta aba.
  definirPoliticaSla(op.politica);

  const atualizar: AtualizarOperacao = useCallback(
    (parte, valor) => {
      setOp((atual) => {
        const novo =
          typeof valor === 'function'
            ? (valor as (a: DadosOperacao[typeof parte]) => DadosOperacao[typeof parte])(atual[parte])
            : valor;
        salvarParte(escopo, parte, novo);
        return { ...atual, [parte]: novo };
      });
    },
    [escopo],
  );

  const auditar: Auditar = useCallback(
    (acao, alvo, detalhe = '', ator) => {
      const quem = ator ?? usuarioRef.current;
      if (!quem) return;
      const registro = novoRegistro(quem, acao, alvo, detalhe);
      atualizar('auditoria', (lista) => anexarAuditoria(lista, [registro]));
    },
    [atualizar],
  );

  const restaurar = useCallback(() => {
    const novo = restaurarOperacao(escopo);
    setOp(novo);
    return novo;
  }, [escopo]);

  return { op, opRef, atualizar, auditar, restaurar };
}
