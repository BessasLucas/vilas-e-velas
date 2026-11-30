import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'node_modules/**',
      '.claude/**',
      'dist/**',
      '**/dist/**',
      '**/.wrangler/**',
      'coverage/**',
      'apps/web/test/resultados/**',
      'apps/web/test/relatorio/**',
      'index.html',
      'atlas.html',
      'js/**',
      'expedicao/**',
      'online/**',
      'css/**',
      'assets/**',
      'img/**',
      'scripts/**',
      '*.js',
      '*.css',
    ],
  },
  {
    files: ['packages/**/*.ts', 'apps/**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      globals: {
        ...globals.es2022,
        ...globals.node,
        ...globals.browser,
        ...globals.worker,
      },
    },
  },
  {
    files: ['packages/motor/src/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        'Date',
        'crypto',
        'window',
        'document',
        'fetch',
        'process',
        'setTimeout',
        'setInterval',
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use o gerador guardado no estado.' },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(?!\\.\\.?/|@vivelas/(?:conteudo|protocolo)$)',
              message:
                'O motor só pode importar dentro do pacote, @vivelas/conteudo ou @vivelas/protocolo.',
            },
          ],
        },
      ],
    },
  },
);
