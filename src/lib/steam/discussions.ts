/**
 * Parsers for a group's discussion pages and Steam's comment-thread endpoints
 * (`/comment/ForumTopic/<action>/<owner>/<feature>/`). Pure functions, like ./community.ts.
 */
import type { SteamId } from '../types';

export interface ForumTopic {
  gid: string;
  url: string;
  title: string;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Topics listed on a group's discussions page (`/groups/<name>/discussions/`), sticky ones first. */
export function parseForumTopics(html: string): ForumTopic[] {
  const out: ForumTopic[] = [];
  for (const block of html.split(/<div[^>]*\bclass="forum_topic\b/).slice(1)) {
    const gid = block.match(/data-gidforumtopic="(\d+)"/)?.[1];
    const url = block.match(/class="forum_topic_overlay"\s+href="([^"]+)"/)?.[1];
    const title = block.match(/class="forum_topic_name[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1];
    if (!gid || !url || title == null) continue;
    out.push({ gid, url: decodeEntities(url), title: decodeEntities(title.replace(/<[^>]*>/g, '')).trim() });
  }
  return out;
}

/** The group's general forum, from `InitializeForum( "General_…", {…}, '<action url>' )` on the discussions page. */
export interface ForumConfig {
  /** e.g. https://steamcommunity.com/forum/<clan account id>/General/ */
  actionUrl: string;
  feature: string;
  /** You may start a discussion here (false when signed out or the group restricts it). */
  canPost: boolean;
}

export function parseForumConfig(html: string): ForumConfig | null {
  const m = html.match(/InitializeForum\(\s*"General_[^"]*"\s*,\s*(\{[^\n]*?\})\s*,\s*'([^']+)'\s*\)/);
  if (!m || !/^https:\/\/steamcommunity\.com\/forum\//.test(m[2])) return null;
  try {
    const d = JSON.parse(m[1]) as { feature?: unknown; permissions?: { can_post?: unknown } };
    return { actionUrl: m[2], feature: String(d.feature ?? '0'), canPost: !!d.permissions?.can_post };
  } catch {
    return null;
  }
}

/** Where Steam's "Start a new discussion" form posts (`sessionid`, `topic`, `text`). */
export function createTopicUrl(cfg: ForumConfig): string {
  return `${cfg.actionUrl}createtopic/${cfg.feature}/`;
}

/** The group's "Want to play" topic: the first whose title contains "want to play". */
export const WANT_TOPIC_TITLE = /want\s*to\s*play/i;

export function findWantTopic(topics: ForumTopic[]): ForumTopic | null {
  return topics.find((t) => WANT_TOPIC_TITLE.test(t.title)) ?? null;
}

/** What Steam's comment endpoints need for one topic, read from the topic page. */
export interface CommentThreadConfig {
  owner: string;
  feature: string;
  feature2: string;
  extendedData: string;
}

/** Reads `InitializeCommentThread( "ForumTopic", "...", {…}, … )` from a topic page. */
export function parseCommentThreadConfig(html: string): CommentThreadConfig | null {
  const m = html.match(/InitializeCommentThread\(\s*"ForumTopic"\s*,\s*"[^"]*"\s*,\s*(\{[^\n]*?\})\s*,\s*'/);
  if (!m) return null;
  try {
    const c = JSON.parse(m[1]) as Record<string, unknown>;
    if (typeof c.owner !== 'string' || typeof c.feature !== 'string' || typeof c.feature2 !== 'string') return null;
    return { owner: c.owner, feature: c.feature, feature2: c.feature2, extendedData: typeof c.extended_data === 'string' ? c.extended_data : '' };
  } catch {
    return null;
  }
}

export function commentActionUrl(cfg: CommentThreadConfig, action: 'render' | 'post' | 'edit' | 'delete'): string {
  return `https://steamcommunity.com/comment/ForumTopic/${action}/${cfg.owner}/${cfg.feature}/`;
}

/** Form fields every comment call sends (what Steam's own CCommentThread sends). */
export function commentParams(cfg: CommentThreadConfig, extra: Record<string, string>, sessionId?: string): Record<string, string> {
  return {
    ...extra,
    feature2: cfg.feature2,
    extended_data: cfg.extendedData,
    oldestfirst: 'true',
    include_raw: 'true',
    ...(sessionId ? { sessionid: sessionId } : {}),
  };
}

const STEAMID64_BASE = 76561197960265728n;

export function accountIdToSteamId(accountId: string | number): SteamId {
  return (BigInt(accountId) + STEAMID64_BASE).toString();
}

export interface TopicComment {
  gid: string;
  author: SteamId;
  /** The comment as typed (BBCode). */
  text: string;
}

export interface RenderedComments {
  total: number;
  comments: TopicComment[];
}

/**
 * A `render`/`post`/`edit` response: `comments_raw` has the text by comment id, the HTML has each
 * comment's author (`Forum_AuthorMenu( this, <accountid>, '<comment id>' )`). Throws on failure.
 */
export function parseRenderedComments(json: unknown): RenderedComments {
  const r = json as { success?: boolean; error?: string; total_count?: number; comments_html?: string; comments_raw?: unknown } | null;
  if (!r || r.success !== true) throw new Error(r?.error || 'Steam refused the request');
  const html = r.comments_html ?? '';
  // Deleted comments stay in the response for officers and moderators (collapsed, "Deleted by …").
  const deleted = new Set([...html.matchAll(/id="deleted_comment_(\d+)"/g)].map((m) => m[1]));
  const authors = new Map<string, string>();
  for (const m of html.matchAll(/Forum_AuthorMenu\(\s*this\s*,\s*(\d+)\s*,\s*'(\d+)'\s*\)/g)) {
    if (!deleted.has(m[2])) authors.set(m[2], m[1]);
  }
  const raw = r.comments_raw && typeof r.comments_raw === 'object' && !Array.isArray(r.comments_raw) ? (r.comments_raw as Record<string, { text?: unknown }>) : {};
  const comments: TopicComment[] = [];
  // In the order of the HTML (oldest first), which the object keys don't guarantee.
  for (const [gid, accountId] of authors) {
    const text = raw[gid]?.text;
    if (typeof text === 'string') comments.push({ gid, author: accountIdToSteamId(accountId), text });
  }
  return { total: Number(r.total_count ?? comments.length) || 0, comments };
}
