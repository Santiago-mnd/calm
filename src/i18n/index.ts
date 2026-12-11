import { en } from './en';
import { es } from './es';
import type { AmbientCopy, Copy, Locale } from './types';

export type { AmbientCopy, Copy, Locale };

const copies: Record<Locale, Copy> = { es, en };

export const locales: readonly Locale[] = ['es', 'en'];

export const homePaths: Record<Locale, string> = { es: '/', en: '/en/' };

export function copyFor(locale: Locale): Copy {
  return copies[locale];
}

export function otherLocale(locale: Locale): Locale {
  return locale === 'es' ? 'en' : 'es';
}
