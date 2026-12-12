import { en } from '../src/i18n/en.ts';
import { es } from '../src/i18n/es.ts';
import type { Copy } from '../src/i18n/types.ts';

interface Reply {
  readonly status: number;
  readonly type: string;
  readonly bytes: number;
  readonly body: string;
}

interface Route {
  readonly path: string;
  readonly copy: Copy;
}

const homes: readonly Route[] = [
  { path: '/', copy: es },
  { path: '/en/', copy: en },
];

const missing: readonly Route[] = [
  { path: '/nope', copy: es },
  { path: '/en/nope', copy: en },
];

const recordings = ['/audio/ambient-trickle.m4a', '/audio/ambient-trickle.mp3'];
const timeoutMs = 20_000;

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (whole, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower === 'amp') return '&';
    if (lower === 'lt') return '<';
    if (lower === 'gt') return '>';
    if (lower === 'quot') return '"';
    if (lower === 'apos') return "'";
    const code = lower.startsWith('#x') ? Number.parseInt(lower.slice(2), 16) : Number.parseInt(lower.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
  });
}

function attributes(tag: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of tag.matchAll(/([\w:-]+)=(?:"([^"]*)"|'([^']*)')/g)) {
    found.set((match[1] ?? '').toLowerCase(), decode(match[2] ?? match[3] ?? ''));
  }
  return found;
}

function tagsOf(html: string, name: string): Array<Map<string, string>> {
  return [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map((match) => attributes(match[0]));
}

function metaOf(html: string, key: 'name' | 'property', value: string): string | null {
  const found = tagsOf(html, 'meta').find((tag) => tag.get(key) === value);
  return found?.get('content') ?? null;
}

function linkOf(html: string, rel: string): string | null {
  const found = tagsOf(html, 'link').find((tag) => tag.get('rel') === rel);
  return found?.get('href') ?? null;
}

function textsOf(html: string, name: string): string[] {
  return [...html.matchAll(new RegExp(`<${name}\\b[^>]*>([^<]*)</${name}>`, 'gi'))].map((match) => decode(match[1] ?? '').trim());
}

function titleOf(html: string): string | null {
  return textsOf(html, 'title')[0] ?? null;
}

function langOf(html: string): string | null {
  return tagsOf(html, 'html')[0]?.get('lang') ?? null;
}

function describe(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  return error.cause instanceof Error ? `${error.message}: ${error.cause.message}` : error.message;
}

function shown(value: string | null): string {
  return value === null ? 'ausente' : `«${value}»`;
}

async function fetchReply(base: URL, path: string): Promise<Reply> {
  const response = await fetch(new URL(path, base), { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
  const buffer = Buffer.from(await response.arrayBuffer());
  return {
    status: response.status,
    type: response.headers.get('content-type') ?? '',
    bytes: buffer.length,
    body: buffer.toString('utf8'),
  };
}

class Section {
  readonly name: string;
  readonly failures: string[] = [];
  checks = 0;

  constructor(name: string) {
    this.name = name;
  }

  expect(ok: boolean, message: string): void {
    this.checks += 1;
    if (!ok) this.failures.push(message);
  }

  equal(label: string, expected: string, received: string | null): void {
    this.expect(received === expected, `${label}: se esperaba ${shown(expected)} y llegó ${shown(received)}`);
  }
}

const sections: Section[] = [];

async function section(name: string, body: (section: Section) => Promise<void>): Promise<void> {
  const current = new Section(name);
  sections.push(current);
  try {
    await body(current);
  } catch (error) {
    current.checks += 1;
    current.failures.push(`no se pudo completar: ${describe(error)}`);
  }
}

async function checkAsset(base: URL, current: Section, path: string, label: string, typePattern: RegExp): Promise<void> {
  try {
    const reply = await fetchReply(base, path);
    current.expect(reply.status === 200, `${label} ${path}: respondió ${reply.status} y se esperaba 200`);
    if (reply.status !== 200) return;
    current.expect(typePattern.test(reply.type), `${label} ${path}: tipo ${shown(reply.type || null)} y se esperaba ${typePattern}`);
    current.expect(reply.bytes > 0, `${label} ${path}: llegó vacío`);
  } catch (error) {
    current.expect(false, `${label} ${path}: ${describe(error)}`);
  }
}

function localPath(reference: string, base: URL): string {
  const url = new URL(reference, base);
  return `${url.pathname}${url.search}`;
}

async function checkHome(base: URL, route: Route, current: Section): Promise<string> {
  const { copy, path } = route;
  const reply = await fetchReply(base, path);
  const html = reply.body;
  current.expect(reply.status === 200, `respondió ${reply.status} y se esperaba 200`);
  current.expect(/text\/html/i.test(reply.type), `tipo ${shown(reply.type || null)} y se esperaba text/html`);
  current.equal('idioma del documento', copy.htmlLang, langOf(html));
  current.equal('título', copy.meta.title, titleOf(html));
  current.equal('descripción', copy.meta.description, metaOf(html, 'name', 'description'));
  const canonical = linkOf(html, 'canonical');
  current.expect(
    canonical !== null && /^https:\/\//.test(canonical) && new URL(canonical).pathname === path,
    `canónico ${shown(canonical)}: debe ser absoluto, https y terminar en ${path}`,
  );
  current.equal('og:title', copy.meta.title, metaOf(html, 'property', 'og:title'));
  current.equal('og:description', copy.meta.description, metaOf(html, 'property', 'og:description'));
  current.equal('og:locale', copy.ogLocale, metaOf(html, 'property', 'og:locale'));
  current.equal('og:url', canonical ?? '(canónico ausente)', metaOf(html, 'property', 'og:url'));
  current.equal('og:type', 'website', metaOf(html, 'property', 'og:type'));
  current.equal('twitter:title', copy.meta.title, metaOf(html, 'name', 'twitter:title'));
  const alternates = tagsOf(html, 'link').filter((tag) => tag.get('rel') === 'alternate').map((tag) => tag.get('hreflang'));
  for (const lang of ['es-MX', 'en', 'x-default']) {
    current.expect(alternates.includes(lang), `falta el enlace alternativo hreflang="${lang}"`);
  }
  current.expect(textsOf(html, 'h2').includes(copy.actII.heading), `el encabezado del acto II no es ${shown(copy.actII.heading)}`);
  current.expect(textsOf(html, 'p').includes(copy.actII.description), 'la descripción del acto II no está en el HTML');
  const image = tagsOf(html, 'img').find((tag) => tag.get('alt') === copy.actII.posterAlt);
  current.expect(image !== undefined, 'el póster no trae el texto alternativo del acto II');
  const posters = [image?.get('src'), ...tagsOf(html, 'source').map((tag) => tag.get('srcset'))].filter((value): value is string => Boolean(value));
  current.expect(posters.length >= 2, `se esperaban al menos dos pósteres (horizontal y vertical) y hay ${posters.length}`);
  for (const poster of posters) await checkAsset(base, current, localPath(poster, base), 'póster', /^image\//);
  const social = metaOf(html, 'property', 'og:image');
  current.expect(social !== null, 'falta og:image');
  if (social) await checkAsset(base, current, localPath(social, base), 'og:image', /^image\//);
  const stylesheets = tagsOf(html, 'link').filter((tag) => tag.get('rel') === 'stylesheet').map((tag) => tag.get('href') ?? '');
  current.expect(stylesheets.length > 0, 'no hay hoja de estilos');
  for (const href of stylesheets) await checkAsset(base, current, localPath(href, base), 'estilos', /text\/css/);
  const scripts = tagsOf(html, 'script').filter((tag) => tag.get('type') === 'module' && tag.get('src')).map((tag) => tag.get('src') ?? '');
  current.expect(scripts.length > 0, 'no hay script de entrada');
  for (const source of scripts) {
    const entryPath = localPath(source, base);
    await checkAsset(base, current, entryPath, 'script de entrada', /javascript/);
    const entry = await fetchReply(base, entryPath);
    const chunks = [...entry.body.matchAll(/["'`]\.\/([\w.-]+\.js)["'`]/g)].map((match) => match[1] ?? '');
    current.expect(chunks.length > 0, `el script de entrada ${entryPath} no importa ningún módulo`);
    for (const chunk of new Set(chunks)) {
      await checkAsset(base, current, new URL(chunk, new URL(entryPath, base)).pathname, 'módulo diferido', /javascript/);
    }
  }
  return html;
}

async function checkMissing(base: URL, route: Route, current: Section): Promise<void> {
  const { copy, path } = route;
  const reply = await fetchReply(base, path);
  const html = reply.body;
  current.expect(reply.status === 404, `respondió ${reply.status} y se esperaba 404`);
  current.expect(/text\/html/i.test(reply.type), `tipo ${shown(reply.type || null)} y se esperaba text/html`);
  current.equal('idioma del documento', copy.htmlLang, langOf(html));
  current.equal('título', copy.notFound.title, titleOf(html));
  current.expect(textsOf(html, 'h2').includes(copy.notFound.heading), `el encabezado no es ${shown(copy.notFound.heading)}`);
  current.equal('robots', 'noindex', metaOf(html, 'name', 'robots'));
}

async function checkRobots(base: URL, current: Section): Promise<void> {
  const reply = await fetchReply(base, '/robots.txt');
  current.expect(reply.status === 200, `robots.txt respondió ${reply.status} y se esperaba 200`);
  current.expect(/^user-agent:\s*\*/im.test(reply.body), 'robots.txt no declara «User-agent: *»');
  current.expect(!/^disallow:\s*\/\s*$/im.test(reply.body), 'robots.txt bloquea todo el sitio («Disallow: /»)');
  const declared = /^sitemap:\s*(\S+)/im.exec(reply.body)?.[1];
  current.expect(declared !== undefined, 'robots.txt no apunta a un sitemap');
  if (!declared) return;
  const paths = new Set<string>();
  const index = await fetchReply(base, new URL(declared).pathname);
  current.expect(index.status === 200, `${new URL(declared).pathname} respondió ${index.status} y se esperaba 200`);
  const children = /<sitemapindex/i.test(index.body)
    ? [...index.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(decode(match[1] ?? '')).pathname)
    : [];
  const documents = children.length > 0 ? children : [new URL(declared).pathname];
  for (const documentPath of documents) {
    const child = documentPath === new URL(declared).pathname ? index : await fetchReply(base, documentPath);
    current.expect(child.status === 200, `${documentPath} respondió ${child.status} y se esperaba 200`);
    current.expect(/<urlset/i.test(child.body), `${documentPath} no es un sitemap de direcciones`);
    for (const match of child.body.matchAll(/<url>\s*<loc>([^<]+)<\/loc>/g)) paths.add(new URL(decode(match[1] ?? '')).pathname);
  }
  for (const route of homes) current.expect(paths.has(route.path), `el sitemap no lista ${route.path}`);
  current.expect(![...paths].some((path) => path.includes('404')), 'el sitemap lista una página de no encontrado');
}

async function main(): Promise<number> {
  const input = process.argv[2];
  if (!input) {
    console.error('Uso: node scripts/smoke.ts <url>   (por ejemplo http://127.0.0.1:4581)');
    return 2;
  }
  let base: URL;
  try {
    base = new URL(input);
  } catch {
    console.error(`humo: «${input}» no es una URL válida`);
    return 2;
  }
  try {
    await fetchReply(base, '/');
  } catch (error) {
    console.error(`humo: FALLA ${base.origin} no responde (${describe(error)})`);
    return 1;
  }
  const pages = new Map<string, string>();
  for (const route of homes) {
    await section(`página ${route.path}`, async (current) => {
      pages.set(route.path, await checkHome(base, route, current));
    });
  }
  await section('una meta propia por ruta', async (current) => {
    const [first = '', second = ''] = homes.map((route) => pages.get(route.path) ?? '');
    current.expect(titleOf(first) !== titleOf(second), 'las dos rutas traen el mismo título');
    current.expect(metaOf(first, 'name', 'description') !== metaOf(second, 'name', 'description'), 'las dos rutas traen la misma descripción');
    current.expect(linkOf(first, 'canonical') !== linkOf(second, 'canonical'), 'las dos rutas traen el mismo canónico');
  });
  await section('robots.txt y sitemap', (current) => checkRobots(base, current));
  for (const route of missing) {
    await section(`no encontrado ${route.path}`, (current) => checkMissing(base, route, current));
  }
  await section('grabaciones del ambiente', async (current) => {
    for (const path of recordings) await checkAsset(base, current, path, 'grabación', /^audio\//);
  });
  let failed = 0;
  for (const current of sections) {
    if (current.failures.length === 0) {
      console.log(`ok     ${current.name} (${current.checks} comprobaciones)`);
      continue;
    }
    failed += current.failures.length;
    console.log(`FALLA  ${current.name}`);
    for (const failure of current.failures) console.log(`         - ${failure}`);
  }
  const total = sections.reduce((sum, current) => sum + current.checks, 0);
  if (failed > 0) {
    console.log(`humo: ${failed} de ${total} comprobaciones fallaron en ${base.origin}`);
    return 1;
  }
  console.log(`humo: ${total} comprobaciones en ${base.origin}, todo en orden`);
  return 0;
}

process.exitCode = await main();
