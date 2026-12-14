/** A Moedim companion app hosted on another subdomain. */
export interface CompanionApp {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly tagline: string;
  readonly description: string;
  /** Screenshot under /public/images/apps, with its intrinsic size and alt text. */
  readonly image: {
    readonly src: string;
    readonly width: number;
    readonly height: number;
    readonly alt: string;
  };
  /** Feast ids (from the feast calendar) this app relates to. */
  readonly feastIds: readonly string[];
  /** Post slugs this app relates to. */
  readonly postSlugs: readonly string[];
}

/** The companion apps, frozen (deeply), in display order. */
export const COMPANION_APPS: readonly CompanionApp[];

/** Apps related to a post slug, in `COMPANION_APPS` order; a new array, empty for unknown or non-string input. */
export function appsForPost(slug: unknown): CompanionApp[];

/** Apps related to a feast id, in `COMPANION_APPS` order; a new array, empty for unknown or non-string input. */
export function appsForFeast(feastId: unknown): CompanionApp[];
