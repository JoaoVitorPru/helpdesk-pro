// Estado React dos cadastros de operação (macros, catálogo, ativos, regras,
// webhooks, auditoria, caixa de e-mail, expediente), persistido por escopo.
import { useCallback, useEffect, useRef, useState } from 'react';
import { anexarAuditoria, novoRegistro, type AcaoAuditoria } from './lib/auditoria';
import { definirPoliticaSla, type Usuario } from './lib/domain';
import {
  carregarOperacao,
  chaveOperacao,
  lerParteDaChave,
  restaurarOperacao,
  salvarParte,
  type DadosOperacao,
  type Escopo,
  type ParteOperacao,
} from './lib/operacao';

export type AtualizarOperacao = <K extends ParteOperacao>(
  parte: K,
  valor: DadosOperacao[K] | ((atual: DadosOperacao[K]) => DadosOperacao[K]),
) => boolean;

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

  // Outra aba gravou (ex.: visitante escrevendo no chat da central de ajuda): atualiza só aquela parte.
  useEffect(() => {
    const aoMudar = (e: StorageEvent) => {
      const r = lerParteDaChave(escopo, e.key, e.newValue);
      if (r) setOp((atual) => ({ ...atual, [r.parte]: r.valor }));
    };
    window.addEventListener('storage', aoMudar);
    return () => window.removeEventListener('storage', aoMudar);
  }, [escopo]);

  // A política de SLA vale para todas as funções de domínio desta aba.
  definirPoliticaSla(op.politica);

  const atualizar: AtualizarOperacao = useCallback(
    (parte, valor) => {
      const atual = opRef.current;
      // Outra aba pode ter gravado esta parte depois do nosso snapshot:
      // relê do storage antes de aplicar a função, para não reverter o
      // trabalho dela com a parte inteira velha (rodada 3 nº 29).
      let base = atual[parte];
      if (typeof valor === 'function') {
        try {
          const bruto = localStorage.getItem(chaveOperacao(escopo, parte));
          const doStorage = lerParteDaChave(escopo, chaveOperacao(escopo, parte), bruto);
          if (doStorage) base = doStorage.valor as DadosOperacao[typeof parte];
        } catch { /* mantém o snapshot */ }
      }
      const novo =
        typeof valor === 'function'
          ? (valor as (a: DadosOperacao[typeof parte]) => DadosOperacao[typeof parte])(base)
          : valor;
      const gravou = salvarParte(escopo, parte, novo);
      // Sem gravar, estado NÃO muda: mostrar dado que some no reload (e
      // ressuscita na próxima gravação) era divergência estado×storage.
      if (!gravou) return false;
      opRef.current = { ...atual, [parte]: novo };
      setOp(opRef.current);
      return true;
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
