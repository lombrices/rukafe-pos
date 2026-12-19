import type { NextConfig } from 'next';
import { resolve } from 'node:path';

const config: NextConfig = {
  webpack(config) {
    config.resolve ??= {};
    config.resolve.alias = {
      ...config.resolve.alias,
      '@rukafe/domain/rules': resolve(process.cwd(), '../packages/domain/src/rules'),
      // Igual que rules: usar el fuente TS y no el dist CommonJS, que rompe con Fast Refresh.
      '@rukafe/domain/api$': resolve(process.cwd(), '../packages/domain/src/api.ts'),
      '@rukafe/domain/types$': resolve(process.cwd(), '../packages/domain/src/types.ts'),
    };
    return config;
  },
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${process.env.API_INTERNAL_URL ?? 'http://localhost:3001'}/api/v1/:path*` }];
  },
};
export default config;
