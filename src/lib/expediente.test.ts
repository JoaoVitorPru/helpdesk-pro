import { describe, expect, it } from 'vitest';
import {
  EXPEDIENTE_PADRAO,
  chaveData,
  dataDaChave,
  descreverExpediente,
  ehDiaUtil,
  ehHorarioUtil,
  feriadoDoDia,
  feriadosNacionais,
  minutosUteisEntre,
  pascoa,
  proximoInicioExpediente,
  rotuloRetomada,
  somarMinutosUteis,
  validarExpediente,
  type Expediente,
} from './expediente';
import { local } from './fabricaTeste';

const SEM_FERIADOS: Expediente = { ...EXPEDIENTE_PADRAO, feriados: [] };

describe('datas e Páscoa', () => {
  it('chaveData/dataDaChave fazem ida e volta no fuso local', () => {
    expect(chaveData(local(2026, 3, 9))).toBe('2026-03-09');
    expect(dataDaChave('2026-03-09')?.getDate()).toBe(9);
    expect(dataDaChave('2026-02-30')).toBeNull();
    expect(dataDaChave('09/03/2026')).toBeNull();
  });

  it('calcula a Páscoa de 2026 e 2027', () => {
    expect(chaveData(pascoa(2026))).toBe('2026-04-05');
    expect(chaveData(pascoa(2027))).toBe('2027-03-28');
  });

  it('feriados móveis derivam da Páscoa; Carnaval e Corpus Christi vêm desligados', () => {
    const f26 = feriadosNacionais(2026);
    const porNome = (n: string) => f26.find((f) => f.nome === n);
    expect(porNome('Sexta-feira Santa')?.data).toBe('2026-04-03');
    expect(porNome('Carnaval (terça)')).toMatchObject({ data: '2026-02-17', ativo: false, tipo: 'facultativo' });
    expect(porNome('Corpus Christi')).toMatchObject({ data: '2026-06-04', ativo: false });
    expect(porNome('Dia Nacional de Zumbi e da Consciência Negra')?.data).toBe('2026-11-20');
    expect(f26.filter((f) => f.tipo === 'nacional')).toHaveLength(10);
    expect(feriadosNacionais(2027).find((f) => f.nome === 'Sexta-feira Santa')?.data).toBe('2027-03-26');
  });

  it('o expediente padrão cobre do ano anterior a dois anos à frente, em ordem', () => {
    const ano = new Date().getFullYear();
    const datas = EXPEDIENTE_PADRAO.feriados.map((f) => f.data);
    expect(datas[0]).toBe(`${ano - 1}-01-01`);
    expect(datas.at(-1)).toBe(`${ano + 2}-12-25`);
    expect([...datas].sort()).toEqual(datas);
  });
});

describe('dia e horário útil', () => {
  it('fim de semana não é dia útil', () => {
    expect(ehDiaUtil(local(2026, 3, 7), EXPEDIENTE_PADRAO)).toBe(false); // sábado
    expect(ehDiaUtil(local(2026, 3, 8), EXPEDIENTE_PADRAO)).toBe(false); // domingo
    expect(ehDiaUtil(local(2026, 3, 9), EXPEDIENTE_PADRAO)).toBe(true); // segunda
  });

  it('feriado ativo pausa; feriado desligado não', () => {
    const tiradentes = local(2026, 4, 21, 10); // terça
    expect(feriadoDoDia(tiradentes, EXPEDIENTE_PADRAO)?.nome).toBe('Tiradentes');
    expect(ehHorarioUtil(tiradentes, EXPEDIENTE_PADRAO)).toBe(false);
    const carnaval = local(2026, 2, 17, 10);
    expect(feriadoDoDia(carnaval, EXPEDIENTE_PADRAO)).toBeNull();
    expect(ehHorarioUtil(carnaval, EXPEDIENTE_PADRAO)).toBe(true);
  });

  it('início é inclusivo e fim exclusivo', () => {
    expect(ehHorarioUtil(local(2026, 3, 9, 8, 0), EXPEDIENTE_PADRAO)).toBe(true);
    expect(ehHorarioUtil(local(2026, 3, 9, 7, 59), EXPEDIENTE_PADRAO)).toBe(false);
    expect(ehHorarioUtil(local(2026, 3, 9, 18, 0), EXPEDIENTE_PADRAO)).toBe(false);
  });
});

describe('minutosUteisEntre', () => {
  it('conta só a parte dentro do expediente', () => {
    expect(minutosUteisEntre(local(2026, 3, 9, 7), local(2026, 3, 9, 9), EXPEDIENTE_PADRAO)).toBe(60);
    expect(minutosUteisEntre(local(2026, 3, 9, 17), local(2026, 3, 9, 22), EXPEDIENTE_PADRAO)).toBe(60);
  });

  it('virada de dia: noite não conta', () => {
    expect(minutosUteisEntre(local(2026, 3, 9, 17), local(2026, 3, 10, 9), EXPEDIENTE_PADRAO)).toBe(120);
  });

  it('fim de semana inteiro não conta', () => {
    // sexta 17h → segunda 9h = 1h de sexta + 1h de segunda
    expect(minutosUteisEntre(local(2026, 3, 6, 17), local(2026, 3, 9, 9), EXPEDIENTE_PADRAO)).toBe(120);
  });

  it('feriado no meio é pulado', () => {
    // segunda 20/04 17h → quarta 22/04 9h, com Tiradentes na terça
    expect(minutosUteisEntre(local(2026, 4, 20, 17), local(2026, 4, 22, 9), EXPEDIENTE_PADRAO)).toBe(120);
    expect(minutosUteisEntre(local(2026, 4, 20, 17), local(2026, 4, 22, 9), SEM_FERIADOS)).toBe(120 + 600);
  });

  it('intervalo invertido ou expediente inválido dão zero', () => {
    expect(minutosUteisEntre(local(2026, 3, 9, 12), local(2026, 3, 9, 10), EXPEDIENTE_PADRAO)).toBe(0);
    expect(minutosUteisEntre(local(2026, 3, 9, 8), local(2026, 3, 9, 12), { ...EXPEDIENTE_PADRAO, dias: [] })).toBe(0);
  });
});

describe('somarMinutosUteis', () => {
  it('dentro do mesmo dia', () => {
    expect(somarMinutosUteis(local(2026, 3, 9, 9), 120, EXPEDIENTE_PADRAO)).toEqual(local(2026, 3, 9, 11));
  });

  it('aberto fora do expediente começa a contar no próximo início', () => {
    expect(somarMinutosUteis(local(2026, 3, 9, 22), 30, EXPEDIENTE_PADRAO)).toEqual(local(2026, 3, 10, 8, 30));
  });

  it('atravessa o fim de semana', () => {
    // sexta 17h + 4h úteis = 1h na sexta + 3h na segunda
    expect(somarMinutosUteis(local(2026, 3, 6, 17), 240, EXPEDIENTE_PADRAO)).toEqual(local(2026, 3, 9, 11));
  });

  it('atravessa feriado (Natal de 2026 numa sexta)', () => {
    // quinta 24/12 17h + 2h → 1h na quinta, sexta é Natal, segunda 28/12 9h
    expect(somarMinutosUteis(local(2026, 12, 24, 17), 120, EXPEDIENTE_PADRAO)).toEqual(local(2026, 12, 28, 9));
  });

  it('é o inverso de minutosUteisEntre', () => {
    const ini = local(2026, 4, 17, 15, 20);
    const fim = somarMinutosUteis(ini, 1500, EXPEDIENTE_PADRAO);
    expect(minutosUteisEntre(ini, fim, EXPEDIENTE_PADRAO)).toBe(1500);
  });

  it('sem expediente válido cai no relógio corrido', () => {
    const ini = local(2026, 3, 7, 10);
    expect(somarMinutosUteis(ini, 60, { ...EXPEDIENTE_PADRAO, dias: [] })).toEqual(local(2026, 3, 7, 11));
  });
});

describe('próximo início, rótulos e validação', () => {
  it('proximoInicioExpediente', () => {
    expect(proximoInicioExpediente(local(2026, 3, 7, 10), EXPEDIENTE_PADRAO)).toEqual(local(2026, 3, 9, 8));
    const dentro = local(2026, 3, 9, 10);
    expect(proximoInicioExpediente(dentro, EXPEDIENTE_PADRAO)).toBe(dentro);
  });

  it('descreverExpediente', () => {
    expect(descreverExpediente(EXPEDIENTE_PADRAO)).toBe('Seg–Sex, 8h–18h');
    expect(descreverExpediente({ ...EXPEDIENTE_PADRAO, dias: [1, 3, 5], inicio: 450, fim: 1050 })).toBe(
      'Seg, Qua, Sex, 7h30–17h30',
    );
  });

  it('rotuloRetomada', () => {
    const agora = local(2026, 3, 9, 20);
    expect(rotuloRetomada(local(2026, 3, 10, 8), agora)).toMatch(/^amanhã 08:00$/);
    expect(rotuloRetomada(local(2026, 3, 9, 21), agora)).toMatch(/^hoje 21:00$/);
    expect(rotuloRetomada(local(2026, 3, 12, 8), agora)).toMatch(/^qui 12\/03 08:00$/);
  });

  it('validarExpediente', () => {
    expect(validarExpediente(EXPEDIENTE_PADRAO)).toBeNull();
    expect(validarExpediente({ ...EXPEDIENTE_PADRAO, dias: [] })).toMatch(/pelo menos um dia/);
    expect(validarExpediente({ ...EXPEDIENTE_PADRAO, inicio: 600, fim: 600 })).toMatch(/depois do início/);
  });
});
