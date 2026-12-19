/*
 * Vercel's entry point: every request goes through here to the Expo Router server
 * (the pages and the src/app/api routes), built by `expo export -p web` into dist/.
 * See https://docs.expo.dev/router/web/server-runtime/ (Hosting on third-party services).
 *
 * The API keys are Vercel environment variables: only this server reads them, and
 * they never reach the website files.
 */
// Node globals for this CommonJS file (the app’s TypeScript setup has no Node types).
declare const module: { exports: unknown };
declare const __dirname: string;

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createRequestHandler } = require('expo-server/adapter/vercel');

module.exports = createRequestHandler({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  build: require('path').join(__dirname, '../dist/server'),
});
