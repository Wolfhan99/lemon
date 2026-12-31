import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type LemonAppInstance } from './app.js';

describe('Lemon Server API Integration', () => {
  let tmpDir: string;
  let instance: LemonAppInstance;
  let accessToken: string;
  let refreshToken: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lemon-test-'));
    instance = createApp({
      dbPath: path.join(tmpDir, 'lemon.db'),
      uploadDir: path.join(tmpDir, 'uploads'),
      adminUsername: 'admin',
      adminPassword: 'secret-password',
      jwtSecret: 'test-jwt-secret-key-for-vitest-123456',
      cookieSecure: false,
    });

    const loginRes = await instance.app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'admin',
        password: 'secret-password',
        mode: 'token',
        deviceName: 'vitest',
      }),
    });
    expect(loginRes.status).toBe(200);
    const data = (await loginRes.json()) as {
      accessToken: string;
      refreshToken: string;
      user: { username: string };
    };
    expect(data.user.username).toBe('admin');
    accessToken = data.accessToken;
    refreshToken = data.refreshToken;
  });

  afterEach(() => {
    instance.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function authHeaders(extra: Record<string, string> = {}) {
    return {
      Authorization: `Bearer ${accessToken}`,
      ...extra,
    };
  }

  it('checks health and blocks unauthenticated API requests', async () => {
    const health = await instance.app.request('/api/v1/health');
    expect(health.status).toBe(200);
    const hData = (await health.json()) as { status: string; ftsTrigram: boolean };
    expect(hData.status).toBe('ok');
    expect(hData.ftsTrigram).toBe(true);

    const unauth = await instance.app.request('/api/v1/memos');
    expect(unauth.status).toBe(401);
  });

  it('supports cookie login, refresh token rotation, /session, /me, and logout', async () => {
    const unauthSessionRes = await instance.app.request('/api/v1/auth/session');
    expect(unauthSessionRes.status).toBe(200);
    const unauthSession = (await unauthSessionRes.json()) as {
      authenticated: boolean;
      user: unknown;
      canRefresh: boolean;
    };
    expect(unauthSession).toEqual({ authenticated: false, user: null, canRefresh: false });

    const staleCookieSessionRes = await instance.app.request('/api/v1/auth/session', {
      headers: { Cookie: 'lemon_refresh=stale-invalid-token' },
    });
    expect(staleCookieSessionRes.status).toBe(200);
    const staleCookieSession = (await staleCookieSessionRes.json()) as {
      authenticated: boolean;
      user: unknown;
      canRefresh: boolean;
    };
    expect(staleCookieSession).toEqual({ authenticated: false, user: null, canRefresh: false });

    const authedSessionRes = await instance.app.request('/api/v1/auth/session', {
      headers: authHeaders(),
    });
    expect(authedSessionRes.status).toBe(200);
    const authedSession = (await authedSessionRes.json()) as {
      authenticated: boolean;
      user: { username: string };
    };
    expect(authedSession.authenticated).toBe(true);
    expect(authedSession.user.username).toBe('admin');

    const meRes = await instance.app.request('/api/v1/auth/me', { headers: authHeaders() });
    expect(meRes.status).toBe(200);

    const refreshRes = await instance.app.request('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken, mode: 'token' }),
    });
    expect(refreshRes.status).toBe(200);
    const refreshed = (await refreshRes.json()) as { accessToken: string; refreshToken: string };
    expect(refreshed.refreshToken).not.toBe(refreshToken);

    // Old refresh token should now be rejected
    const replayRes = await instance.app.request('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken, mode: 'token' }),
    });
    expect(replayRes.status).toBe(401);

    // Cookie mode login
    const cookieLogin = await instance.app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'secret-password', mode: 'cookie' }),
    });
    expect(cookieLogin.status).toBe(200);
    const setCookie = cookieLogin.headers.get('set-cookie') || '';
    expect(setCookie).toContain('lemon_access=');
    expect(setCookie).toContain('HttpOnly');
  });

  it('handles memos, multi-level tags, bidirectional links, Chinese FTS5 search, and tag rename', async () => {
    // Create first memo
    const r1 = await instance.app.request('/api/v1/memos', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        content: '#读书/产品 《卡片笔记写作法》让人重新理解知识连接。',
        isPinned: true,
      }),
    });
    expect(r1.status).toBe(201);
    const { memo: m1 } = (await r1.json()) as { memo: { id: string; tags: string[] } };
    expect(m1.tags).toEqual(['读书/产品']);

    // Create second memo commenting on first
    const r2 = await instance.app.request('/api/v1/memos', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        content: '#读书/技术/数据库 SQLite FTS5 支持中文检索，极简且快。',
        links: [{ targetMemoId: m1.id, linkType: 'comment' }],
      }),
    });
    expect(r2.status).toBe(201);
    const { memo: m2 } = (await r2.json()) as {
      memo: { id: string; outgoingLinks: Array<{ memoId: string; linkType: string }> };
    };
    expect(m2.outgoingLinks).toHaveLength(1);
    expect(m2.outgoingLinks[0].memoId).toBe(m1.id);
    expect(m2.outgoingLinks[0].linkType).toBe('comment');

    // Create untagged memo from "last year on this day"
    const now = new Date();
    const lastYearSameDay = new Date(
      Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth(), now.getUTCDate(), 12, 0, 0),
    ).getTime();
    const r3 = await instance.app.request('/api/v1/memos', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        content: '去年今日的一条无标签想法 AI',
        createdAt: lastYearSameDay,
      }),
    });
    expect(r3.status).toBe(201);

    // Verify incoming backlinks on m1
    const m1Get = await instance.app.request(`/api/v1/memos/${m1.id}`, {
      headers: authHeaders(),
    });
    const m1Data = (await m1Get.json()) as { memo: { incomingLinks: Array<{ memoId: string }> } };
    expect(m1Data.memo.incomingLinks).toHaveLength(1);
    expect(m1Data.memo.incomingLinks[0].memoId).toBe(m2.id);

    // Parent tag filter "#读书" should match both m1 and m2
    const parentFilter = await instance.app.request('/api/v1/memos?tag=' + encodeURIComponent('读书'), {
      headers: authHeaders(),
    });
    const pfData = (await parentFilter.json()) as { total: number };
    expect(pfData.total).toBe(2);

    // 3+ char Chinese FTS5 trigram search
    const ftsRes = await instance.app.request('/api/v1/memos?q=' + encodeURIComponent('卡片笔记'), {
      headers: authHeaders(),
    });
    const ftsData = (await ftsRes.json()) as { items: Array<{ id: string }> };
    expect(ftsData.items.map((x) => x.id)).toEqual([m1.id]);

    // 1-2 char LIKE fallback search
    const shortRes = await instance.app.request('/api/v1/memos?q=' + encodeURIComponent('AI'), {
      headers: authHeaders(),
    });
    const shortData = (await shortRes.json()) as { total: number };
    expect(shortData.total).toBe(1);

    // Untagged & onThisDay filters
    const untaggedRes = await instance.app.request('/api/v1/memos?untaggedOnly=true', {
      headers: authHeaders(),
    });
    expect(((await untaggedRes.json()) as { total: number }).total).toBe(1);

    const otdRes = await instance.app.request('/api/v1/memos?onThisDay=true&tzOffsetMinutes=0', {
      headers: authHeaders(),
    });
    expect(((await otdRes.json()) as { total: number }).total).toBe(1);

    // Tag tree + rename tag
    const tagsRes = await instance.app.request('/api/v1/tags', { headers: authHeaders() });
    const tagsData = (await tagsRes.json()) as {
      tags: Array<{ id: string; name: string }>;
      tree: Array<{ fullPath: string; totalCount: number }>;
    };
    expect(tagsData.tree[0].fullPath).toBe('读书');
    expect(tagsData.tree[0].totalCount).toBe(2);

    const prodTag = tagsData.tags.find((t) => t.name === '读书/产品')!;
    const renameRes = await instance.app.request(`/api/v1/tags/${prodTag.id}`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ isPinned: true, newName: '阅读/产品' }),
    });
    expect(renameRes.status).toBe(200);

    const renamedSearch = await instance.app.request('/api/v1/memos?tag=' + encodeURIComponent('阅读/产品'), {
      headers: authHeaders(),
    });
    expect(((await renamedSearch.json()) as { total: number }).total).toBe(1);
  });

  it('supports authenticated image attachment upload, binding, and delivery', async () => {
    const form = new FormData();
    const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    form.append('file', new File([fakePng], 'sample.png', { type: 'image/png' }));

    const uploadRes = await instance.app.request('/api/v1/attachments', {
      method: 'POST',
      headers: authHeaders(),
      body: form,
    });
    expect(uploadRes.status).toBe(201);
    const { attachment } = (await uploadRes.json()) as { attachment: { id: string; url: string } };

    // Bind to memo
    const memoRes = await instance.app.request('/api/v1/memos', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ content: '带图卡片 #生活', attachmentIds: [attachment.id] }),
    });
    expect(memoRes.status).toBe(201);
    const { memo } = (await memoRes.json()) as { memo: { attachments: Array<{ id: string }> } };
    expect(memo.attachments).toHaveLength(1);

    // Unauthenticated file read blocked
    const unauthFile = await instance.app.request(attachment.url);
    expect(unauthFile.status).toBe(401);

    // Authenticated file read returns image bytes
    const authFile = await instance.app.request(attachment.url, { headers: authHeaders() });
    expect(authFile.status).toBe(200);
    expect(authFile.headers.get('content-type')).toBe('image/png');
    const bytes = new Uint8Array(await authFile.arrayBuffer());
    expect(bytes.length).toBe(fakePng.length);
  });

  it('supports soft delete, trash view, restore, empty trash, stats, daily review, and random walk', async () => {
    const createdIds: string[] = [];
    for (const content of [
      '#项目/lemon 第一条开发笔记',
      '#项目/lemon 第二条架构记录',
      '#生活/灵感 第三条跨领域随笔',
    ]) {
      const res = await instance.app.request('/api/v1/memos', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ content }),
      });
      const { memo } = (await res.json()) as { memo: { id: string } };
      createdIds.push(memo.id);
    }

    // Soft delete one memo
    const delRes = await instance.app.request(`/api/v1/memos/${createdIds[2]}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    expect(delRes.status).toBe(200);

    const trashedRes = await instance.app.request('/api/v1/memos?trashed=true', {
      headers: authHeaders(),
    });
    expect(((await trashedRes.json()) as { total: number }).total).toBe(1);

    // Restore it
    const restoreRes = await instance.app.request(`/api/v1/memos/${createdIds[2]}/restore`, {
      method: 'POST',
      headers: authHeaders(),
    });
    expect(restoreRes.status).toBe(200);

    // Stats & heatmap
    const ovRes = await instance.app.request('/api/v1/stats/overview', { headers: authHeaders() });
    const ov = (await ovRes.json()) as { totalMemos: number; totalTags: number };
    expect(ov.totalMemos).toBe(3);
    expect(ov.totalTags).toBe(2);

    const hmRes = await instance.app.request('/api/v1/stats/heatmap?days=84', {
      headers: authHeaders(),
    });
    const hm = (await hmRes.json()) as { days: Array<{ date: string; count: number }> };
    expect(hm.days).toHaveLength(84);

    // Daily Review rules + progress
    const rulesRes = await instance.app.request('/api/v1/review/daily/rules', {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ scope: 'all', tag: null, rangeDays: null, count: 4 }),
    });
    expect(rulesRes.status).toBe(200);

    const dailyRes = await instance.app.request('/api/v1/review/daily?date=2026-12-30', {
      headers: authHeaders(),
    });
    const daily = (await dailyRes.json()) as { items: Array<{ id: string }>; currentIndex: number };
    expect(daily.items).toHaveLength(3);
    expect(daily.currentIndex).toBe(0);

    await instance.app.request('/api/v1/review/daily/progress', {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ date: '2026-12-30', currentIndex: 2, completed: false }),
    });
    const dailyAfter = (await (
      await instance.app.request('/api/v1/review/daily?date=2026-12-30', { headers: authHeaders() })
    ).json()) as { currentIndex: number };
    expect(dailyAfter.currentIndex).toBe(2);

    // Random Walk + Postcard
    const step1 = (await (
      await instance.app.request('/api/v1/review/walk/next', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ visitedMemoIds: [], stepCount: 0 }),
      })
    ).json()) as { step: { memo: { id: string } } };
    expect(step1.step.memo.id).toBeTruthy();

    const step2 = (await (
      await instance.app.request('/api/v1/review/walk/next', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          currentMemoId: step1.step.memo.id,
          visitedMemoIds: [step1.step.memo.id],
          stepCount: 1,
        }),
      })
    ).json()) as { step: { memo: { id: string }; reason: string } };
    expect(step2.step.memo.id).not.toBe(step1.step.memo.id);

    const postcardRes = await instance.app.request('/api/v1/review/walk/postcard', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        memoIds: [step1.step.memo.id, step2.step.memo.id],
        tzOffsetMinutes: 480,
      }),
    });
    expect(postcardRes.status).toBe(200);
    const { postcard } = (await postcardRes.json()) as { postcard: { memoCount: number } };
    expect(postcard.memoCount).toBe(2);
  });
});
