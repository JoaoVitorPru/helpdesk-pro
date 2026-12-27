import { useEffect, useRef } from 'react';
import type { PointerEvent } from 'react';
import { alvoDoArrasto, limitar, passoMola, type EixoMola } from '../lib/cena3d';

/**
 * Arte dos slides de boas-vindas (8.20.0, cena 3D na 8.21.0, celular
 * com layout de iPhone e arrasto interativo na 8.22.0, aparelho
 * refinado na 8.22.1 (barra de status sem sobreposição)): um celular
 * flutuando em perspectiva, meio de lado/diagonal, ao lado da janela
 * do site, como o dono pediu. Dá para arrastar o celular com o dedo
 * ou o mouse — ele gira com inércia e volta sozinho para a pose
 * (física pura em lib/cena3d.ts). Tudo desenhado no código — CSS 3D
 * + SVG nos tokens do tema, sem biblioteca nem imagem externa — e a
 * tela do celular é a miniatura fiel daquele passo. É decoração: o
 * texto do slide continua sendo a explicação, por isso tudo é
 * aria-hidden. O movimento é só transform/opacity (compositor, sem
 * travar no celular), o arrasto horizontal não briga com a rolagem
 * vertical da página (touch-action: pan-y) e tudo para com
 * prefers-reduced-motion.
 */

function Emblema({ x, y, escala = 0.42 }: { x: number; y: number; escala?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${escala})`} aria-hidden="true">
      <rect width="48" height="48" rx="11" className="arte-emblema" />
      <path d="M11 27.5V24a13 13 0 0 1 26 0v3.5" fill="none" stroke="var(--emblema-headset)" strokeWidth="5.2" />
      <rect x="6.5" y="22.5" width="6.5" height="10" rx="3.2" fill="var(--emblema-headset)" />
      <rect x="35" y="22.5" width="6.5" height="10" rx="3.2" fill="var(--emblema-headset)" />
      <path
        d="M38.5 34Q38.2 41 31.8 43.4"
        fill="none"
        stroke="var(--emblema-microfone)"
        strokeWidth="4.4"
        strokeLinecap="round"
      />
      <circle cx="30.8" cy="43.8" r="2.9" fill="var(--emblema-microfone)" />
    </g>
  );
}

function Linha({
  x,
  y,
  largura,
  classe = 'arte-suave',
  opacidade = 0.55,
  altura = 5.5,
}: {
  x: number;
  y: number;
  largura: number;
  classe?: string;
  opacidade?: number;
  altura?: number;
}) {
  return (
    <rect x={x} y={y} width={largura} height={altura} rx={altura / 2} className={classe} opacity={opacidade} />
  );
}

/** Tela do celular no passo 1: novo chamado com foto do erro anexada. */
function TelaAbrirChamado() {
  return (
    <svg viewBox="0 0 150 306" focusable="false">
      <Emblema x={14} y={30} />
      <text x={40} y={44} className="arte-titulo-tela">
        Novo chamado
      </text>
      <Linha x={40} y={50} largura={44} opacidade={0.5} altura={5} />
      <Linha x={14} y={74} largura={66} opacidade={0.8} />
      <rect x="14" y="84" width="122" height="64" rx="10" className="arte-campo" />
      <Linha x={24} y={96} largura={96} opacidade={0.45} />
      <Linha x={24} y={108} largura={104} opacidade={0.45} />
      <Linha x={24} y={120} largura={62} opacidade={0.45} />
      {/* foto do erro anexada */}
      <rect x="14" y="158" width="96" height="26" rx="13" className="arte-fundo-azul" />
      <g className="arte-linha-azul" strokeWidth="1.8">
        <rect x="24" y="165" width="14" height="12" rx="2.5" />
        <circle cx="28.5" cy="169" r="1.6" className="arte-primaria" stroke="none" />
        <path d="m25 176 4-4 3 3 2.5-2.5L38 176" />
      </g>
      <Linha x={44} y={168} largura={52} classe="arte-primaria" opacidade={0.65} />
      <rect x="14" y="196" width="122" height="34" rx="10" className="arte-primaria" />
      <text x="75" y="218" textAnchor="middle" className="arte-rotulo-botao">
        Abrir chamado
      </text>
      <Linha x={34} y={248} largura={82} opacidade={0.35} />
      <BarraInferior ativo={2} />
    </svg>
  );
}

/** Tela do celular no passo 2: andamento, conversa e avaliação. */
function TelaAcompanhar() {
  const etapas = [
    { y: 66, rotulo: 'Aguardando', estado: 'feita' },
    { y: 104, rotulo: 'Sendo atendido', estado: 'atual' },
    { y: 142, rotulo: 'Resolvido', estado: 'depois' },
  ] as const;
  return (
    <svg viewBox="0 0 150 306" focusable="false">
      <Emblema x={14} y={30} />
      <text x={40} y={44} className="arte-titulo-tela">
        Seu chamado
      </text>
      <Linha x={40} y={50} largura={52} opacidade={0.5} altura={5} />
      {/* linha de andamento em linguagem simples */}
      <path d="M26 66v76" stroke="var(--trilha)" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M26 66v38" className="arte-linha-progresso" strokeWidth="3.5" strokeLinecap="round" />
      {etapas.map((etapa) => (
        <g key={etapa.rotulo}>
          <circle
            cx="26"
            cy={etapa.y}
            r="9"
            className={etapa.estado === 'depois' ? 'arte-campo' : 'arte-primaria'}
          />
          {etapa.estado === 'feita' && (
            <path
              d={`m22.4 ${etapa.y} 2.6 2.6 4.6-4.8`}
              fill="none"
              stroke="var(--sobre-primaria)"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {etapa.estado === 'atual' && <circle cx="26" cy={etapa.y} r="3.4" fill="var(--sobre-primaria)" />}
          <text
            x={44}
            y={etapa.y + 4}
            className={`arte-rotulo${etapa.estado === 'atual' ? ' arte-rotulo-atual' : ''}`}
          >
            {etapa.rotulo}
          </text>
        </g>
      ))}
      {/* conversa dentro do chamado */}
      <rect x="14" y="168" width="92" height="34" rx="12" className="arte-superficie" />
      <Linha x={25} y={179} largura={66} opacidade={0.5} />
      <Linha x={25} y={190} largura={44} opacidade={0.5} />
      <rect x="44" y="210" width="92" height="34" rx="12" className="arte-primaria" />
      <Linha x={55} y={221} largura={66} classe="arte-sobre" opacidade={0.85} />
      <Linha x={55} y={232} largura={40} classe="arte-sobre" opacidade={0.85} />
      <text x="75" y="262" textAnchor="middle" className="arte-rotulo">
        Como foi o atendimento?
      </text>
      <BarraInferior ativo={0} />
    </svg>
  );
}

/** Tela do celular no passo 3: central de ajuda com busca e guias. */
function TelaCentralAjuda() {
  const guias = [
    { y: 108, icone: 'chave', largura: 74 },
    { y: 152, icone: 'impressora', largura: 60 },
    { y: 196, icone: 'rede', largura: 68 },
  ] as const;
  return (
    <svg viewBox="0 0 150 306" focusable="false">
      <Emblema x={14} y={30} />
      <text x={40} y={44} className="arte-titulo-tela">
        Central de ajuda
      </text>
      <Linha x={40} y={50} largura={40} opacidade={0.5} altura={5} />
      <rect x="14" y="64" width="122" height="30" rx="15" className="arte-campo" />
      <circle cx="30" cy="77" r="5.5" fill="none" className="arte-linha-azul" strokeWidth="2.2" />
      <path d="m34 81 4.5 4.5" className="arte-linha-azul" strokeWidth="2.2" />
      <text x="44" y="83" className="arte-rotulo-busca">
        impressora offline
      </text>
      {guias.map((guia) => (
        <g key={guia.icone}>
          <rect x="14" y={guia.y} width="30" height="30" rx="9" className="arte-fundo-azul" />
          {guia.icone === 'chave' && (
            <g fill="none" className="arte-linha-azul" strokeWidth="2">
              <circle cx="25" cy="119" r="4.6" />
              <path d="m28.4 122.4 6.6 6.6M32 126l3-3M35 129l2.6-2.6" />
            </g>
          )}
          {guia.icone === 'impressora' && (
            <g fill="none" className="arte-linha-azul" strokeWidth="2">
              <path d="M22 161v-4h14v4" />
              <rect x="19" y="161" width="20" height="9" rx="2.5" />
              <path d="M23 170v5h12v-5" />
              <circle cx="35.5" cy="165.5" r="1.3" className="arte-primaria" stroke="none" />
            </g>
          )}
          {guia.icone === 'rede' && (
            <g fill="none" className="arte-linha-azul" strokeWidth="2">
              <path d="M20 209a13 13 0 0 1 18 0M23.5 213.5a8 8 0 0 1 11 0" />
              <circle cx="29" cy="218" r="1.8" className="arte-primaria" stroke="none" />
            </g>
          )}
          <Linha x={54} y={guia.y + 5} largura={guia.largura} classe="arte-texto" opacidade={0.75} altura={6.5} />
          <Linha x={54} y={guia.y + 17} largura={guia.largura - 24} opacidade={0.45} />
          <path
            d={`m124 ${guia.y + 9} 6 6-6 6`}
            fill="none"
            stroke="var(--texto-suave)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      ))}
      <Linha x={30} y={248} largura={90} opacidade={0.35} />
      <BarraInferior ativo={3} />
    </svg>
  );
}

/** Barra inferior do app no celular, como na tela real do solicitante. */
function BarraInferior({ ativo }: { ativo: number }) {
  const itens = ['Início', 'Serviços', 'Novo', 'Ajuda', 'Mais'];
  return (
    <g>
      <path d="M0 266h150" stroke="var(--borda)" strokeWidth="1" />
      {itens.map((item, i) => (
        <g key={item}>
          <circle cx={17 + i * 29} cy="277" r="4.2" className={i === ativo ? 'arte-primaria' : 'arte-suave'} opacity={i === ativo ? 1 : 0.5} />
          <text x={17 + i * 29} y="290" textAnchor="middle" className={`arte-rotulo-aba${i === ativo ? ' arte-rotulo-aba-ativa' : ''}`}>
            {item}
          </text>
        </g>
      ))}
    </g>
  );
}

const TELAS = [TelaAbrirChamado, TelaAcompanhar, TelaCentralAjuda];

/** Selo que flutua na frente do celular, um por passo. */
const SELOS = [
  { texto: '✓ Recebido', classe: '' },
  { texto: '★★★★★', classe: ' cena3d-selo-estrelas' },
  { texto: '45 guias', classe: '' },
];

/** Janela do site atrás do celular: a fila que a equipe vê. */
function JanelaSite() {
  const fila = [
    { y: 92, cor: 'var(--primaria)', largura: 104 },
    { y: 116, cor: 'var(--destaque-borda)', largura: 84 },
    { y: 140, cor: 'var(--b-verde-fg)', largura: 96 },
    { y: 164, cor: 'var(--primaria)', largura: 70 },
  ];
  return (
    <div className="cena3d-site" aria-hidden="true">
      <svg viewBox="0 0 228 188" preserveAspectRatio="xMidYMid slice" focusable="false">
        <circle cx="16" cy="17" r="4.5" style={{ fill: 'var(--perigo)' }} opacity="0.75" />
        <circle cx="31" cy="17" r="4.5" className="arte-ambar" />
        <circle cx="46" cy="17" r="4.5" style={{ fill: 'var(--b-verde-fg)' }} />
        <rect x="60" y="8" width="156" height="18" rx="9" className="arte-campo" />
        <text x="71" y="20.5" className="arte-rotulo-busca">
          helpdesk-pro
        </text>
        <path d="M0 34h228M44 34v154" stroke="var(--borda)" strokeWidth="1" />
        <rect x="10" y="48" width="24" height="8" rx="4" className="arte-fundo-azul" />
        <rect x="10" y="48" width="3" height="8" rx="1.5" className="arte-primaria" />
        {[66, 84, 102].map((y) => (
          <rect key={y} x="10" y={y} width="24" height="8" rx="4" className="arte-superficie" />
        ))}
        <Linha x={58} y={50} largura={62} classe="arte-texto" opacidade={0.8} altura={9} />
        {fila.map((linha) => (
          <g key={linha.y}>
            <circle cx="63" cy={linha.y} r="4.5" style={{ fill: linha.cor }} />
            <Linha x={76} y={linha.y - 4} largura={linha.largura} opacidade={0.45} altura={8} />
          </g>
        ))}
      </svg>
    </div>
  );
}

/** Barra de status do iPhone: hora à esquerda, sinal/wifi/bateria à
 * direita, cada ícone com respiro próprio e sem encostar na ilha. */
function BarraStatus() {
  return (
    <div className="cena3d-status" aria-hidden="true">
      <span className="cena3d-hora">9:41</span>
      <svg viewBox="0 0 52 12" focusable="false">
        {/* sinal */}
        <g fill="currentColor">
          <rect x="0" y="7.2" width="2.8" height="3.8" rx="0.9" />
          <rect x="4" y="5.5" width="2.8" height="5.5" rx="0.9" />
          <rect x="8" y="3.8" width="2.8" height="7.2" rx="0.9" />
          <rect x="12" y="2.1" width="2.8" height="8.9" rx="0.9" opacity="0.35" />
        </g>
        {/* wifi */}
        <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M20.2 4.4a7 7 0 0 1 8.8 0" />
          <path d="M22.5 7.2a4 4 0 0 1 4.2 0" />
        </g>
        <circle cx="24.6" cy="10.1" r="1.2" fill="currentColor" />
        {/* bateria */}
        <rect x="33.5" y="2.3" width="14.5" height="7.4" rx="2.4" fill="none" stroke="currentColor" opacity="0.45" />
        <rect x="35" y="3.8" width="9.5" height="4.4" rx="1.3" fill="currentColor" />
        <path d="M49.6 4.9v2.8a2 2 0 0 0 0-2.8Z" fill="currentColor" opacity="0.45" />
      </svg>
    </div>
  );
}

interface EstadoCena {
  ry: EixoMola;
  rx: EixoMola;
  alvoRy: number;
  alvoRx: number;
  arrastando: boolean;
  inicioX: number;
  inicioY: number;
  baseRy: number;
  baseRx: number;
  ultimoAlvoRy: number;
  ultimoAlvoRx: number;
  ultimoTempo: number;
  quadro: number;
}

export function ArteApresentacao({ passo }: { passo: number }) {
  const Tela = TELAS[passo] ?? TELAS[0];
  const selo = SELOS[passo] ?? SELOS[0];
  const cenaRef = useRef<HTMLDivElement>(null);
  const semMovimento = useRef(false);
  const estado = useRef<EstadoCena>({
    ry: { atual: 0, velocidade: 0 },
    rx: { atual: 0, velocidade: 0 },
    alvoRy: 0,
    alvoRx: 0,
    arrastando: false,
    inicioX: 0,
    inicioY: 0,
    baseRy: 0,
    baseRx: 0,
    ultimoAlvoRy: 0,
    ultimoAlvoRx: 0,
    ultimoTempo: 0,
    quadro: 0,
  });

  useEffect(() => {
    const consulta = window.matchMedia('(prefers-reduced-motion: reduce)');
    semMovimento.current = consulta.matches;
    const aoMudar = () => {
      semMovimento.current = consulta.matches;
    };
    consulta.addEventListener('change', aoMudar);
    const e = estado.current;
    return () => {
      consulta.removeEventListener('change', aoMudar);
      cancelAnimationFrame(e.quadro);
    };
  }, []);

  function aplicar() {
    const cena = cenaRef.current;
    if (!cena) return;
    const e = estado.current;
    cena.style.setProperty('--cena-ry', `${e.ry.atual.toFixed(2)}deg`);
    cena.style.setProperty('--cena-rx', `${e.rx.atual.toFixed(2)}deg`);
  }

  // Laço da mola: só roda enquanto há movimento (arrasto, inércia ou
  // retorno), mexendo só em variáveis de transform — compositor.
  function girar() {
    const e = estado.current;
    if (e.quadro) return;
    const passoQuadro = () => {
      e.quadro = 0;
      if (e.arrastando) {
        // Segue o dedo/mouse com um respiro, sem atraso perceptível.
        e.ry.atual += (e.alvoRy - e.ry.atual) * 0.4;
        e.rx.atual += (e.alvoRx - e.rx.atual) * 0.4;
        aplicar();
        e.quadro = requestAnimationFrame(passoQuadro);
        return;
      }
      const assentouRy = passoMola(e.ry, e.alvoRy);
      const assentouRx = passoMola(e.rx, e.alvoRx);
      aplicar();
      if (!assentouRy || !assentouRx) e.quadro = requestAnimationFrame(passoQuadro);
    };
    e.quadro = requestAnimationFrame(passoQuadro);
  }

  function comecarArrasto(evento: PointerEvent<HTMLDivElement>) {
    // Só botão principal/toque: clique direito abre menu e prenderia
    // a cena no estado de arrasto.
    if (semMovimento.current || evento.button !== 0) return;
    const e = estado.current;
    e.arrastando = true;
    e.inicioX = evento.clientX;
    e.inicioY = evento.clientY;
    e.baseRy = e.ry.atual;
    e.baseRx = e.rx.atual;
    e.ultimoAlvoRy = e.alvoRy;
    e.ultimoAlvoRx = e.alvoRx;
    e.ultimoTempo = evento.timeStamp;
    e.ry.velocidade = 0;
    e.rx.velocidade = 0;
    try {
      evento.currentTarget.setPointerCapture(evento.pointerId);
    } catch {
      // Ponteiro sintético (teste) pode não capturar: o arrasto segue.
    }
    cenaRef.current?.classList.add('arrastando', 'ja-arrastou');
    girar();
  }

  function mover(evento: PointerEvent<HTMLDivElement>) {
    if (semMovimento.current) return;
    const e = estado.current;
    if (e.arrastando) {
      const alvo = alvoDoArrasto(
        e.baseRy,
        e.baseRx,
        evento.clientX - e.inicioX,
        evento.clientY - e.inicioY,
      );
      // Velocidade do arremesso, em graus por quadro (~16 ms).
      const dt = Math.max(1, evento.timeStamp - e.ultimoTempo);
      e.ry.velocidade = limitar(((alvo.ry - e.ultimoAlvoRy) / dt) * 16, 6);
      e.rx.velocidade = limitar(((alvo.rx - e.ultimoAlvoRx) / dt) * 16, 4);
      e.ultimoAlvoRy = alvo.ry;
      e.ultimoAlvoRx = alvo.rx;
      e.ultimoTempo = evento.timeStamp;
      e.alvoRy = alvo.ry;
      e.alvoRx = alvo.rx;
      girar();
      return;
    }
    // Sem arrastar, inclinação leve seguindo o mouse (só mouse: no
    // toque, quem manda é o arrasto e a rolagem da página).
    if (evento.pointerType !== 'mouse') return;
    const cena = cenaRef.current;
    if (!cena) return;
    const caixa = cena.getBoundingClientRect();
    e.alvoRy = ((evento.clientX - caixa.left) / caixa.width - 0.5) * 10;
    e.alvoRx = -((evento.clientY - caixa.top) / caixa.height - 0.5) * 7;
    girar();
  }

  function soltar(evento: PointerEvent<HTMLDivElement>) {
    const e = estado.current;
    if (!e.arrastando) return;
    e.arrastando = false;
    // Parou antes de soltar: sem arremesso fantasma da última velocidade.
    if (evento.timeStamp - e.ultimoTempo > 80) {
      e.ry.velocidade = 0;
      e.rx.velocidade = 0;
    }
    // Volta para a pose diagonal carregando a inércia do arremesso.
    e.alvoRy = 0;
    e.alvoRx = 0;
    cenaRef.current?.classList.remove('arrastando');
    girar();
  }

  function endireitar() {
    const e = estado.current;
    if (e.arrastando) return;
    e.alvoRy = 0;
    e.alvoRx = 0;
    girar();
  }

  return (
    <div
      className="apresentacao-arte"
      aria-hidden="true"
      ref={cenaRef}
      onPointerDown={comecarArrasto}
      onPointerMove={mover}
      onPointerUp={soltar}
      onPointerCancel={soltar}
      onPointerLeave={endireitar}
    >
      <div className="cena3d-palco">
        <JanelaSite />
        <div className="cena3d-flutua">
          <div className="cena3d-celular">
            <span className="cena3d-botao cena3d-acao" />
            <span className="cena3d-botao cena3d-vol-mais" />
            <span className="cena3d-botao cena3d-vol-menos" />
            <span className="cena3d-botao cena3d-ligar" />
            <div className="cena3d-tela">
              <Tela />
              <BarraStatus />
              <span className="cena3d-island" />
              <span className="cena3d-home" />
              <span className="cena3d-vidro" />
            </div>
          </div>
        </div>
        <span className={`cena3d-selo${selo.classe}`}>{selo.texto}</span>
      </div>
      <div className="cena3d-sombra" />
      <span className="cena3d-dica">Arraste para girar</span>
    </div>
  );
}
