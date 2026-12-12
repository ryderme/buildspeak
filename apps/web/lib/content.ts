import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import type { Article, DailyDigest, Sentence, TweetMeta, WordEntry } from "@buildspeak/types";

export interface WordLookup {
  ipa?: string;
  zh?: string;
}

export interface ReaderSentence {
  id: string;
  text: string;
}

export interface ReaderParagraph {
  id: string;
  speaker?: string;
  timecode?: string;
  sentences: ReaderSentence[];
  zh: string;
  meta?: Pick<TweetMeta, "likes" | "retweets" | "replies" | "tweetUrl">;
}

export interface ReaderArticle {
  id: string;
  type: Article["type"];
  sourceName: string;
  sourceHandle?: string;
  title: string;
  url: string;
  publishedAt: string;
  digestDate: string;
  paragraphs: ReaderParagraph[];
  wordCount: number;
}

export interface BuilderProfile {
  sourceName: string;
  sourceHandle?: string;
  sourceBio?: string;
  url: string;
}

export interface BuilderParagraph {
  id: string;
  sentences: ReaderSentence[];
  zh: string;
  meta?: TweetMeta;
}

export interface BuilderDayArticle {
  id: string;
  title: string;
  digestDate: string;
  paragraphs: BuilderParagraph[];
}

const CONTENT = resolve(process.cwd(), "content");

export function loadLatestDigest(): DailyDigest {
  const path = resolve(CONTENT, "digest", "latest.json");
  return JSON.parse(readFileSync(path, "utf8")) as DailyDigest;
}

export function loadDigestByDate(date: string): DailyDigest | null {
  const path = resolve(CONTENT, "digest", `${date}.json`);
  try {
    return JSON.parse(readFileSync(path, "utf8")) as DailyDigest;
  } catch {
    return null;
  }
}

export function listAvailableDates(): string[] {
  try {
    return readdirSync(resolve(CONTENT, "digest"))
      .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .map((f) => f.slice(0, 10))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

/** Returns the date adjacent to `date` in the available list (prev/next).
 *  Dates are stored newest-first; `prev` = older, `next` = newer. */
export function adjacentDates(date: string): { prev: string | null; next: string | null } {
  const all = listAvailableDates();
  const idx = all.indexOf(date);
  if (idx === -1) return { prev: null, next: null };
  return {
    prev: all[idx + 1] ?? null, // older
    next: all[idx - 1] ?? null, // newer
  };
}

export function loadArticle(id: string): Article | null {
  try {
    const raw = readFileSync(resolve(CONTENT, "articles", `${id}.json`), "utf8");
    return JSON.parse(raw) as Article;
  } catch {
    return null;
  }
}

export function listArticleIds(): string[] {
  try {
    return readdirSync(resolve(CONTENT, "articles"))
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.replace(/\.json$/, ""));
  } catch {
    return [];
  }
}

/** All known X handles, including both the lowercased article-id form and the
 *  original-case display form (e.g. both `amandaaskell` and `AmandaAskell`).
 *  Used for generateStaticParams so users can visit /b/<handle> in either case. */
export function listBuilderHandles(): string[] {
  const set = new Set<string>();
  for (const id of listArticleIds()) {
    const match = id.match(/^x-(.+?)-\d{4}-\d{2}-\d{2}$/);
    if (!match || !match[1]) continue;
    set.add(match[1]); // lowercase form (matches the article id)
    const article = loadArticle(id);
    const display = article?.sourceHandle?.replace(/^@/, "");
    if (display) set.add(display); // original casing (e.g. AmandaAskell)
  }
  return [...set].sort();
}

function slugifyHandle(handle: string): string {
  return handle
    .replace(/^@/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Load every article for a given X handle, case- and punctuation-insensitive.
 *  Article ids are stored slugified (e.g. `x-catwu-2026-07-10` for `@_catwu`). */
export function loadBuilderArticles(handle: string): Article[] {
  const slug = slugifyHandle(handle);
  if (!slug) return [];
  const prefix = `x-${slug}-`;
  const out: Article[] = [];
  for (const id of listArticleIds()) {
    if (!id.startsWith(prefix)) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(id.slice(prefix.length))) continue;
    const a = loadArticle(id);
    if (a) out.push(a);
  }
  out.sort((a, b) => b.digestDate.localeCompare(a.digestDate));
  return out;
}

let _words: Record<string, WordEntry> | null = null;
export function loadWords(): Record<string, WordEntry> {
  if (_words) return _words;
  _words = JSON.parse(readFileSync(resolve(CONTENT, "words.json"), "utf8")) as Record<string, WordEntry>;
  return _words;
}

/** Filter the global word index down to entries actually referenced by an
 *  article, stripping redundant `key` and unused `band` fields for smaller payloads. */
export function pickWordsFor(articles: Article[]): Record<string, WordLookup> {
  const all = loadWords();
  const subset: Record<string, WordLookup> = {};
  for (const article of articles) {
    for (const p of article.paragraphs) {
      for (const s of p.sentences) {
        for (const t of s.tokens) {
          if (t.kind !== "word" || !t.key) continue;
          const entry = all[t.key];
          if (!entry || t.key in subset) continue;
          if (!entry.ipa && !entry.zh) continue;
          subset[t.key] = {
            ...(entry.ipa ? { ipa: entry.ipa } : {}),
            ...(entry.zh ? { zh: entry.zh } : {}),
          };
        }
      }
    }
  }
  return subset;
}

function stripSentences(sentences: Sentence[]): ReaderSentence[] {
  return sentences.map((s) => ({ id: s.id, text: s.text }));
}

/** Project only the fields needed by `ArticleReader`, omitting pre-computed tokens and unused fields. */
export function toReaderArticle(article: Article): ReaderArticle {
  return {
    id: article.id,
    type: article.type,
    sourceName: article.sourceName,
    ...(article.sourceHandle ? { sourceHandle: article.sourceHandle } : {}),
    title: article.title,
    url: article.url,
    publishedAt: article.publishedAt,
    digestDate: article.digestDate,
    paragraphs: article.paragraphs.map((p) => ({
      id: p.id,
      ...(p.speaker ? { speaker: p.speaker } : {}),
      ...(p.timecode ? { timecode: p.timecode } : {}),
      sentences: stripSentences(p.sentences),
      zh: p.zh,
      ...(p.meta
        ? {
            meta: {
              likes: p.meta.likes,
              retweets: p.meta.retweets,
              replies: p.meta.replies,
              tweetUrl: p.meta.tweetUrl,
            },
          }
        : {}),
    })),
    wordCount: article.wordCount,
  };
}

/** Project profile metadata once and strip tokens/unused fields for `BuilderTimeline`. */
export function toBuilderTimelineData(articles: Article[]): {
  profile: BuilderProfile;
  articles: BuilderDayArticle[];
} {
  const first = articles[0];
  if (!first) {
    return {
      profile: { sourceName: "", url: "" },
      articles: [],
    };
  }
  const bioLine = first.sourceBio ? first.sourceBio.split("\n")[0] : undefined;
  return {
    profile: {
      sourceName: first.sourceName,
      ...(first.sourceHandle ? { sourceHandle: first.sourceHandle } : {}),
      ...(bioLine ? { sourceBio: bioLine } : {}),
      url: first.url,
    },
    articles: articles.map((a) => ({
      id: a.id,
      title: a.title,
      digestDate: a.digestDate,
      paragraphs: a.paragraphs.map((p) => ({
        id: p.id,
        sentences: stripSentences(p.sentences),
        zh: p.zh,
        ...(p.meta ? { meta: p.meta } : {}),
      })),
    })),
  };
}
