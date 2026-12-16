import js from '@eslint/js'
import globals from 'globals'

// The native player defines its host functions before a script runs.
const host = Object.fromEntries(
  ['blit', 'fill', 'get', 'now', 'read', 'remove', 'resize', 'set', 'traverse', 'write'].map((name) => [
    '__' + name,
    'readonly',
  ]),
)

export default [
  { ignores: ['lib/', 'target/', 'node_modules/', '.hermatic/'] },
  js.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: { 'no-unused-vars': ['error', { ignoreRestSiblings: true }] },
  },
  { files: ['tools/native/**'], languageOptions: { globals: host } },
  {
    // The PWA exporter prepends `game` to the worker it emits.
    files: ['tools/pwa/worker.js'],
    languageOptions: { globals: { ...globals.serviceworker, game: 'readonly' } },
  },
  // Tests use throwing getters to prove a value is never read.
  { files: ['tests/**'], rules: { 'getter-return': 'off' } },
]
