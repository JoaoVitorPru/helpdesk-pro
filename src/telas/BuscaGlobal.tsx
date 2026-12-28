import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { BookOpen, Clock, SearchX, Settings, Ticket } from 'lucide-react';
import {
  buscaGlobal,
  buscarChamadosGlobal,
  type Artigo,
  type Chamado,
  type ResultadoBusca,
} from '../lib/domain';
import { EstadoVazio, Modal } from '../componentes';

const MAX_RECENTES = 5;

export interface TelaBuscavel {
  id: string;
  titulo: string;
  detalhe: string;
  /** Sinônimos de seção (ex.: retenção, MFA, OLA) que levam a esta tela. */
  termos?: string;
}

type ItemBusca = ResultadoBusca | { tipo: 'tela'; id: string; titulo: string; detalhe: string };

/** Sinônimos para achar configuração escondida pela busca rápida. */
const TERMOS_TELA: Record<string, string> = {
  expediente: 'sla horario feriado meta prazo ola aguardando solicitante',
  campos: 'campo personalizado formulario informacao extra',
  retencao: 'lgpd arquivar anonimizar apagar fechado antigo',
  assistente: 'ia resumo sugestao mascara pii',
  seguranca: 'mfa autenticador duas etapas codigo qr',
  perfil: 'foto nome senha tema aparencia claro escuro',
  aplicativo: 'instalar pwa notificacao aparelho offline iphone android',
  privacidade: 'lgpd meus dados exportar apagar titular',
  integracoes: 'api webhook widget marketplace disparos',
  automacao: 'regra triagem log roteamento distribuicao',
  equipes: 'fila distribuicao automatica roteamento habilidade',
  conhecimento: 'base artigo governanca validade lacuna',
  catalogo: 'servico formulario aprovacao sla servico',
  relatorios: 'csv pdf imprimir qualidade nps ces satisfacao',
  backup: 'restaurar exportar arquivo',
  permissoes: 'cargo matriz permissao acesso',
  macros: 'resposta pronta modelo texto',
  importar: 'csv planilha lote',
  status: 'pagina publica incidente servico fora do ar',
};


const normalizar = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function lerRecentes(chave: string | undefined): ResultadoBusca[] {
  if (!chave) return [];
  try {
    const bruto = JSON.parse(localStorage.getItem(chave) ?? '[]') as unknown;
    if (!Array.isArray(bruto)) return [];
    return bruto
      .filter(
        (r): r is ResultadoBusca =>
          Boolean(r) && typeof r === 'object' &&
          ((r as ResultadoBusca).tipo === 'chamado' || (r as ResultadoBusca).tipo === 'artigo') &&
          typeof (r as ResultadoBusca).id === 'string' &&
          typeof (r as ResultadoBusca).titulo === 'string',
      )
      .slice(0, MAX_RECENTES)
      .map((r) => ({ ...r, detalhe: typeof r.detalhe === 'string' ? r.detalhe : '' }));
  } catch {
    return [];
  }
}

export function BuscaGlobal({
  chamados,
  artigos,
  onFechar,
  onEscolher,
  incluirNotasInternas = false,
  chaveRecentes,
  onVerTodos,
  telas = [],
  onEscolherTela,
}: {
  chamados: Chamado[];
  artigos: Artigo[];
  onFechar: () => void;
  onEscolher: (r: ResultadoBusca) => void;
  /** Técnico busca também nas notas internas; solicitante, nunca. */
  incluirNotasInternas?: boolean;
  /** Recentes separados por escopo + pessoa (não vazam entre contas na mesma aba). */
  chaveRecentes?: string;
  /** "Ver todos na fila": aplica o termo como busca da fila. Só onde há fila. */
  onVerTodos?: (termo: string) => void;
  /** Telas/configurações que o cargo enxerga (índice de configurações). */
  telas?: TelaBuscavel[];
  onEscolherTela?: (id: string) => void;
}) {
  const [termo, setTermo] = useState('');
  const [indice, setIndice] = useState(0);
  const idLista = useId();
  const [termoDebounced, setTermoDebounced] = useState('');
  useEffect(() => { const t = setTimeout(() => setTermoDebounced(termo), 150); return () => clearTimeout(t); }, [termo]);
  const opcoes = useMemo(() => ({ incluirNotasInternas }), [incluirNotasInternas]);
  const resultados = useMemo(
    () => buscaGlobal(chamados, artigos, termoDebounced, 8, opcoes),
    [chamados, artigos, termoDebounced, opcoes],
  );
  const totalChamados = useMemo(
    () => (termoDebounced.trim() ? buscarChamadosGlobal(chamados, termoDebounced, opcoes).length : 0),
    [chamados, termoDebounced, opcoes],
  );
  const exibidosChamados = resultados.filter((r) => r.tipo === 'chamado').length;
  const telasAchadas: ItemBusca[] = useMemo(() => {
    const t = normalizar(termoDebounced.trim());
    if (!t || !onEscolherTela) return [];
    return telas
      .filter((x) => normalizar(`${x.titulo} ${x.detalhe} ${x.termos ?? TERMOS_TELA[x.id] ?? ''}`).includes(t))
      .slice(0, 4)
      .map((x) => ({ tipo: 'tela' as const, id: x.id, titulo: x.titulo, detalhe: x.detalhe }));
  }, [telas, termoDebounced, onEscolherTela]);
  const [recentes] = useState(() => lerRecentes(chaveRecentes));
  // Recente de chamado que não existe mais (ou saiu do alcance) não aparece.
  const recentesValidos = recentes.filter(
    (r) => r.tipo === 'artigo' ? artigos.some((a) => a.id === r.id) : chamados.some((c) => c.id === r.id),
  );
  const mostrandoRecentes = !termo.trim() && recentesValidos.length > 0;
  const lista: ItemBusca[] = mostrandoRecentes ? recentesValidos : [...telasAchadas, ...resultados];
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => { campo.current?.focus(); }, []);
  const ativo = Math.min(indice, Math.max(0, lista.length - 1));

  function escolher(r: ItemBusca) {
    if (r.tipo === 'tela') { onEscolherTela?.(r.id); return; }
    if (chaveRecentes) {
      try {
        const novos = [r, ...lerRecentes(chaveRecentes).filter((x) => !(x.tipo === r.tipo && x.id === r.id))]
          .slice(0, MAX_RECENTES);
        localStorage.setItem(chaveRecentes, JSON.stringify(novos));
      } catch { /* recente é conveniência; falhar não bloqueia abrir */ }
    }
    onEscolher(r);
  }

  function aoTeclar(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndice((ativo + 1) % Math.max(1, lista.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndice((ativo - 1 + lista.length) % Math.max(1, lista.length));
    } else if (e.key === 'Enter' && lista[ativo]) {
      e.preventDefault();
      escolher(lista[ativo]);
    }
  }

  return (
    <Modal titulo="Busca rápida" onFechar={onFechar}>
      <input
        ref={campo}
        data-autofocus
        autoFocus
        maxLength={120}
        type="search"
        role="combobox"
        aria-expanded={lista.length > 0}
        aria-controls={idLista}
        aria-activedescendant={lista[ativo] ? `${idLista}-${ativo}` : undefined}
        aria-label={telas.length ? "Buscar chamados, artigos e configurações" : "Buscar chamados e artigos"}
        placeholder={telas.length ? "Código, título, pessoa, artigo ou configuração…" : "Código, título, pessoa ou palavra da conversa…"}
        value={termo}
        onChange={(e) => {
          setTermo(e.target.value);
          setIndice(0);
        }}
        onKeyDown={aoTeclar}
      />
      {mostrandoRecentes && <p className="texto-suave dica-busca">Abertos há pouco por você</p>}
      <ul id={idLista} role="listbox" className="resultados-busca" aria-label={mostrandoRecentes ? 'Recentes' : 'Resultados'}>
        {lista.map((r, i) => (
          <li
            key={`${r.tipo}-${r.id}`}
            id={`${idLista}-${i}`}
            role="option"
            aria-selected={i === ativo}
            className={i === ativo ? 'ativo' : ''}
            onMouseEnter={() => setIndice(i)}
            onClick={() => escolher(r)}
          >
            <span className={`badge ${r.tipo === 'chamado' ? 'status-aberto' : 'status-resolvido'}`}>
              {mostrandoRecentes
                ? <Clock size={12} className="icone" />
                : r.tipo === 'chamado' ? <Ticket size={12} className="icone" /> : r.tipo === 'tela' ? <Settings size={12} className="icone" /> : <BookOpen size={12} className="icone" />}
              {r.tipo === 'chamado' ? 'Chamado' : r.tipo === 'tela' ? 'Tela' : 'Artigo'}
            </span>
            <span>
              <strong>{r.titulo}</strong>
              <small className="texto-suave bloco">{r.detalhe}</small>
            </span>
          </li>
        ))}
      </ul>
      {termo.trim() && lista.length === 0 && (
        <EstadoVazio
          compacto
          icone={SearchX}
          titulo={`Nada encontrado para “${termo.trim()}”`}
          texto={telas.length ? "Busque pelo código (CH-1048), título, pessoa, artigo ou nome de uma configuração (ex.: retenção, campos, assistente)." : "Busque pelo código (CH-1048 ou ch1048), parte do título, nome da pessoa ou uma palavra da descrição e da conversa."}
        />
      )}
      {onVerTodos && termo.trim() && totalChamados > exibidosChamados && (
        <button type="button" className="link-acao busca-ver-todos" onClick={() => onVerTodos(termo.trim())}>
          Ver os {totalChamados} chamados na fila
        </button>
      )}
      {!termo.trim() && !mostrandoRecentes && (
        <p className="texto-suave dica-busca">Digite para buscar. Use ↑ ↓ para navegar e Enter para abrir.</p>
      )}
    </Modal>
  );
}
