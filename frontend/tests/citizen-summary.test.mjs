import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Use the shipped component, with Vite's JSX compiler, without opening a server.
const source = await readFile(new URL('../src/CitizenUI.jsx', import.meta.url), 'utf8');
const transformed = await transformWithEsbuild(source, 'CitizenUI.jsx', { jsx: 'automatic' });
const code = transformed.code.replace(/from (["'])(react(?:\/jsx-(?:dev-)?runtime)?|react-dom)\1/g,
  (_match, _quote, name) => `from ${JSON.stringify(import.meta.resolve(name))}`);
const { ReportSummary } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

test('citizen summaries render untrusted report text without creating HTML', () => {
  const attack = '<img src=x onerror="alert(document.cookie)"><script>steal()</script>';
  const html = renderToStaticMarkup(createElement(ReportSummary, {
    data: { descripcion_detallada: attack, direccion_exacta: attack, distrito: 'Llorente' },
    mode: 'anonymous', manual: true,
  }));
  assert.ok(html.includes('&lt;img'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes('<script'));
});

test('manual summaries do not imply AI classification or confirmed facts', () => {
  const html = renderToStaticMarkup(createElement(ReportSummary, {
    data: { descripcion_detallada: 'Relato de prueba sin clasificar.', distrito: 'San Joaquin' },
    mode: 'anonymous', manual: true,
  }));
  assert.ok(html.includes('San Joaquín'));
  assert.ok(html.includes('Reporte para revisión del personal'));
  assert.ok(html.includes('Aún sin enviar'));
  assert.ok(html.includes('No solicitado en este formulario'));
  assert.ok(!html.includes('requiere aclaración'));
  assert.ok(!html.includes('Clasificación preliminar sugerida por IA'));
});
