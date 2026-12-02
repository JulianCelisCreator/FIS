import { waitUntil } from '@vercel/functions';

/**
 * Deja una tarea corriendo sin demorar la respuesta. En Vercel la función puede
 * suspenderse apenas responde: waitUntil la mantiene viva hasta que la tarea
 * termine. Fuera de Vercel no hace nada y la tarea sigue su curso normal.
 * La tarea debe manejar sus propios errores.
 */
export function enSegundoPlano(tarea: Promise<unknown>): void {
  waitUntil(tarea);
}
