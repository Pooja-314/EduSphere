import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@edusphere/shared-types', '@edusphere/validation', '@edusphere/shared-config'],
};

export default nextConfig;
