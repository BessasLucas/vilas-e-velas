import { createRoot } from 'react-dom/client';
import { App } from './App.js';

const raiz = document.getElementById('root');
if (raiz) createRoot(raiz).render(<App />);
