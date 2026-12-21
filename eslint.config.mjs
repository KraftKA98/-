// ГИММИ 164.3.32 (аудит, п. 093): статический анализ JS в CI — только правила-ошибки, которые ловят настоящие
// дефекты (сравнение с собой, дубли ключей, недостижимый код и т. п.). Стиль не проверяется.
// Запуск: npx eslint .  (собранные bundle-*, сторонние и служебные файлы исключены)
export default [
  { ignores: ['bundle-*', 'node_modules/**', 'vendor/**', 'docs/**', 'biznesu/**', 'prodavtsam/**', 'kategorii/**', '**/*.min.js', 'supabase/functions/**', 'supabase/tests/**', 'scripts/**', 'deploy/**'] },
  {
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'script' },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      'no-self-compare': 'error', 'no-dupe-keys': 'error', 'no-duplicate-case': 'error', 'no-dupe-else-if': 'error',
      'no-unreachable': 'error', 'no-sparse-arrays': 'error', 'no-const-assign': 'error',
      'no-unsafe-finally': 'error', 'valid-typeof': 'error', 'use-isnan': 'error', 'no-compare-neg-zero': 'error',
      'no-dupe-class-members': 'error', 'no-unsafe-negation': 'error', 'no-self-assign': 'error', 'getter-return': 'error',
      'no-loss-of-precision': 'error', 'no-constant-binary-expression': 'error', 'no-unsafe-optional-chaining': 'error'
    }
  },
  // Старые модули переопределяют глобальные функции (обёртки) — это считает arch-budget (globalWrappers), а не ESLint.
  { files: ['stt/**/*.js'], languageOptions: { sourceType: 'module' } },
  { files: ['**/*.mjs'], languageOptions: { ecmaVersion: 'latest', sourceType: 'module' }, rules: { 'no-self-compare': 'error', 'no-dupe-keys': 'error', 'no-unreachable': 'error', 'no-const-assign': 'error', 'valid-typeof': 'error', 'use-isnan': 'error' } }
];
