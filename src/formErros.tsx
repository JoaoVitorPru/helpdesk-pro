// Padrão ÚNICO de erro de formulário (v8.17) — GOV.UK Design System
// ("Error summary") + Baymard (validação inline sem punir quem digita):
//
// - No envio com erro: resumo no topo ("Há um problema"), que recebe o foco;
//   cada item é um link que leva ao campo, com a MESMA redação do erro
//   escrito junto ao campo.
// - Campo com erro: aria-invalid + aria-describedby apontando a mensagem.
// - O erro aparece só no envio ou ao sair do campo (blur) depois de mexer
//   nele — nunca enquanto a pessoa digita pela primeira vez.
// - Some na hora em que o campo passa a valer (onChange), e o resumo
//   acompanha. Nada do que foi digitado é apagado.
import { useEffect, useId, useRef, type RefObject } from 'react';
import { idErroDe, type ItemErro } from './formErrosEstado';

export type { ItemErro } from './formErrosEstado';

/** Mensagem inline junto ao campo (mesma redação do resumo). Sem role=alert: quem anuncia é o resumo focado. */
export function ErroCampo({ idCampo, erro }: { idCampo: string; erro: string | undefined | null }) {
  if (!erro) return null;
  return (
    <span className="erro-campo" id={idErroDe(idCampo)}>
      <span className="visualmente-oculto">Erro: </span>
      {erro}
    </span>
  );
}

/**
 * Resumo de erros no topo do formulário. Recebe o foco quando `focarSinal`
 * muda (um envio com erro), e cada item leva ao campo. Some sozinho quando
 * não há mais erro.
 */
export function ResumoErros({
  itens,
  focarSinal,
  titulo = 'Há um problema',
  refExterno,
}: {
  itens: ItemErro[];
  /** Incrementar a cada envio com erro: move o foco para o resumo. */
  focarSinal: number;
  titulo?: string;
  refExterno?: RefObject<HTMLDivElement | null>;
}) {
  const idTitulo = useId();
  const refInterno = useRef<HTMLDivElement>(null);
  const ref = refExterno ?? refInterno;
  const temItens = itens.length > 0;
  useEffect(() => {
    if (focarSinal > 0 && temItens) ref.current?.focus();
    // Só o sinal de envio move o foco; corrigir um campo não rouba o foco.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focarSinal]);
  if (!temItens) return null;
  return (
    <div className="resumo-erros" ref={ref} tabIndex={-1} role="alert" aria-labelledby={idTitulo}>
      <h2 id={idTitulo} className="resumo-erros-titulo">{titulo}</h2>
      <ul>
        {itens.map((item) => (
          <li key={item.idCampo}>
            <a
              href={`#${item.idCampo}`}
              onClick={(e) => {
                // O app usa o hash como rota: o link só leva o foco ao campo.
                e.preventDefault();
                const campo = document.getElementById(item.idCampo);
                campo?.focus();
                campo?.scrollIntoView({ block: 'center' });
              }}
            >
              {item.mensagem}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

