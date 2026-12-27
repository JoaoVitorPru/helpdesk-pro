import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronRight, LifeBuoy, MessagesSquare, SquarePlus, type LucideIcon } from 'lucide-react';
import { MarcaIcone } from '../componentes';
import type { ModoLogin } from './Login';
import { ROTA_AJUDA } from '../lib/helpcenter';

/**
 * Apresentação de boas-vindas (8.19.0): três slides passo a passo antes
 * da tela de cadastro, só para quem chega novo (a decisão de mostrar
 * mora em lib/apresentacao.ts). Uma ideia por slide, em linguagem de
 * quem pede ajuda, descrevendo só o que o sistema faz de verdade.
 * Concluir leva ao cadastro; pular e "já tenho conta" levam ao login;
 * a demonstração sem cadastro continua a um toque.
 */

export type DestinoApresentacao = ModoLogin | 'demo';

interface Slide {
  icone: LucideIcon;
  titulo: string;
  texto: string;
}

const SLIDES: Slide[] = [
  {
    icone: SquarePlus,
    titulo: 'Deu problema? Abra um chamado em segundos',
    texto:
      'Conte o que aconteceu, cole uma foto do erro se tiver, e pronto: ' +
      'seu pedido entra na fila da equipe de suporte, sem precisar ligar ' +
      'ou mandar mensagem solta.',
  },
  {
    icone: MessagesSquare,
    titulo: 'Acompanhe até resolver',
    texto:
      'Você vê o andamento em linguagem simples — aguardando atendimento, ' +
      'sendo atendido, concluído — e conversa com o técnico dentro do ' +
      'próprio chamado. No fim, avalia se resolveu.',
  },
  {
    icone: LifeBuoy,
    titulo: 'Muita coisa você resolve sozinho',
    texto:
      'A central de ajuda tem 45 guias passo a passo (senha, impressora, ' +
      'rede…) e funciona sem login. Se não resolver, dá para abrir o ' +
      'chamado dali mesmo, já contando o que você tentou.',
  },
];

export function TelaApresentacao({
  onConcluir,
  contaRealDisponivel = true,
}: {
  onConcluir: (destino: DestinoApresentacao) => void;
  /** Sem Supabase configurado só existe a demonstração: nada de prometer cadastro. */
  contaRealDisponivel?: boolean;
}) {
  const [passo, setPasso] = useState(0);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const primeiroRender = useRef(true);
  const slide = SLIDES[passo];
  const ultimo = passo === SLIDES.length - 1;
  const Icone = slide.icone;

  // Ao trocar de slide, o foco vai para o título: quem usa teclado ou
  // leitor de tela ouve o passo novo em vez de ficar no botão antigo.
  useEffect(() => {
    if (primeiroRender.current) {
      primeiroRender.current = false;
      return;
    }
    tituloRef.current?.focus();
  }, [passo]);

  return (
    <main className="acesso apresentacao" id="conteudo">
      <header className="acesso-marca">
        <MarcaIcone />
        <div>
          <strong>HelpDesk Pro</strong>
          <span>Chamados de TI com prazo e histórico num lugar só.</span>
        </div>
      </header>

      <section className="acesso-cartao apresentacao-cartao" aria-label="Apresentação do HelpDesk Pro">
        <p className="apresentacao-passo">
          Passo {passo + 1} de {SLIDES.length}
        </p>
        <div className="apresentacao-icone" aria-hidden="true">
          <Icone size={34} strokeWidth={1.8} />
        </div>
        <h1 className="apresentacao-titulo" ref={tituloRef} tabIndex={-1}>
          {slide.titulo}
        </h1>
        <p className="apresentacao-texto">{slide.texto}</p>

        <div className="apresentacao-pontos" role="group" aria-label="Ir para um passo">
          {SLIDES.map((s, i) => (
            <button
              key={s.titulo}
              type="button"
              className={`apresentacao-ponto${i === passo ? ' atual' : ''}`}
              aria-label={`Passo ${i + 1}: ${s.titulo}`}
              aria-current={i === passo ? 'step' : undefined}
              onClick={() => setPasso(i)}
            />
          ))}
        </div>

        <div className="apresentacao-acoes">
          {ultimo ? (
            contaRealDisponivel ? (
              <button type="button" className="botao-primario" onClick={() => onConcluir('criar')}>
                Criar minha conta
              </button>
            ) : (
              <button type="button" className="botao-primario" onClick={() => onConcluir('demo')}>
                Conhecer a demonstração
              </button>
            )
          ) : (
            <button type="button" className="botao-primario" onClick={() => setPasso(passo + 1)}>
              Continuar
              <ArrowRight size={18} className="icone" aria-hidden="true" />
            </button>
          )}
          {passo > 0 && (
            <button type="button" className="botao-secundario" onClick={() => setPasso(passo - 1)}>
              <ArrowLeft size={18} className="icone" aria-hidden="true" />
              Voltar
            </button>
          )}
        </div>

        <p className="acesso-links apresentacao-links">
          {ultimo && contaRealDisponivel ? (
            <>
              <button type="button" className="link-discreto" onClick={() => onConcluir('entrar')}>
                Já tenho conta — entrar
              </button>
              <span aria-hidden="true">·</span>
              <button type="button" className="link-discreto" onClick={() => onConcluir('demo')}>
                Só quero conhecer a demonstração
              </button>
            </>
          ) : ultimo ? null : (
            <button type="button" className="link-discreto" onClick={() => onConcluir('entrar')}>
              Pular apresentação
            </button>
          )}
        </p>
      </section>

      <a className="acesso-ajuda" href={ROTA_AJUDA}>
        Resolver sozinho na central de ajuda, sem login
        <ChevronRight size={16} className="icone" aria-hidden="true" />
      </a>
    </main>
  );
}
