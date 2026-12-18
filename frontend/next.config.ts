import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@rukafe/domain'],
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${process.env.API_INTERNAL_URL ?? 'http://localhost:3001'}/api/v1/:path*` }];
  },
};
export default config;
