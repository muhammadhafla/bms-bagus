const nextConfig = require('eslint-config-next');
const prettierConfig = require('eslint-config-prettier');

module.exports = [
  {
    ignores: ['.agents/**', 'public/sw.js', 'coverage/**', 'playwright-report/**', 'test-results/**'],
  },
  ...nextConfig,
  prettierConfig,
  {
    rules: {
      'react-hooks/set-state-in-effect': 'error',
    },
  },
  {
    files: ['e2e/**/*.ts', 'playwright.config.ts'],
    rules: {
      'react-hooks/rules-of-hooks': 'off',
    },
  },
  {
    files: ['app/**/*.{ts,tsx}', 'components/**/*.{ts,tsx}'],
    ignores: [
      '**/*.test.{ts,tsx}',
      'components/ui/ConfirmDialog.tsx',
      'components/ui/ConfirmProvider.tsx',
    ],
    rules: {
      'no-alert': 'error',
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@/components/ui/ConfirmDialog',
              message:
                'Import ConfirmDialog atau useConfirm dari "@/components/ui" agar jalur import tetap terpusat.',
            },
          ],
        },
      ],
    },
  },
];
