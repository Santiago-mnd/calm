import type { Copy } from './types';

export const es: Copy = {
  status: 'final',
  locale: 'es',
  htmlLang: 'es-MX',
  ogLocale: 'es_MX',
  siteName: 'Calm',
  meta: {
    title: 'Calm · Tierra mojada',
    description: 'Calm es una pieza web de autor: una acuarela en movimiento sobre una piedra mojada, un charco que refleja el cielo nublado y gotas que caen.',
  },
  actII: {
    heading: 'II. Tierra mojada',
    description:
      'Una piedra mojada bordea un charco que refleja el cielo nublado. Caen gotas y abren anillos en el agua que mueven el reflejo. También caen donde pasa el cursor o donde se toca la pantalla. Si se activa el sonido, cada gota se oye en el lugar donde cae.',
    posterAlt: 'Acuarela en grises sobre papel claro: una piedra oscura a la derecha, un charco irregular que se extiende hacia la izquierda y el reflejo de la piedra en el agua.',
  },
  controls: {
    label: 'Controles',
    sound: 'Sonido',
    pause: 'Pausa',
    soundUnavailable: 'Sonido no disponible',
    ambient: {
      button: 'Ambiente',
      legend: 'Ambiente de fondo',
      procedural: {
        label: 'Generado',
        description: 'Murmullo, agua que corre y gotas creadas en la pieza.',
      },
      recording: {
        label: 'Grabado',
        description: 'Agua de un arroyuelo entre árboles, grabada en el lugar.',
      },
      downloading: 'Descargando',
      failed: 'No se pudo descargar',
      announceFirstOpen: 'El ambiente se puede cambiar con el botón Ambiente.',
      announceDownloading: 'La grabación se está descargando.',
      announcePlayingProcedural: 'Suena el ambiente generado.',
      announcePlayingRecording: 'Suena el ambiente grabado.',
      announceFailed: 'La descarga falló y sigue sonando el ambiente generado.',
    },
    languageVisible: 'ES / EN',
    languageName: 'English',
    languageLang: 'en',
  },
  notFound: {
    title: 'Calm · Página no encontrada',
    description: 'La página que buscas no está disponible. Puedes volver a la portada de Calm.',
    heading: 'No encontramos esta página.',
    body: 'La dirección no lleva a ninguna parte de Calm.',
    back: 'Volver a Calm',
  },
};
