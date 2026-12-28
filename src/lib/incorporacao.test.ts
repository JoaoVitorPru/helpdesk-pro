import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bloquearIncorporacao, ehPaginaWidget } from './incorporacao';

describe('incorporação em iframe (clickjacking)', () => {
  it('só widget.html é página feita para embutir', () => {
    expect(ehPaginaWidget('/widget.html')).toBe(true);
    expect(ehPaginaWidget('/helpdesk-pro/widget.html')).toBe(true);
    expect(ehPaginaWidget('/')).toBe(false);
    expect(ehPaginaWidget('/index.html')).toBe(false);
    expect(ehPaginaWidget('/widget')).toBe(false);
    expect(ehPaginaWidget('/widget.html/')).toBe(false);
    // Um segmento de base é o GitHub Pages (/helpdesk-pro/); dois, não.
    expect(ehPaginaWidget('/x/widget.html')).toBe(true);
    expect(ehPaginaWidget('/helpdesk-pro/x/widget.html')).toBe(false);
  });

  it('app embutido bloqueia sempre — hash #/widget não é exceção', () => {
    // Furo fechado na 8.27: embutir /#/widget e trocar o hash para #/
    // abria o app inteiro no iframe (a trava rodava uma vez só).
    expect(bloquearIncorporacao({ embutido: true, pathname: '/' })).toBe(true);
    expect(bloquearIncorporacao({ embutido: true, pathname: '/index.html' })).toBe(true);
    expect(bloquearIncorporacao({ embutido: true, pathname: '/helpdesk-pro/' })).toBe(true);
  });

  it('widget.html embutido e app direto não bloqueiam', () => {
    expect(bloquearIncorporacao({ embutido: true, pathname: '/widget.html' })).toBe(false);
    expect(bloquearIncorporacao({ embutido: true, pathname: '/helpdesk-pro/widget.html' })).toBe(false);
    expect(bloquearIncorporacao({ embutido: false, pathname: '/' })).toBe(false);
    expect(bloquearIncorporacao({ embutido: false, pathname: '/widget.html' })).toBe(false);
  });
});

describe('nginx do Docker e widget.js (v8.27)', () => {
  const nginx = readFileSync('docker/nginx.conf', 'utf8');

  it('só /widget.html libera iframe, com os demais cabeçalhos repetidos', () => {
    const inicio = nginx.indexOf('location = /widget.html {');
    expect(inicio).toBeGreaterThan(-1);
    const bloco = nginx.slice(inicio, nginx.indexOf('\n  }', inicio));
    expect(bloco).toContain("frame-ancestors *");
    expect(bloco).not.toContain('X-Frame-Options');
    expect(bloco).toContain('X-Content-Type-Options "nosniff"');
    expect(bloco).toContain('Referrer-Policy');
    expect(bloco).toContain('Permissions-Policy');
    expect(bloco).toContain("connect-src 'self';");
    // Nunca cair no app: sem widget.html no build é 404, não o index.
    expect(bloco).toContain('try_files $uri =404;');
    expect(bloco).not.toContain('/index.html');
  });

  it('todo o resto continua DENY + frame-ancestors none', () => {
    const semComentarios = nginx.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
    const foraDoWidget = semComentarios.replace(/location = \/widget\.html \{[\s\S]*?\n  \}/, '');
    expect(foraDoWidget).not.toContain('frame-ancestors *');
    expect((foraDoWidget.match(/X-Frame-Options "DENY"/g) ?? []).length).toBeGreaterThanOrEqual(4);
    expect((foraDoWidget.match(/frame-ancestors 'none'/g) ?? []).length).toBeGreaterThanOrEqual(4);
  });

  it('widget.js embute widget.html, não a rota de hash', () => {
    const widgetJs = readFileSync('public/widget.js', 'utf8');
    expect(widgetJs).toContain("base + '/widget.html'");
    expect(widgetJs).not.toContain('/#/widget');
  });
});
