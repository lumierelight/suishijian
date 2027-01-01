/// <reference types="vite/client" />

import type { SuishiApi } from '../shared/types';

declare global {
  interface Window {
    suishi: SuishiApi;
  }
}

export {};
