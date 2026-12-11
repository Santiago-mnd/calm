import { chromium, type Browser } from '@playwright/test';

export const webglArgs = ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

export function launchBrowser(): Promise<Browser> {
  return chromium.launch({ args: webglArgs });
}
