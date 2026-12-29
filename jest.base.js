// The jest settings every workspace that renders React Native shares. Each
// one's jest.config.js adds only what is its own.
const path = require('path');

module.exports = {
  preset: 'jest-expo',
  moduleNameMapper: {
    // jsPDF's `exports` name only node and browser, which jest-expo's resolver
    // does not match.
    '^jspdf$': path.join(__dirname, 'node_modules/jspdf/dist/jspdf.umd.min.js'),
    '^jspdf-autotable$': path.join(__dirname, 'node_modules/jspdf-autotable/dist/jspdf.plugin.autotable.js'),
  },
  transformIgnorePatterns: [
    'node_modules/(?!(?:jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg|@snag/.*)',
  ],
  setupFilesAfterEnv: [path.join(__dirname, 'packages/app-core/jest.setup.js')],
};
