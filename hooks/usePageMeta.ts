/**
 * Per-page browser metadata on the web: tab title, description, canonical
 * address and robots. A no-op on native.
 *
 *   usePageMeta({ title: 'Used tech ... | Dibbs', description: '...', canonicalPath: '/browse/tech' })
 *
 * Only the focused screen applies its values, so a screen that sits behind
 * another (or on another tab) never leaks its title or `noindex`. Values are
 * layered in a small stack: the most recently focused screen wins, a field it
 * leaves out falls back to what the page had before any screen set anything
 * (the static head from public/index.html or the pre-rendered page), and when
 * the last screen goes away everything is put back. The stack, not
 * save-and-restore per screen, keeps the order of one screen blurring and the
 * next focusing from mattering.
 *
 * Never touches the router; it only edits `document.head` and `document.title`.
 */
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useIsFocused } from 'expo-router';
import { SITE_ORIGIN } from '@/lib/urls';

export type PageMeta = {
  title?: string;
  description?: string;
  /** Clean path, no query string (e.g. `/browse/tech`). Becomes the canonical link and og:url. */
  canonicalPath?: string;
  noindex?: boolean;
};

type Field = { selector: string; attr: 'content' | 'href'; create: () => HTMLElement };

function metaTag(key: 'name' | 'property', value: string): Field {
  return {
    selector: `meta[${key}="${value}"]`,
    attr: 'content',
    create: () => {
      const el = document.createElement('meta');
      el.setAttribute(key, value);
      return el;
    },
  };
}

const FIELDS = {
  description: metaTag('name', 'description'),
  ogDescription: metaTag('property', 'og:description'),
  ogTitle: metaTag('property', 'og:title'),
  ogUrl: metaTag('property', 'og:url'),
  robots: metaTag('name', 'robots'),
  canonical: {
    selector: 'link[rel="canonical"]',
    attr: 'href',
    create: () => {
      const el = document.createElement('link');
      el.setAttribute('rel', 'canonical');
      return el;
    },
  } as Field,
};
type FieldKey = keyof typeof FIELDS;

type Base = { title: string; fields: Record<FieldKey, string | null> };

const stack: { meta: PageMeta }[] = [];
let base: Base | null = null;

function readField(f: Field): string | null {
  return document.head.querySelector(f.selector)?.getAttribute(f.attr) ?? null;
}

function writeField(f: Field, value: string | null) {
  const el = document.head.querySelector<HTMLElement>(f.selector);
  if (value === null) {
    el?.remove();
    return;
  }
  const target = el ?? f.create();
  target.setAttribute(f.attr, value);
  if (!el) document.head.appendChild(target);
}

function apply() {
  if (!base) return;
  const top = stack.length ? stack[stack.length - 1].meta : null;
  const b = base;
  document.title = top?.title ?? b.title;
  const canonical = top?.canonicalPath !== undefined ? SITE_ORIGIN + top.canonicalPath : null;
  const values: Record<FieldKey, string | null> = {
    description: top?.description ?? b.fields.description,
    ogDescription: top?.description ?? b.fields.ogDescription,
    ogTitle: top?.title ?? b.fields.ogTitle,
    ogUrl: canonical ?? b.fields.ogUrl,
    canonical: canonical ?? b.fields.canonical,
    robots: top?.noindex ? 'noindex' : b.fields.robots,
  };
  for (const k of Object.keys(FIELDS) as FieldKey[]) writeField(FIELDS[k], values[k]);
}

function push(entry: { meta: PageMeta }) {
  if (!base) {
    base = {
      title: document.title,
      fields: Object.fromEntries(
        (Object.keys(FIELDS) as FieldKey[]).map((k) => [k, readField(FIELDS[k])]),
      ) as Base['fields'],
    };
  }
  stack.push(entry);
  apply();
}

function pop(entry: { meta: PageMeta }) {
  const i = stack.indexOf(entry);
  if (i >= 0) stack.splice(i, 1);
  apply();
  if (stack.length === 0) base = null;
}

export function usePageMeta(meta: PageMeta): void {
  const focused = useIsFocused();
  const { title, description, canonicalPath, noindex } = meta;

  useEffect(() => {
    if (Platform.OS !== 'web' || !focused) return;
    const entry = { meta: { title, description, canonicalPath, noindex } };
    push(entry);
    return () => pop(entry);
  }, [focused, title, description, canonicalPath, noindex]);
}
