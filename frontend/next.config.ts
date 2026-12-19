import type { NextConfig } from 'next';
import { resolve } from 'node:path';

const config: NextConfig = {
  webpack(config) {
    config.resolve ??= {};
    config.resolve.alias = {
      ...config.resolve.alias,
      '@rukafe/domain/rules': resolve(process.cwd(), '../packages/domain/src/rules'),
    };
    return config;
  },
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${process.env.API_INTERNAL_URL ?? 'http://localhost:3001'}/api/v1/:path*` }];
  },
};
export default config;
