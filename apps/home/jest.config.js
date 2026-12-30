const path = require('path');

const base = require('../../jest.base');

module.exports = {
  ...base,
  moduleNameMapper: {
    ...base.moduleNameMapper,
    // Its `exports` leave out the bundled build the app fetches. Metro reads the file anyway; jest will not.
    '^@cantoo/pdf-lib/dist/pdf-lib.min.js$': path.join(__dirname, '../../node_modules/@cantoo/pdf-lib/dist/pdf-lib.min.js'),
  },
  setupFilesAfterEnv: [...base.setupFilesAfterEnv, '<rootDir>/src/test/configure.ts'],
  testMatch: ['<rootDir>/src/**/*.test.ts', '<rootDir>/src/**/*.test.tsx'],
};
