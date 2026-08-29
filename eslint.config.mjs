/* One rule, wired into `npm run check`: an identifier that is not declared, imported or a browser
 * global is a build-breaking error.
 *
 * This exists because of a specific night: a rename in the pointerdown handler left one bare `y`
 * behind, every chart pan threw a ReferenceError on the first event, and the deployed site's
 * gestures were "jumpy and glitchy" until someone drove a real touch through the page and read
 * the trap. TypeScript covers src/; the browser client is plain JS, and nothing else static
 * catches an undefined reference in it. No style rules on purpose - this is a tripwire, not a
 * linter. */
import globals from 'globals';

export default [
  {
    files: ['web/**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.es2021 },
    },
    rules: {
      'no-undef': 'error',
    },
  },
];
