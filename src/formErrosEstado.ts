// Estado e regras do padrão único de erro de formulário (ver formErros.tsx).
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

export type Regra = (valor: string) => string | null;

export interface ItemErro {
  /** id do elemento do campo (o link do resumo foca nele). */
  idCampo: string;
  mensagem: string;
}

/** id da mensagem inline de um campo (aria-describedby). */
export const idErroDe = (idCampo: string): string => `${idCampo}-erro`;

/**
 * Estado de erros por campo. `regras` recebem o valor ATUAL do campo (no
 * onChange o estado do formulário ainda não mudou, por isso o valor vem
 * por parâmetro).
 */
export function useErrosFormulario<C extends string>(regras: Record<C, Regra>) {
  const regrasRef = useRef(regras);
  useLayoutEffect(() => {
    regrasRef.current = regras;
  });
  const [erros, setErros] = useState<Partial<Record<C, string>>>({});
  const mexidos = useRef(new Set<C>());

  /** Valida tudo (envio). Devolve os erros encontrados, na ordem das regras. */
  const validarTodos = useCallback((valores: Record<C, string>): Partial<Record<C, string>> => {
    const novos: Partial<Record<C, string>> = {};
    for (const campo of Object.keys(regrasRef.current) as C[]) {
      const msg = regrasRef.current[campo](valores[campo] ?? '');
      if (msg) novos[campo] = msg;
    }
    setErros(novos);
    return novos;
  }, []);

  /** onChange: some o erro quando o campo passa a valer; não cria erro novo enquanto digita. */
  const aoMudar = useCallback((campo: C, valor: string) => {
    mexidos.current.add(campo);
    setErros((atual) => {
      if (!atual[campo]) return atual;
      if (regrasRef.current[campo]?.(valor)) return atual;
      const copia = { ...atual };
      delete copia[campo];
      return copia;
    });
  }, []);

  /** onBlur: depois de mexer no campo, sair dele com valor inválido mostra o erro. */
  const aoSair = useCallback((campo: C, valor: string) => {
    if (!mexidos.current.has(campo)) return;
    const msg = regrasRef.current[campo]?.(valor) ?? null;
    setErros((atual) => {
      if (msg === (atual[campo] ?? null)) return atual;
      const copia = { ...atual };
      if (msg) copia[campo] = msg;
      else delete copia[campo];
      return copia;
    });
  }, []);

  const limpar = useCallback(() => {
    mexidos.current.clear();
    setErros({});
  }, []);

  /** Define/limpa um erro vindo de fora das regras (ex.: resposta do servidor ligada a um campo). */
  const definir = useCallback((campo: C, mensagem: string | null) => {
    setErros((atual) => {
      const copia = { ...atual };
      if (mensagem) copia[campo] = mensagem;
      else delete copia[campo];
      return copia;
    });
  }, []);

  return { erros, validarTodos, aoMudar, aoSair, limpar, definir };
}

/** Props de acessibilidade do campo: aria-invalid + aria-describedby (soma com uma dica existente). */
export function propsDeErro(idCampo: string, erro: string | undefined | null, descricaoExtra?: string) {
  const descritores = [erro ? idErroDe(idCampo) : null, descricaoExtra ?? null].filter(Boolean).join(' ');
  return {
    id: idCampo,
    'aria-invalid': erro ? (true as const) : undefined,
    'aria-describedby': descritores || undefined,
  };
}

/** Erros do estado na ordem dada, como itens do resumo. */
export function itensDoResumo<C extends string>(
  erros: Partial<Record<C, string>>,
  ordem: { campo: C; idCampo: string }[],
): ItemErro[] {
  return ordem.flatMap(({ campo, idCampo }) => (erros[campo] ? [{ idCampo, mensagem: erros[campo] as string }] : []));
}
