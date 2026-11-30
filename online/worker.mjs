import { atender } from './salas.mjs';

export default {
  async fetch(request, env) {
    const {pathname} = new URL(request.url);
    if (pathname === '/api/salas' || pathname.startsWith('/api/salas/')) {
      return atender(request, env.DB);
    }
    return env.ASSETS.fetch(request);
  }
};
