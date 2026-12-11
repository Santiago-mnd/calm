export type Locale = 'es' | 'en';

export interface AmbientOptionCopy {
  readonly label: string;
  readonly description: string;
}

export interface AmbientCopy {
  readonly button: string;
  readonly legend: string;
  readonly procedural: AmbientOptionCopy;
  readonly recording: AmbientOptionCopy;
  readonly downloading: string;
  readonly failed: string;
  readonly announceFirstOpen: string;
  readonly announceDownloading: string;
  readonly announcePlayingProcedural: string;
  readonly announcePlayingRecording: string;
  readonly announceFailed: string;
}

export interface Copy {
  readonly status: 'provisional' | 'final';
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
    readonly soundUnavailable: string;
    readonly ambient: AmbientCopy;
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
