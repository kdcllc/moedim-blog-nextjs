import type { Metadata } from "next";

/** Site origin without trailing slash: `process.env.SITE_URL` or "https://moedim.dev" (read at import). */
export const SITE_URL: string;

/** Site name: "Moedim.dev". */
export const SITE_NAME: string;

/** The default social image (frozen). */
export const DEFAULT_IMAGE: Readonly<{ url: string; width: number; height: number; alt: string }>;

/** Absolute URL for a path; http(s) URLs are returned unchanged. */
export function absoluteUrl(path: string): string;

/** "YYYY/M/D" or "YYYY-M-D" (one separator, month 1–12, day 1–31) to zero-padded "YYYY-MM-DD" by string parsing; undefined for anything else. */
export function isoDate(value: unknown): string | undefined;

export interface PageMetadataInput {
  path: string;
  title?: string;
  description?: string;
  /** Cover image; an http(s) URL is kept unchanged, otherwise a leading "/" is ensured. */
  image?: string;
  /** Alt text for `image`; defaults to `title`. */
  imageAlt?: string;
  /** Pixel width of `image`; omitted from the Open Graph image when absent. */
  imageWidth?: number;
  /** Pixel height of `image`; omitted from the Open Graph image when absent. */
  imageHeight?: number;
  /** MIME type of `image` (for example "image/png"); omitted when absent. */
  imageType?: string;
  /** Open Graph type; defaults to "website". */
  type?: "website" | "article";
  /** ISO date; used only for type "article". */
  publishedTime?: string;
  /** Used only for type "article" when non-empty. */
  tags?: readonly string[];
}

/** Page metadata: canonical, Open Graph (never title/description) and Twitter card. Never mutates its input. */
export function pageMetadata(input: PageMetadataInput): Metadata;

export interface ArticleJsonLdInput {
  slug: string;
  title: string;
  description: string;
  date: string;
  /** One image URL or several (absolute or site-relative); the first is the primary image. */
  image?: string | readonly string[];
  tags?: readonly string[];
}

/** schema.org BlogPosting JSON-LD for a post. */
export function articleJsonLd(input: ArticleJsonLdInput): Record<string, unknown>;

/** schema.org BreadcrumbList JSON-LD; positions start at 1 and items are absolute URLs. */
export function breadcrumbJsonLd(items: readonly { name: string; path: string }[]): Record<string, unknown>;

/** schema.org WebSite JSON-LD. */
export function websiteJsonLd(): Record<string, unknown>;

/** JSON.stringify with every "<" escaped as \u003c, safe to embed in a script tag. */
export function jsonLdString(data: unknown): string;
