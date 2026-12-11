import type { Copy } from './types';

export const en: Copy = {
  status: 'final',
  locale: 'en',
  htmlLang: 'en',
  ogLocale: 'en_US',
  siteName: 'Calm',
  meta: {
    title: 'Calm · Wet ground',
    description: 'Calm is an abstract watercolor that moves in the browser. After the rain, a wet stone, cloudy reflections, and falling drops fill the scene.',
  },
  actII: {
    heading: 'II. Wet ground',
    description:
      'A wet stone sits beside a puddle that holds the cloudy sky. Falling drops open rings in the water, shifting the reflection and watercolor wash. The cursor or a tap adds drops, and with sound enabled, each drop is heard from its place in stereo.',
    posterAlt: 'On warm, textured paper, a gray stone enters from the right beside a pale, irregular puddle. The stone is reflected in the water.',
  },
  controls: {
    label: 'Controls',
    sound: 'Sound',
    pause: 'Pause',
    soundUnavailable: 'Sound unavailable',
    ambient: {
      button: 'Ambience',
      legend: 'Choose an ambience',
      procedural: {
        label: 'Generated',
        description: 'Running water and distant drops, made as the piece plays.',
      },
      recording: {
        label: 'Recorded',
        description: 'Water recorded at a small creek among trees.',
      },
      downloading: 'Downloading',
      failed: 'Download failed',
      announceFirstOpen: 'Use the Ambience button to change the ambience.',
      announceDownloading: 'The recording is downloading.',
      announcePlayingProcedural: 'Generated ambience is playing.',
      announcePlayingRecording: 'Recorded ambience is playing.',
      announceFailed: 'The download failed, and the generated ambience continues playing.',
    },
    languageVisible: 'ES / EN',
    languageName: 'Español',
    languageLang: 'es',
  },
  notFound: {
    title: 'Calm · Page not found',
    description: 'This page could not be found, but you can return to Calm.',
    heading: 'We could not find this page.',
    body: 'The address does not lead to a page in Calm.',
    back: 'Back to Calm',
  },
};
