import js from '@eslint/js';
import config from './tsconfig.json' with { type: 'json' };

export default [{ files: config.include, rules: js.configs.recommended.rules }];
