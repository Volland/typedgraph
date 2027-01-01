import { glob } from 'astro/loaders';
import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';

/** One line of Markdown at the end of the page, for more than a single related page. */
const closing = { next: z.string().optional() };

/** What search engines and link previews show. */
const preview = {
  description: z.string(),
  ogTitle: z.string().optional(),
  ogDescription: z.string().optional(),
  ogImage: z.string().optional(),
  twitterCard: z.string().optional(),
};

/** Long-form articles and practical guides. One without a `page` is not published. */
const articles = defineCollection({
  loader: glob({ base: '../articles', pattern: '*.md' }),
  schema: z
    .object({
      page: z.string().optional(),
      pageTitle: z.string().optional(),
      date: z.string().optional(),
      guide: z.boolean().default(false),
      /** The page to read next. */
      related: z.object({ page: z.string(), title: z.string() }).optional(),
      ...closing,
      ...preview,
      description: z.string().optional(),
    })
    .refine((a) => !a.page || (a.pageTitle && a.description && a.date), 'A published article needs pageTitle, description and date'),
});

/** Other pages that are mostly text, such as the legal pages. */
const pages = defineCollection({
  loader: glob({ base: './src/content/pages', pattern: '*.md' }),
  schema: z.object({
    page: z.string(),
    title: z.string(),
    lang: z.string().default('en'),
    noindex: z.boolean().default(false),
    /** One line of Markdown above the title. */
    meta: z.string().optional(),
    ...closing,
    ...preview,
  }),
});

/** The documentation, one file per topic, and a topic's sub-pages in a folder with its name. Order and groups are in docs.ts. The README is for readers on GitHub. */
const docs = defineCollection({
  loader: glob({ base: '../docs/user-guide', pattern: ['**/*.md', '!README.md'] }),
  schema: z.object({
    /** Shown on the overview and by search engines. */
    description: z.string(),
    /** On the overview: a file in src/icons/, by its Lucide name. Sub-pages have none. */
    icon: z.string().optional(),
  }),
});

/** The query cheat sheet, a single page. */
const cheatsheet = defineCollection({
  loader: glob({ base: '../docs/query-cheatsheet', pattern: 'cheatsheet.md' }),
  schema: z.object({ title: z.string(), ...preview }),
});

export const collections = { articles, pages, docs, cheatsheet };
