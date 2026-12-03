import { afterEach, describe, expect, it, vi } from 'vitest';
import { enSegundoPlano } from './en-segundo-plano.js';

const CONTEXTO = Symbol.for('@vercel/request-context');
const global = globalThis as unknown as Record<symbol, unknown>;

describe('enSegundoPlano', () => {
  afterEach(() => {
    delete global[CONTEXTO];
  });

  it('en Vercel entrega la tarea a la función para que no se suspenda antes de terminar', () => {
    const waitUntil = vi.fn();
    global[CONTEXTO] = { get: () => ({ waitUntil }) };
    const tarea = Promise.resolve();

    enSegundoPlano(tarea);

    expect(waitUntil).toHaveBeenCalledWith(tarea);
  });

  it('fuera de Vercel no falla', () => {
    expect(() => enSegundoPlano(Promise.resolve())).not.toThrow();
  });
});
