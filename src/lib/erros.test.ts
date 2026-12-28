// Regressão 28/12/2026: no iPhone do dono, abrir chamado na conta real
// falhou com "Load failed" cru na tela (anexo) e erro genérico (chamado).
// Causa: fetch rejeitando por rede sem tradução nem nova tentativa.
import { describe, expect, it, vi } from 'vitest';
import { ErroDeRede, ehErroDeRede, mensagemAmigavel, tentarDeNovoSeRede } from './erros';
import { comTimeout } from './supabaseConfig';

describe('erro de rede não chega cru à tela', () => {
  it('reconhece as mensagens cruas dos navegadores', () => {
    expect(ehErroDeRede(new TypeError('Load failed'))).toBe(true); // Safari/iOS
    expect(ehErroDeRede(new TypeError('Failed to fetch'))).toBe(true); // Chrome
    expect(ehErroDeRede(new Error('NetworkError when attempting to fetch resource.'))).toBe(true);
    expect(ehErroDeRede(new ErroDeRede('x'))).toBe(true);
    expect(ehErroDeRede(new Error('sem permissão para esta operação'))).toBe(false);
    expect(ehErroDeRede(null)).toBe(false);
  });

  it('mensagemAmigavel traduz rede e preserva mensagem do domínio', () => {
    expect(mensagemAmigavel(new TypeError('Load failed'), 'fallback')).toMatch(/Sem conexão/);
    expect(mensagemAmigavel(new Error('Você pode anexar até 3 arquivos.'), 'fallback')).toBe(
      'Você pode anexar até 3 arquivos.',
    );
    expect(mensagemAmigavel(undefined, 'Não foi possível anexar o arquivo.')).toBe(
      'Não foi possível anexar o arquivo.',
    );
  });

  it('comTimeout traduz a rejeição de rede com o contexto da operação', async () => {
    await expect(
      comTimeout(Promise.reject(new TypeError('Load failed')), 5_000, 'Não foi possível criar o chamado'),
    ).rejects.toThrow('Não foi possível criar o chamado: sem conexão com o servidor agora');
    await expect(comTimeout(Promise.reject(new TypeError('Load failed')), 5_000)).rejects.toBeInstanceOf(
      ErroDeRede,
    );
    // Erro que não é de rede passa como veio.
    await expect(comTimeout(Promise.reject(new Error('boom')), 5_000)).rejects.toThrow('boom');
  });

  it('tentarDeNovoSeRede: repete uma vez na falha de rede e consegue', async () => {
    const operacao = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new TypeError('Load failed'))
      .mockResolvedValueOnce('ok');
    await expect(tentarDeNovoSeRede(operacao, 0)).resolves.toBe('ok');
    expect(operacao).toHaveBeenCalledTimes(2);
  });

  it('tentarDeNovoSeRede: não repete erro de negócio nem insiste além de uma vez', async () => {
    const negocio = vi.fn<() => Promise<string>>().mockRejectedValue(new Error('sem permissão'));
    await expect(tentarDeNovoSeRede(negocio, 0)).rejects.toThrow('sem permissão');
    expect(negocio).toHaveBeenCalledTimes(1);

    const sempreRede = vi.fn<() => Promise<string>>().mockRejectedValue(new TypeError('Load failed'));
    await expect(tentarDeNovoSeRede(sempreRede, 0)).rejects.toThrow('Load failed');
    expect(sempreRede).toHaveBeenCalledTimes(2);
  });
});
