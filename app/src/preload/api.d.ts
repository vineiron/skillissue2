import type { Skillissue2Api } from './index';

declare global {
  interface Window {
    skillissue2: Skillissue2Api;
  }
}

export {};
