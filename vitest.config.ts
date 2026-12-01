import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    pool: 'threads',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      include: [
        'middleware.ts',
        'lib/api/auth-guard.ts',
        'lib/api/inventory.ts',
        'lib/api/kas.ts',
        'lib/api/ledger.ts',
        'lib/api/pembelian.ts',
        'lib/api/penjualan.ts',
        'lib/api/return.ts',
        'lib/api/stockAdjustment.ts',
        'lib/api/stockOpname.ts',
        'lib/api/utils.ts',
        'lib/api/warehouse.ts',
        'lib/auth.ts',
        'lib/fetchApi.ts',
        'lib/push.ts',
        'lib/store.ts',
        'lib/store/useTransferStore.ts',
        'lib/utils.ts',
        'lib/validation.ts',
        'app/api/**/route.{ts,tsx}',
        'app/api/_handlers/**/*.{ts,tsx}',
      ],
      thresholds: {
        'middleware.ts': {
          lines: 80,
          functions: 80,
        },
        'lib/api/auth-guard.ts': {
          lines: 80,
          functions: 80,
        },
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'server',
          environment: 'node',
          setupFiles: ['./vitest.setup.node.ts'],
          include: [
            'middleware.test.ts',
            'lib/api/**/*.test.ts',
            'app/api/**/*.test.ts',
            'lib/validation.test.ts',
            'lib/utils.test.ts',
            'lib/__tests__/queryKeys.test.ts',
            'lib/__tests__/utils.wib.test.ts',
            'lib/__tests__/push.test.ts',
            'lib/utils/barcode-generator.test.ts',
            'lib/constants/navigation.test.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'ui',
          environment: 'jsdom',
          setupFiles: ['./vitest.setup.ts'],
          include: ['**/*.test.{ts,tsx}'],
          exclude: [
            'node_modules/**',
            '.next/**',
            'e2e/**',
            'middleware.test.ts',
            'lib/api/**/*.test.ts',
            'app/api/**/*.test.ts',
            'lib/validation.test.ts',
            'lib/utils.test.ts',
            'lib/__tests__/queryKeys.test.ts',
            'lib/__tests__/utils.wib.test.ts',
            'lib/__tests__/push.test.ts',
            'lib/utils/barcode-generator.test.ts',
            'lib/constants/navigation.test.ts',
          ],
        },
      },
    ],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './'),
    },
  },
});
