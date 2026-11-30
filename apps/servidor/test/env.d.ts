import type { D1Migration } from 'cloudflare:test';
import type { Env as AmbienteServidor } from '../src/tipos.js';

declare global {
  namespace Cloudflare {
    interface Env extends AmbienteServidor {
      TEST_MIGRATIONS: D1Migration[];
    }
  }
}
