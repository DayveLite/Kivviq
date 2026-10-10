/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  // Required for Docker multi-stage build
  output: 'standalone',

  typescript: {
    tsconfigPath: './tsconfig.json'
  }
}

module.exports = nextConfig
