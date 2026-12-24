// Presença/collision (onda 1): heartbeat no localStorage + BroadcastChannel
// entre abas/perfis do mesmo navegador. Entre aparelhos, a conta real usa o
// Supabase Realtime Presence (passo em supabase/v10.sql). Regras em lib/fila.ts.
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { Usuario } from './lib/domain';
import { presencasAtivas, textoPresenca, type AcaoPresenca, type RegistroPresenca } from './lib/fila';

// ---------------------------------------------------------------------------

const CHAVE_PRESENCA = 'helpdesk-pro-presenca-v1';
const CANAL_PRESENCA = 'helpdesk-pro-presenca';

function lerPresencas(): RegistroPresenca[] {
  try {
    const bruto = JSON.parse(localStorage.getItem(CHAVE_PRESENCA) ?? '[]') as unknown;
    return Array.isArray(bruto) ? (bruto as RegistroPresenca[]) : [];
  } catch {
    return [];
  }
}

/**
 * Anuncia "estou neste chamado" e devolve o aviso de colisão (ou null).
 * `respondendo` vem do campo de resposta do detalhe.
 */
export function usePresenca(chamadoId: string | null, usuario: Usuario | null): {
  aviso: string | null;
  setRespondendo: (v: boolean) => void;
} {
  const sessao = useId();
  const [respondendo, setRespondendo] = useState(false);
  const [registros, setRegistros] = useState<RegistroPresenca[]>(() => lerPresencas());
  const [agora, setAgora] = useState(() => new Date());

  useEffect(() => {
    if (!chamadoId || !usuario) return;
    const minhaSessao = sessao;
    const acao: AcaoPresenca = respondendo ? 'respondendo' : 'vendo';
    const anunciar = () => {
      const meu: RegistroPresenca = {
        chamadoId,
        nome: usuario.nome,
        papel: usuario.papel,
        acao,
        em: new Date().toISOString(),
        sessao,
      };
      try {
        const outros = lerPresencas().filter(
          (r) => r.sessao !== minhaSessao && Date.now() - new Date(r.em).getTime() < 120_000,
        );
        localStorage.setItem(CHAVE_PRESENCA, JSON.stringify([...outros, meu].slice(-100)));
      } catch { /* storage cheio: presença é aviso, não dado */ }
      try {
        const canal = new BroadcastChannel(CANAL_PRESENCA);
        canal.postMessage(meu);
        canal.close();
      } catch { /* sem BroadcastChannel, o storage event cobre */ }
    };
    anunciar();
    const timer = setInterval(() => {
      anunciar();
      setAgora(new Date());
      setRegistros(lerPresencas());
    }, 15_000);
    const aoMudar = (e: StorageEvent) => {
      if (e.key === CHAVE_PRESENCA) setRegistros(lerPresencas());
    };
    window.addEventListener('storage', aoMudar);
    let canal: BroadcastChannel | null = null;
    try {
      canal = new BroadcastChannel(CANAL_PRESENCA);
      canal.onmessage = () => setRegistros(lerPresencas());
    } catch { /* idem */ }
    return () => {
      clearInterval(timer);
      window.removeEventListener('storage', aoMudar);
      canal?.close();
      try {
        localStorage.setItem(
          CHAVE_PRESENCA,
          JSON.stringify(lerPresencas().filter((r) => r.sessao !== minhaSessao)),
        );
      } catch { /* idem */ }
    };
  }, [chamadoId, usuario, respondendo, sessao]);

  const aviso = useMemo(() => {
    if (!chamadoId || !usuario) return null;
    return textoPresenca(presencasAtivas(registros, chamadoId, usuario.nome, agora));
  }, [registros, chamadoId, usuario, agora]);

  const setResp = useCallback((v: boolean) => setRespondendo(v), []);
  return { aviso, setRespondendo: setResp };
}

