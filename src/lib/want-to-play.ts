/**
 * "Want to play": games members currently want to play (owned or not), shared through one discussion
 * topic in the group whose title contains "Want to play". Each member has one comment there, which
 * the extension writes and keeps up to date:
 *
 *   Want to play
 *   892970 - [url=https://store.steampowered.com/app/892970/]Valheim[/url]
 *   730 - [url=https://store.steampowered.com/app/730/]Counter-Strike 2[/url]
 *
 * Each line starts with the app id, so the comment can also be written by hand. A member's newest
 * comment that lists at least one game counts; others are ignored.
 */
import {
  commentActionUrl,
  commentParams,
  createTopicUrl,
  findWantTopic,
  parseForumConfig,
  parseCommentThreadConfig,
  parseForumTopics,
  parseRenderedComments,
  type CommentThreadConfig,
  type ForumTopic,
  type TopicComment,
} from './steam/discussions';
import type { SteamId } from './types';

export const WANT_HEADER = 'Want to play';
/** Keeps a comment well under Steam's length limit. */
export const MAX_WANT_GAMES = 50;
const PAGE = 50;

export interface WantGame {
  appid: number;
  name: string;
}

/** App ids at the start of lines (`<appid> - …`), in order, without duplicates. */
export function parseWantList(text: string): number[] {
  const ids: number[] = [];
  for (const m of text.matchAll(/^[ \t]*(\d{1,9})[ \t]*[-–—:]/gm)) {
    const id = Number(m[1]);
    if (id > 0 && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** Square brackets would break the BBCode link; line breaks the line. */
const safeName = (s: string) => s.replace(/[[\]\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();

export function formatWantList(games: WantGame[]): string {
  const lines = games.map((g) => {
    const name = safeName(g.name) || `App ${g.appid}`;
    return `${g.appid} - [url=https://store.steampowered.com/app/${g.appid}/]${name}[/url]`;
  });
  return [WANT_HEADER, ...lines].join('\n');
}

export interface MemberWants {
  appids: number[];
  /** The comment holding the list. */
  gid: string;
}

/** Each author's newest comment with a list (comments in thread order, oldest first). */
export function collectWants(comments: TopicComment[]): Map<SteamId, MemberWants> {
  const out = new Map<SteamId, MemberWants>();
  for (const c of comments) {
    const appids = parseWantList(c.text);
    if (appids.length) out.set(c.author, { appids, gid: c.gid });
  }
  return out;
}

export interface WantThread {
  topic: ForumTopic;
  config: CommentThreadConfig;
  wants: Map<SteamId, MemberWants>;
}

export interface WantDeps {
  groupBase: string;
  /** Same-origin GET with the viewer's cookies. */
  fetchText: (url: string) => Promise<string>;
  /** Same-origin form POST with the viewer's cookies; returns the parsed JSON. */
  postForm: (url: string, fields: Record<string, string>) => Promise<unknown>;
}

async function readAll(deps: WantDeps, config: CommentThreadConfig): Promise<TopicComment[]> {
  const all: TopicComment[] = [];
  for (let start = 0; start < 2000; start += PAGE) {
    const res = parseRenderedComments(
      await deps.postForm(commentActionUrl(config, 'render'), commentParams(config, { start: String(start), count: String(PAGE) })),
    );
    all.push(...res.comments);
    if (start + PAGE >= res.total || !res.comments.length) break;
  }
  return all;
}

/** Finds the group's "Want to play" topic and reads everyone's lists. null: the group has no such topic. */
export async function loadWantThread(deps: WantDeps): Promise<WantThread | null> {
  const topic = findWantTopic(parseForumTopics(await deps.fetchText(`${deps.groupBase}/discussions/`)));
  if (!topic) return null;
  const config = parseCommentThreadConfig(await deps.fetchText(topic.url));
  if (!config) throw new Error(`Couldn't read the discussion "${topic.title}"`);
  return { topic, config, wants: collectWants(await readAll(deps, config)) };
}

/** The first post of a "Want to play" discussion the extension creates (BBCode). */
export const WANT_TOPIC_TEXT = [
  'Which games do you want to play right now? Owned or not, list them here so we can find something to play together.',
  '',
  'Each member keeps one comment in this discussion with their list, one game per line, starting with its Steam app ID, e.g.:',
  '892970 - Valheim',
  '',
  'The browser extension [url=https://github.com/fab0l1n/find-steam-games-in-common]Find Steam games in common[/url] writes and updates these comments for you and shows everyone’s lists in the Wishlists tab of this group. You can also write your comment by hand.',
  '',
  'Please keep this discussion for these lists only.',
].join('\n');

/**
 * Starts the group's "Want to play" discussion, like Steam's "Start a new discussion" form, and
 * returns it (empty). Throws when the group doesn't let you post or Steam refuses.
 */
export async function createWantTopic(deps: WantDeps, sessionId: string): Promise<WantThread> {
  const forum = parseForumConfig(await deps.fetchText(`${deps.groupBase}/discussions/`));
  if (!forum) throw new Error("Couldn't read the group's discussions page");
  if (!forum.canPost) throw new Error("You can't start discussions in this group (only its officers can, or you're not a member)");
  const res = (await deps.postForm(createTopicUrl(forum), { sessionid: sessionId, topic: WANT_HEADER, text: WANT_TOPIC_TEXT })) as {
    success?: unknown;
    error?: unknown;
    topic_url?: unknown;
  } | null;
  const url = typeof res?.topic_url === 'string' ? res.topic_url : '';
  if (!url.startsWith('https://steamcommunity.com/')) throw new Error(typeof res?.error === 'string' && res.error ? res.error : 'Steam refused to create the discussion');
  const config = parseCommentThreadConfig(await deps.fetchText(url));
  if (!config) throw new Error("The discussion was created, but couldn't be read; reload the page");
  const gid = url.match(/\/discussions\/\d+\/(\d+)/)?.[1] ?? '';
  return { topic: { gid, url, title: WANT_HEADER }, config, wants: new Map() };
}

/**
 * Writes the viewer's list: edits their comment, posts one if they have none, deletes it when the
 * list is empty. Returns the thread as read afterwards.
 */
export async function saveWantList(
  deps: WantDeps,
  thread: WantThread,
  viewer: SteamId,
  sessionId: string,
  games: WantGame[],
): Promise<WantThread> {
  if (games.length > MAX_WANT_GAMES) throw new Error(`At most ${MAX_WANT_GAMES} games fit in the list`);
  const { config } = thread;
  const mine = thread.wants.get(viewer);
  const send = async (action: 'post' | 'edit' | 'delete', fields: Record<string, string>) =>
    parseRenderedComments(await deps.postForm(commentActionUrl(config, action), commentParams(config, { count: String(PAGE), ...fields }, sessionId)));
  if (!games.length) {
    if (mine) await send('delete', { gidcomment: mine.gid, start: '0' });
  } else if (mine) {
    await send('edit', { gidcomment: mine.gid, comment: formatWantList(games), start: '0' });
  } else {
    await send('post', { comment: formatWantList(games) });
  }
  return { ...thread, wants: collectWants(await readAll(deps, config)) };
}
