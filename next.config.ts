import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['@sparticuz/chromium', 'puppeteer-core'],
  outputFileTracingIncludes: {
    '/api/pdf/**/*': [
      './node_modules/@sparticuz/chromium/**/*',
      './public/assets/**/*'
    ],
    '/api/pdf/[santriId]': [
      './node_modules/@sparticuz/chromium/**/*',
      './public/assets/**/*'
    ],
    '/api/pdf/batch': [
      './node_modules/@sparticuz/chromium/**/*',
      './public/assets/**/*'
    ]
  },
  images: {
    unoptimized: true
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb'
    }
  }
};

export default nextConfig;
