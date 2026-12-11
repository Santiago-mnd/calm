export type Locale = 'es' | 'en';

export interface Copy {
  readonly status: 'provisional';
  readonly locale: Locale;
  readonly htmlLang: string;
  readonly ogLocale: string;
  readonly siteName: string;
  readonly meta: {
    readonly title: string;
    readonly description: string;
  };
  readonly actII: {
    readonly heading: string;
    readonly description: string;
    readonly posterAlt: string;
  };
  readonly controls: {
    readonly label: string;
    readonly sound: string;
    readonly pause: string;
    readonly languageVisible: string;
    readonly languageName: string;
    readonly languageLang: string;
  };
  readonly notFound: {
    readonly title: string;
    readonly description: string;
    readonly heading: string;
    readonly body: string;
    readonly back: string;
  };
}
