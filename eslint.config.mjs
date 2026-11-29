import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';

const __dirname = dirname(fileURLToPath(import.meta.url));
const compat = new FlatCompat({ baseDirectory: __dirname });

const eslintConfig = [
  {
    ignores: [
      'node_modules/**',
      '.next/**',
      '.next-dev/**',
      'out/**',
      'next-env.d.ts',
      'public/pdf.worker.min.mjs',
      'playwright-report/**',
      'test-results/**',
    ],
  },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      eqeqeq: ['error', 'always'],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      // Sécurité (audit L4) : la CSP garde script-src 'unsafe-inline' (voir next.config.ts) ;
      // ces règles interdisent tout puits HTML / d'évaluation par lequel un texte du PDF
      // pourrait devenir du code. Les textes s'affichent uniquement en nœuds texte React.
      'react/no-danger': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      'no-restricted-properties': [
        'error',
        { property: 'innerHTML', message: 'Puits XSS interdit : utilisez textContent ou React.' },
        { property: 'outerHTML', message: 'Puits XSS interdit.' },
        { property: 'insertAdjacentHTML', message: 'Puits XSS interdit.' },
        { property: 'createContextualFragment', message: 'Puits XSS interdit.' },
        { object: 'document', property: 'write', message: 'Puits XSS interdit.' },
        { object: 'document', property: 'writeln', message: 'Puits XSS interdit.' },
      ],
    },
  },
  {
    files: ['scripts/**'],
    rules: { 'no-console': 'off' },
  },
];

export default eslintConfig;
