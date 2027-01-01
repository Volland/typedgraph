import { glob } from 'astro/loaders';
import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { ontologyDownloads } from './ontology-downloads';

/** One line of Markdown at the end of the page, for more than a single related page. */
const closing = { next: z.string().optional() };

/** What the list on `blog.html` shows below the title. */
const card = { summary: z.string().optional(), tags: z.array(z.string()).default([]) };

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
      /** As shown on the page, for example `4 October 2026`. */
      date: z
        .string()
        .refine((date) => !Number.isNaN(Date.parse(date)), 'Not a date')
        .optional(),
      ...card,
      /** The place in the blog's list among the articles of the same day. */
      order: z.number().optional(),
      /** A practical guide, listed on `guides.html` instead of the blog. */
      guide: z.boolean().default(false),
      /** The page to read next. */
      related: z.object({ page: z.string(), title: z.string() }).optional(),
      ...closing,
      ...preview,
      description: z.string().optional(),
    })
    .refine((a) => !a.page || (a.pageTitle && a.description && a.date), 'A published article needs pageTitle, description and date')
    .refine((a) => !a.page || a.guide || (a.summary && a.tags.length > 0), 'An article on the blog needs summary and tags'),
});

/** Other pages that are mostly text, such as the legal pages. */
const pages = defineCollection({
  loader: glob({ base: './src/content/pages', pattern: '*.md' }),
  schema: z.object({
    page: z.string(),
    title: z.string(),
    lang: z.string().default('en'),
    noindex: z.boolean().default(false),
    /** With a summary the page is listed on the blog, after the articles. */
    ...card,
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

/** The downloads on `ontologies.html`. */
const ontologies = defineCollection({ loader: ontologyDownloads() });

export const collections = { articles, pages, docs, cheatsheet, ontologies };
