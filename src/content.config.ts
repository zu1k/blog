import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const stringList = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((value) => (Array.isArray(value) ? value : value ? [value] : []));

const letterEasterEggParagraph = z.union([
  z.string(),
  z.object({
    kind: z.literal('list'),
    items: z.array(z.string()).min(1),
  }),
  z.object({
    kind: z.literal('quote'),
    text: z.string().optional(),
    lines: z.array(z.string()).min(1).optional(),
  }).refine((val) => Boolean(val.text || (val.lines && val.lines.length > 0)), {
    message: 'Quote block requires either text or lines',
  }),
  z.object({
    text: z.string(),
    kind: z.enum(['lead', 'body', 'heading', 'callout', 'finale']).default('body'),
  }),
]);

const letterEasterEgg = z.object({
  id: z.string(),
  depth: z.enum(['surface', 'deep']).default('surface'),
  tone: z.enum(['roast', 'charge', 'abyss-roast', 'abyss-charge']),
  code: z.string(),
  badge: z.string(),
  title: z.string(),
  prompt: z.string().optional(),
  clue: z.string().optional(),
  seal: z.string(),
  signature: z.string(),
  paragraphs: z.array(letterEasterEggParagraph).min(1),
});

const sharedFields = {
  title: z.string(),
  slug: z.string().optional(),
  description: z.string().optional(),
  summary: z.string().optional(),
  keywords: stringList,
  draft: z.boolean().default(false),
  toc: z.boolean().optional(),
  comment: z.boolean().optional(),
  mermaid: z.boolean().optional(),
  lightgallery: z.boolean().optional(),
  layout: z.string().optional(),
  letter: z.object({
    from: z.string().optional(),
    to: z.string().optional(),
    signature: z.string().optional(),
    location: z.string().optional(),
    postmark: z.string().optional(),
    seal: z.string().optional(),
    easterEggs: z.array(letterEasterEgg).optional(),
  }).optional(),
  resources: z.array(z.record(z.string(), z.unknown())).optional(),
};

const posts = defineCollection({
  loader: glob({ base: './src/content/posts', pattern: '**/*.md' }),
  schema: z.object({
    ...sharedFields,
    date: z.coerce.date(),
    tags: stringList,
    categories: stringList,
  }),
});

const pages = defineCollection({
  loader: glob({ base: './src/content/pages', pattern: '**/*.md' }),
  schema: z.object({
    ...sharedFields,
    date: z.coerce.date().optional(),
    tags: stringList,
    categories: stringList,
  }),
});

export const collections = { posts, pages };
