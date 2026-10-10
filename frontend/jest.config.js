const nextJest = require('next/jest')

const createJestConfig = nextJest({
  // Points to Next.js app root
  dir: './',
})

const customJestConfig = {
  // Use jsdom for browser-like environment
  testEnvironment: 'jest-environment-jsdom',

  // Handle @/ path alias
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },

  // Only run tests in __tests__ directory
  testMatch: [
    '**/__tests__/**/*.test.ts',
    '**/__tests__/**/*.test.tsx',
  ],

  // FIXED: was setupFilesAfterFramework (wrong) — correct key is setupFilesAfterEnv
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
}

module.exports = createJestConfig(customJestConfig)