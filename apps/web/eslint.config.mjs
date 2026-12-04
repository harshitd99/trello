import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { baseConfig } from '../../eslint.config.mjs';

export default tseslint.config(...baseConfig, {
  files: ['src/**/*.{ts,tsx}'],
  extends: [...reactHooks.configs['flat/recommended'], reactRefresh.configs.vite],
});
