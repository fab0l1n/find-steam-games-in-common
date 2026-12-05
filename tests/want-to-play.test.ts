import { describe, expect, it, vi } from 'vitest';
import { applyView, buildRows, memberHas } from '../src/lib/aggregate';
import {
  accountIdToSteamId,
  findWantTopic,
  parseCommentThreadConfig,
  parseForumConfig,
  parseForumTopics,
  parseRenderedComments,
} from '../src/lib/steam/discussions';
import { mapStoreItem } from '../src/lib/steam/store';
import type { Member } from '../src/lib/types';
import { collectWants, createWantTopic, formatWantList, loadWantThread, parseWantList, saveWantList, type WantDeps } from '../src/lib/want-to-play';
import { GROUP, rawItem } from './fixtures';

// Shapes captured from steamcommunity.com (Nov 2026), trimmed, with fake ids.
const topicsHtml = `
<div id="forum_General_1_topics" class="forum_topics">
<div data-panel="{}" role="button" class="forum_topic  sticky" id="forum_General_1_11" data-gidforumtopic="11" data-tooltip-forum="x">
	<a class="forum_topic_overlay" href="https://steamcommunity.com/groups/TestGroup/discussions/0/11/"></a>
	<div class="forum_topic_name ">
		Rules &amp; stuff	</div>
</div>
<div data-panel="{}" role="button" class="forum_topic " id="forum_General_1_12" data-gidforumtopic="12" data-tooltip-forum="x">
	<a class="forum_topic_overlay" href="https://steamcommunity.com/groups/TestGroup/discussions/0/12/"></a>
	<div class="forum_topic_name ">
		<img src="sticky.png"> Want to Play	</div>
</div>
</div>`;

const ext = JSON.stringify({ topic_permissions: { can_view: 1, can_post: 1 }, original_poster: 1, forum_type: 'General' });
const topicHtml = `<script>
$J( function() { InitializeCommentThread( "ForumTopic", "ForumTopic_103582791400000000_10_12", ${JSON.stringify({
  feature: '10',
  feature2: '12',
  owner: '103582791400000000',
  total_count: 2,
  extended_data: ext,
  oldestfirst: true,
  comments_raw: [],
})}, 'https://steamcommunity.com/comment/ForumTopic/', 40 ); } );
</script>`;

// Comment authors come as 32-bit account ids, so these need real SteamID64s (fixtures.ts ids aren't).
const VIEWER_ACCOUNT = '1001';
const FRIEND_ACCOUNT = '1002';
const VIEWER = accountIdToSteamId(VIEWER_ACCOUNT);
const FRIEND = accountIdToSteamId(FRIEND_ACCOUNT);

function commentHtml(gid: string, account: string): string {
  return `<div class="commentthread_comment responsive_body_text   " id="comment_${gid}" style="">
<a class="hoverunderline commentthread_author_link " href="https://steamcommunity.com/id/x" onclick="return Forum_AuthorMenu( this, ${account}, '${gid}' );" data-miniprofile="${account}">
<bdi>x</bdi></a><div class="commentthread_comment_text" id="comment_content_${gid}">…</div></div>`;
}

function renderResponse(comments: { gid: string; account: string; text: string }[]) {
  return {
    success: true,
    total_count: comments.length,
    comments_html: comments.map((c) => commentHtml(c.gid, c.account)).join('\n'),
    comments_raw: Object.fromEntries(comments.map((c) => [c.gid, { text: c.text, author: 'x' }])),
  };
}

describe('discussion parsers', () => {
  it('lists topics and finds the "Want to play" one by title', () => {
    const topics = parseForumTopics(topicsHtml);
    expect(topics.map((t) => t.title)).toEqual(['Rules & stuff', 'Want to Play']);
    expect(findWantTopic(topics)).toMatchObject({ gid: '12', url: 'https://steamcommunity.com/groups/TestGroup/discussions/0/12/' });
    expect(findWantTopic(topics.slice(0, 1))).toBeNull();
  });

  it('reads the comment thread ids from a topic page', () => {
    expect(parseCommentThreadConfig(topicHtml)).toEqual({ owner: '103582791400000000', feature: '10', feature2: '12', extendedData: ext });
    expect(parseCommentThreadConfig('<html></html>')).toBeNull();
  });

  it('pairs comment text with its author', () => {
    const r = parseRenderedComments(
      renderResponse([
        { gid: '501', account: FRIEND_ACCOUNT, text: 'hi' },
        { gid: '502', account: VIEWER_ACCOUNT, text: 'Want to play\n730 - x' },
      ]),
    );
    expect(r.total).toBe(2);
    expect(r.comments).toEqual([
      { gid: '501', author: FRIEND, text: 'hi' },
      { gid: '502', author: VIEWER, text: 'Want to play\n730 - x' },
    ]);
    // Officers still get deleted comments, collapsed.
    const withDeleted = renderResponse([{ gid: '501', account: FRIEND_ACCOUNT, text: '10 - a' }]);
    withDeleted.comments_html = `<div class="commentthread_comment responsive_body_text commentthread_deleted_comment" id="deleted_comment_501">${withDeleted.comments_html}</div>`;
    expect(parseRenderedComments(withDeleted).comments).toEqual([]);
    expect(accountIdToSteamId('48056123')).toBe('76561198008321851');
    expect(() => parseRenderedComments({ success: false, error: 'This profile is private.' })).toThrow('private');
  });
});

describe('want list format', () => {
  it('writes readable lines with store links and reads them back', () => {
    const text = formatWantList([
      { appid: 892970, name: 'Valheim' },
      { appid: 1, name: 'Bad [name]\nhere' },
    ]);
    expect(text).toBe(
      'Want to play\n' +
        '892970 - [url=https://store.steampowered.com/app/892970/]Valheim[/url]\n' +
        '1 - [url=https://store.steampowered.com/app/1/]Bad name here[/url]',
    );
    expect(parseWantList(text)).toEqual([892970, 1]);
  });

  it('accepts hand-written lines and ignores the rest', () => {
    expect(parseWantList('Want to play:\n  730 – CS2\n730 - again\nI also like 440 - TF2 here\n570: Dota')).toEqual([730, 570]);
    expect(parseWantList('no list here')).toEqual([]);
  });

  it("keeps each member's newest comment with a list", () => {
    const wants = collectWants([
      { gid: '1', author: VIEWER, text: '10 - a' },
      { gid: '2', author: FRIEND, text: '20 - b' },
      { gid: '3', author: VIEWER, text: '30 - c\n40 - d' },
      { gid: '4', author: VIEWER, text: 'just chatting' },
    ]);
    expect(wants.get(VIEWER)).toEqual({ appids: [30, 40], gid: '3' });
    expect(wants.get(FRIEND)).toEqual({ appids: [20], gid: '2' });
  });
});

describe('want thread client', () => {
  function setup(initial: { gid: string; account: string; text: string }[]) {
    let comments = [...initial];
    let nextGid = 900;
    const fetchText = vi.fn(async (url: string) => (url.endsWith('/discussions/') ? topicsHtml : topicHtml));
    const posts: { action: string; fields: Record<string, string> }[] = [];
    const postForm = vi.fn(async (url: string, fields: Record<string, string>) => {
      const action = url.match(/ForumTopic\/(\w+)\//)![1];
      posts.push({ action, fields });
      if (action === 'post') comments.push({ gid: String(nextGid++), account: VIEWER_ACCOUNT, text: fields.comment });
      if (action === 'edit') comments = comments.map((c) => (c.gid === fields.gidcomment ? { ...c, text: fields.comment } : c));
      if (action === 'delete') comments = comments.filter((c) => c.gid !== fields.gidcomment);
      return renderResponse(comments);
    });
    const deps: WantDeps = { groupBase: GROUP, fetchText, postForm };
    return { deps, posts };
  }

  it('reads the lists, then posts, edits and deletes your comment', async () => {
    const { deps, posts } = setup([{ gid: '1', account: FRIEND_ACCOUNT, text: formatWantList([{ appid: 20, name: 'B' }]) }]);
    let thread = (await loadWantThread(deps))!;
    expect(thread.topic.title).toBe('Want to Play');
    expect([...thread.wants.keys()]).toEqual([FRIEND]);
    expect(posts[0].fields).toMatchObject({ feature2: '12', extended_data: ext, include_raw: 'true' });
    expect(posts[0].fields.sessionid).toBeUndefined();

    thread = await saveWantList(deps, thread, VIEWER, 'sess', [{ appid: 30, name: 'C' }]);
    expect(posts.at(-2)).toMatchObject({ action: 'post', fields: { sessionid: 'sess' } });
    expect(thread.wants.get(VIEWER)?.appids).toEqual([30]);

    thread = await saveWantList(deps, thread, VIEWER, 'sess', [{ appid: 30, name: 'C' }, { appid: 40, name: 'D' }]);
    expect(posts.at(-2)).toMatchObject({ action: 'edit', fields: { gidcomment: '900' } });
    expect(thread.wants.get(VIEWER)?.appids).toEqual([30, 40]);

    thread = await saveWantList(deps, thread, VIEWER, 'sess', []);
    expect(posts.at(-2)).toMatchObject({ action: 'delete', fields: { gidcomment: '900' } });
    expect(thread.wants.has(VIEWER)).toBe(false);
    expect(thread.wants.get(FRIEND)?.appids).toEqual([20]);
  });

  it('returns null when the group has no "Want to play" topic', async () => {
    const deps: WantDeps = { groupBase: GROUP, fetchText: async () => '<div class="forum_topics"></div>', postForm: vi.fn() };
    expect(await loadWantThread(deps)).toBeNull();
  });
  // The discussions page as Steam serves it (trimmed): the general forum and your permissions.
  const forumPage = (canPost: number) =>
    `<script>InitializeForum( "General_46762618", {"owner":"46762618","type":"General","feature":"0","gidforum":"5681","permissions":{"can_view":1,"can_post":${canPost},"can_reply":1},"start":0,"total_count":0,"pagesize":15}, 'https://steamcommunity.com/forum/46762618/General/' );\n</script>`;

  it('reads where and whether you can start a discussion', () => {
    expect(parseForumConfig(forumPage(1))).toEqual({ actionUrl: 'https://steamcommunity.com/forum/46762618/General/', feature: '0', canPost: true });
    expect(parseForumConfig(forumPage(0))?.canPost).toBe(false);
    expect(parseForumConfig('<html></html>')).toBeNull();
  });

  it('starts the "Want to play" discussion like Steam\'s form, then reads it', async () => {
    const url = 'https://steamcommunity.com/groups/x/discussions/0/777/';
    const fetchText = vi.fn(async (u: string) => (u.endsWith('/discussions/') ? forumPage(1) : topicHtml));
    const postForm = vi.fn(async () => ({ success: 1, topic_url: url }));
    const thread = await createWantTopic({ groupBase: GROUP, fetchText, postForm }, 'sess');
    expect(postForm).toHaveBeenCalledWith('https://steamcommunity.com/forum/46762618/General/createtopic/0/', {
      sessionid: 'sess',
      topic: 'Want to play',
      text: expect.stringContaining('892970 - Valheim'),
    });
    expect(fetchText).toHaveBeenLastCalledWith(url);
    expect(thread).toMatchObject({ topic: { gid: '777', url, title: 'Want to play' }, config: { feature2: '12' } });
    expect(thread.wants.size).toBe(0);
  });

  it('does not post when the group does not let you start discussions, and passes on Steam\'s error', async () => {
    const postForm = vi.fn();
    await expect(createWantTopic({ groupBase: GROUP, fetchText: async () => forumPage(0), postForm }, 's')).rejects.toThrow(/can't start discussions/);
    expect(postForm).not.toHaveBeenCalled();
    const refusing = vi.fn(async () => ({ success: 2, error: 'Too many posts' }));
    await expect(createWantTopic({ groupBase: GROUP, fetchText: async () => forumPage(1), postForm: refusing }, 's')).rejects.toThrow('Too many posts');
  });
});

describe('rows with want lists', () => {
  const member = (steamid: string, isViewer = false): Member => ({
    steamid, name: steamid.slice(-1), avatar: null, profilePrivacy: 'public', isViewer, wishlist: { state: 'ok' }, library: { state: 'ok' },
  });
  const games = new Map([1, 2, 3].map((a) => [a, mapStoreItem(rawItem(a, { name: `G${a}` }), a)]));
  const rows = buildRows({
    members: [member(VIEWER, true), member(FRIEND)],
    wishlists: new Map([[FRIEND, [{ appid: 1, addedAt: 1 }]]]),
    libraries: new Map([[VIEWER, new Map([[2, 0]])]]),
    games,
    viewer: { loggedIn: true, owned: [2], wishlist: [] },
    wants: new Map([[VIEWER, [2, 3]], [FRIEND, [2]]]),
  });
  const byId = new Map(rows.map((r) => [r.info.appid, r]));

  it('adds owned games that are only on want lists', () => {
    expect([...byId.keys()].sort()).toEqual([1, 2, 3]);
    expect(byId.get(2)).toMatchObject({ wantedBy: [VIEWER, FRIEND], viewerWants: true, viewerOwns: true, wishlistedBy: [] });
    expect(byId.get(2)!.ownedBy).toEqual([{ steamid: VIEWER, playtime: 0 }]);
    expect(byId.get(1)!.viewerWants).toBe(false);
    expect(memberHas(byId.get(3)!, VIEWER)).toBe(true);
  });

  it('hides your "Want to play" games with the content filter, unless another shown group has them', () => {
    const v = (o: object) => applyView(rows, { sort: 'name', includeExtras: false, members: null, ...o }).map((r) => r.info.appid);
    expect(v({ showWanted: false })).toEqual([1, 2]); // 2 is also owned
    expect(v({ showWanted: false, showOwned: false })).toEqual([1]);
    expect(v({ showOthers: false })).toEqual([2, 3]);
  });

  it('sorts by "Most in Want to play"; "Most in Wishlist or Library" ignores want lists', () => {
    const sorted = (sort: 'wanted' | 'interest') => applyView(rows, { sort, includeExtras: false, members: null }).map((r) => r.info.appid);
    expect(sorted('wanted')).toEqual([2, 3, 1]);
    // 1: one wishlist; 2: one library (plus two want lists); 3: only a want list.
    expect(sorted('interest')).toEqual([1, 2, 3]);
  });
});
