/**
 * Arte dos slides de boas-vindas (8.20.0): cada passo é uma cena
 * desenhada em SVG no próprio código — uma miniatura fiel da tela
 * real daquele passo (formulário de novo chamado, andamento com
 * conversa e avaliação, central de ajuda), na identidade aprovada
 * (emblema headset + azul do microfone) e nos tokens do tema, então
 * claro e escuro acompanham sem imagem externa nem cara de banco de
 * imagem. É decoração: o texto do slide continua sendo a explicação,
 * por isso tudo aqui é aria-hidden.
 */

function Emblema({ x, y, escala = 0.46 }: { x: number; y: number; escala?: number }) {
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

function Fundo() {
  return (
    <g>
      <circle cx="160" cy="104" r="92" className="arte-fundo-azul" opacity="0.5" />
      <circle cx="160" cy="104" r="70" className="arte-fundo-azul" opacity="0.45" />
    </g>
  );
}

function Linha({
  x,
  y,
  largura,
  classe = 'arte-suave',
  opacidade = 0.55,
  altura = 6,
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

/** Passo 1: o formulário de novo chamado, com foto anexada e o pedido na fila. */
function ArteAbrirChamado() {
  return (
    <svg viewBox="0 0 320 212" focusable="false">
      <Fundo />
      <g className="arte-sombra">
        <rect x="72" y="22" width="176" height="168" rx="14" className="arte-cartao" />
      </g>
      <Emblema x={88} y={36} />
      <Linha x={120} y={40} largura={78} classe="arte-texto" opacidade={0.85} altura={8} />
      <Linha x={120} y={53} largura={50} />
      <Linha x={88} y={76} largura={62} opacidade={0.75} />
      <rect x="88" y="86" width="144" height="34" rx="8" className="arte-campo" />
      <Linha x={98} y={95} largura={112} opacidade={0.45} />
      <Linha x={98} y={106} largura={82} opacidade={0.45} />
      {/* foto do erro anexada */}
      <rect x="88" y="128" width="98" height="24" rx="12" className="arte-fundo-azul" />
      <g className="arte-linha-azul" strokeWidth="1.8">
        <rect x="98" y="134" width="14" height="12" rx="2.5" />
        <circle cx="102.5" cy="138" r="1.6" className="arte-primaria" stroke="none" />
        <path d="m99 145 4-4 3 3 2.5-2.5L112 145" />
      </g>
      <Linha x={118} y={137} largura={54} classe="arte-primaria" opacidade={0.65} />
      {/* botão de enviar */}
      <rect x="88" y="160" width="144" height="22" rx="7" className="arte-primaria" />
      <text x="160" y="175" textAnchor="middle" className="arte-rotulo-botao">
        Abrir chamado
      </text>
      {/* selo flutuante: entrou na fila */}
      <g className="arte-flutua arte-sombra">
        <rect x="214" y="48" width="82" height="28" rx="14" className="arte-primaria" />
        <path d="m228 62 4.5 4.5L241 58" fill="none" stroke="var(--sobre-primaria)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <text x="246" y="66" className="arte-rotulo-selo">
          Recebido
        </text>
      </g>
    </svg>
  );
}

/** Passo 2: andamento em linguagem simples, conversa no chamado e avaliação. */
function ArteAcompanhar() {
  return (
    <svg viewBox="0 0 320 212" focusable="false">
      <Fundo />
      <g className="arte-sombra">
        <rect x="54" y="24" width="212" height="162" rx="14" className="arte-cartao" />
      </g>
      {/* linha de andamento */}
      <path d="M84 58h152" stroke="var(--trilha)" strokeWidth="4" strokeLinecap="round" />
      <path d="M84 58h76" className="arte-linha-progresso" strokeWidth="4" strokeLinecap="round" />
      <circle cx="84" cy="58" r="11" className="arte-primaria" />
      <path d="m79.5 58 3.2 3.2L89 55" fill="none" stroke="var(--sobre-primaria)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="160" cy="58" r="11" className="arte-primaria" />
      <circle cx="160" cy="58" r="4" fill="var(--sobre-primaria)" />
      <circle cx="236" cy="58" r="11" className="arte-campo" />
      <text x="84" y="84" textAnchor="middle" className="arte-rotulo">
        Aguardando
      </text>
      <text x="160" y="84" textAnchor="middle" className="arte-rotulo arte-rotulo-atual">
        Sendo atendido
      </text>
      <text x="236" y="84" textAnchor="middle" className="arte-rotulo">
        Resolvido
      </text>
      {/* conversa dentro do chamado */}
      <circle cx="76" cy="112" r="10" className="arte-superficie" />
      <circle cx="76" cy="108.5" r="3.4" className="arte-suave" opacity="0.8" />
      <path d="M69.5 119a6.5 6.5 0 0 1 13 0" className="arte-suave" opacity="0.8" />
      <rect x="92" y="98" width="104" height="30" rx="10" className="arte-superficie" />
      <Linha x={103} y={106} largura={78} opacidade={0.5} />
      <Linha x={103} y={116} largura={52} opacidade={0.5} />
      <rect x="124" y="136" width="104" height="30" rx="10" className="arte-primaria" />
      <Linha x={135} y={144} largura={78} classe="arte-sobre" opacidade={0.85} />
      <Linha x={135} y={154} largura={46} classe="arte-sobre" opacidade={0.85} />
      <circle cx="244" cy="151" r="11" className="arte-primaria" />
      <circle cx="244" cy="147.5" r="3.6" fill="var(--sobre-primaria)" />
      <path d="M237.5 158a6.5 6.5 0 0 1 13 0" fill="var(--sobre-primaria)" />
      {/* avaliação no fim */}
      <g className="arte-flutua arte-sombra">
        <rect x="188" y="176" width="98" height="28" rx="14" className="arte-cartao" />
        {[0, 1, 2, 3, 4].map((i) => (
          <path
            key={i}
            transform={`translate(${204 + i * 16} 190) scale(0.62)`}
            d="M0-9 2.6-3.4 8.6-2.8 4.1 1.3 5.3 7.3 0 4.2-5.3 7.3-4.1 1.3-8.6-2.8-2.6-3.4Z"
            className="arte-ambar"
          />
        ))}
      </g>
    </svg>
  );
}

/** Passo 3: central de ajuda com busca e guias passo a passo. */
function ArteCentralAjuda() {
  const guias = [
    { y: 92, icone: 'chave', largura: 92 },
    { y: 124, icone: 'impressora', largura: 76 },
    { y: 156, icone: 'rede', largura: 84 },
  ] as const;
  return (
    <svg viewBox="0 0 320 212" focusable="false">
      <Fundo />
      <g className="arte-sombra">
        <rect x="54" y="26" width="212" height="164" rx="14" className="arte-cartao" />
      </g>
      {/* busca de guias */}
      <rect x="72" y="42" width="176" height="32" rx="16" className="arte-campo" />
      <circle cx="92" cy="56" r="6" fill="none" className="arte-linha-azul" strokeWidth="2.2" />
      <path d="m96.5 60.5 5 5" className="arte-linha-azul" strokeWidth="2.2" />
      <text x="108" y="62" className="arte-rotulo-busca">
        Ex.: impressora offline
      </text>
      {guias.map((guia) => (
        <g key={guia.icone}>
          <rect x="72" y={guia.y} width="28" height="28" rx="8" className="arte-fundo-azul" />
          {guia.icone === 'chave' && (
            <g fill="none" className="arte-linha-azul" strokeWidth="2">
              <circle cx="82" cy="102" r="4.6" />
              <path d="m85.4 105.4 6.6 6.6M89 109l3-3M92 112l2.6-2.6" />
            </g>
          )}
          {guia.icone === 'impressora' && (
            <g fill="none" className="arte-linha-azul" strokeWidth="2">
              <path d="M79 132v-4h14v4" />
              <rect x="76" y="132" width="20" height="9" rx="2.5" />
              <path d="M80 141v5h12v-5" />
              <circle cx="92.5" cy="136.5" r="1.3" className="arte-primaria" stroke="none" />
            </g>
          )}
          {guia.icone === 'rede' && (
            <g fill="none" className="arte-linha-azul" strokeWidth="2">
              <path d="M77 166a13 13 0 0 1 18 0M80.5 170.5a8 8 0 0 1 11 0" />
              <circle cx="86" cy="175" r="1.8" className="arte-primaria" stroke="none" />
            </g>
          )}
          <Linha x={110} y={guia.y + 4} largura={guia.largura} classe="arte-texto" opacidade={0.75} altura={7} />
          <Linha x={110} y={guia.y + 16} largura={guia.largura - 26} opacidade={0.45} />
          <path
            d={`m231 ${guia.y + 8} 6 6-6 6`}
            fill="none"
            stroke="var(--texto-suave)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      ))}
      {/* selo: quantos guias são de verdade */}
      <g className="arte-flutua arte-sombra">
        <rect x="202" y="12" width="88" height="28" rx="14" className="arte-primaria" />
        <text x="246" y="30" textAnchor="middle" className="arte-rotulo-selo">
          45 guias
        </text>
      </g>
    </svg>
  );
}

const ARTES = [ArteAbrirChamado, ArteAcompanhar, ArteCentralAjuda];

export function ArteApresentacao({ passo }: { passo: number }) {
  const Arte = ARTES[passo] ?? ARTES[0];
  return (
    <div className="apresentacao-arte" aria-hidden="true">
      <Arte />
    </div>
  );
}
