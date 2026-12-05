import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type ConsoleMessage, type Page, type Response } from '@playwright/test';

const SCREENSHOT_DIR =
  '/home/harshit/.gemini/antigravity/brain/739a6618-f1cc-48f8-b390-307e2ca13f36/qa_screenshots';

mkdirSync(SCREENSHOT_DIR, { recursive: true });

interface RuntimeTracker {
  pageErrors: string[];
  consoleErrors: string[];
  unexpectedHttpErrors: string[];
}

function isExpectedUnauthOrAssetStatus(res: Response): boolean {
  const url = res.url();
  const status = res.status();
  if (status === 401 && url.endsWith('/api/v1/auth/refresh')) {
    return true;
  }
  if (status === 404 && url.endsWith('/favicon.ico')) {
    return true;
  }
  return false;
}

function attachRuntimeTrackers(page: Page, label: string): RuntimeTracker {
  const tracker: RuntimeTracker = {
    pageErrors: [],
    consoleErrors: [],
    unexpectedHttpErrors: [],
  };

  page.on('pageerror', (err) => {
    tracker.pageErrors.push(`[${label}] pageerror: ${err.message}`);
  });

  page.on('console', (msg: ConsoleMessage) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Chromium automatically emits a console error for HTTP 401/404 network responses.
      // Actual unexpected HTTP status codes are asserted directly via `unexpectedHttpErrors`.
      if (!text.startsWith('Failed to load resource: the server responded with a status of')) {
        tracker.consoleErrors.push(`[${label}] console.error: ${text}`);
      }
    }
  });

  page.on('response', (res: Response) => {
    if (res.status() >= 400 && !isExpectedUnauthOrAssetStatus(res)) {
      tracker.unexpectedHttpErrors.push(`[${label}] HTTP ${res.status()} ${res.url()}`);
    }
  });

  return tracker;
}

function assertCleanTracker(tracker: RuntimeTracker) {
  expect(tracker.pageErrors, 'Uncaught page errors').toEqual([]);
  expect(tracker.unexpectedHttpErrors, 'Unexpected HTTP >= 400 responses').toEqual([]);
  expect(tracker.consoleErrors, 'Browser runtime console errors').toEqual([]);
}

async function assertNoHorizontalOverflow(page: Page, contextLabel: string) {
  const metrics = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }));

  expect(
    metrics.scrollWidth,
    `${contextLabel}: documentElement.scrollWidth (${metrics.scrollWidth}) > innerWidth (${metrics.innerWidth})`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
  expect(
    metrics.bodyScrollWidth,
    `${contextLabel}: body.scrollWidth (${metrics.bodyScrollWidth}) > innerWidth (${metrics.innerWidth})`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

async function capture(page: Page, filename: string) {
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, filename),
    fullPage: false,
  });
}

test.describe('Phase 7: Live E2E Workflows & Responsive Visual QA', () => {
  test('executes all 15 live E2E workflows with realtime Socket.IO and verifies responsive viewports', async ({
    browser,
  }) => {
    test.setTimeout(180_000);

    const runId = Date.now().toString(36);
    const aliceEmail = `alice.${runId}@example.com`;
    const aliceUsername = `alice_${runId}`;
    const aliceName = 'Alice QA';
    const alicePassword = 'StrongPassword123!';

    const bobEmail = `bob.${runId}@example.com`;
    const bobUsername = `bob_${runId}`;
    const bobName = 'Bob QA';
    const bobPassword = 'StrongPassword123!';

    const orgName = `QA Workspace ${runId}`;
    const boardName = `Sprint QA ${runId}`;
    const editedCardTitle = `Live Card Edited ${runId}`;
    const realtimeCardTitle = `Realtime Sync Card ${runId}`;

    const aliceContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const bobContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });

    const alicePage = await aliceContext.newPage();
    const bobPage = await bobContext.newPage();

    const aliceTracker = attachRuntimeTrackers(alicePage, 'Alice');
    const bobTracker = attachRuntimeTrackers(bobPage, 'Bob');

    try {
      // =====================================================================
      // 1. AUTHENTICATION (Alice & Bob real /api/v1/auth/register + MongoDB)
      // =====================================================================
      await alicePage.goto('/login');
      await expect(alicePage.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
      await assertNoHorizontalOverflow(alicePage, 'Login 1440px');
      await capture(alicePage, '01-login-1440-light.png');

      await alicePage.goto('/signup');
      await expect(alicePage.getByRole('heading', { name: 'Create your account' })).toBeVisible();
      await alicePage.getByLabel('Full name').fill(aliceName);
      await alicePage.getByLabel('Username').fill(aliceUsername);
      await alicePage.getByLabel('Email address').fill(aliceEmail);
      await alicePage.getByLabel('Password', { exact: true }).fill(alicePassword);
      await alicePage.getByLabel('Confirm password', { exact: true }).fill(alicePassword);
      await alicePage.getByRole('button', { name: 'Create account' }).click();

      await alicePage.waitForURL('**/dashboard');
      await expect(alicePage.getByRole('heading', { name: /Welcome, Alice QA/i })).toBeVisible();

      // Sign up Bob in separate authenticated session
      await bobPage.goto('/signup');
      await bobPage.getByLabel('Full name').fill(bobName);
      await bobPage.getByLabel('Username').fill(bobUsername);
      await bobPage.getByLabel('Email address').fill(bobEmail);
      await bobPage.getByLabel('Password', { exact: true }).fill(bobPassword);
      await bobPage.getByLabel('Confirm password', { exact: true }).fill(bobPassword);
      await bobPage.getByRole('button', { name: 'Create account' }).click();

      await bobPage.waitForURL('**/dashboard');
      await expect(bobPage.getByRole('heading', { name: /Welcome, Bob QA/i })).toBeVisible();

      // =====================================================================
      // 2. ORGANIZATION CREATION (Alice creates workspace + reload persistence)
      // =====================================================================
      await alicePage.getByRole('button', { name: 'Create first organization' }).click();
      await alicePage.getByLabel('Organization name').fill(orgName);
      await alicePage
        .getByLabel('Description (optional)')
        .fill('Live MongoDB E2E verification workspace');
      await alicePage.getByRole('button', { name: 'Create organization' }).click();

      await expect(alicePage.getByText(orgName).first()).toBeVisible();
      await alicePage.reload();
      await expect(alicePage.getByRole('heading', { name: orgName })).toBeVisible();

      // =====================================================================
      // 3. ORGANIZATION MEMBER MANAGEMENT (Alice invites Bob + role check)
      // =====================================================================
      await alicePage.getByRole('link', { name: 'Members' }).click();
      await alicePage.waitForURL('**/members');
      await expect(alicePage.getByRole('heading', { name: /Members/i }).first()).toBeVisible();

      await alicePage.getByRole('button', { name: 'Add member' }).click();
      await alicePage.getByLabel('User email').fill(bobEmail);
      await alicePage.locator('.org-members__add-box select').selectOption('member');
      await alicePage.locator('.org-members__add-box button[type="submit"]').click();

      await expect(alicePage.getByText(bobEmail)).toBeVisible();
      await expect(alicePage.getByText(bobName).first()).toBeVisible();

      // Verify Bob sees the workspace in his separate session after reload
      await bobPage.reload();
      await expect(bobPage.getByText(orgName).first()).toBeVisible();

      // =====================================================================
      // 4. BOARD CREATION (+ add Bob to board so he can participate)
      // =====================================================================
      await alicePage.getByRole('link', { name: 'Boards' }).click();
      await alicePage.waitForURL('**/boards');
      await alicePage.getByRole('button', { name: 'New board' }).click();
      await alicePage.getByLabel('Board name').fill(boardName);
      await alicePage
        .getByLabel('Description (optional)')
        .fill('Realtime Kanban board under live test');
      await alicePage.getByRole('button', { name: 'Create board' }).click();

      const boardTile = alicePage.locator('.board-tile', { hasText: boardName }).first();
      await expect(boardTile).toBeVisible();
      await boardTile.click();
      await alicePage.waitForURL('**/boards/*');
      const boardUrl = alicePage.url();
      await expect(alicePage.getByRole('heading', { name: boardName })).toBeVisible();

      // Add Bob to the board via Board members tab (sourced strictly from org members)
      await alicePage.getByRole('button', { name: 'Board members' }).click();
      await alicePage.getByRole('button', { name: 'Add board member' }).click();
      await expect(alicePage.locator('.org-members__add-box select').first()).toContainText(
        bobName,
      );
      await alicePage.locator('.org-members__add-box button[type="submit"]').click();
      await expect(alicePage.getByText(bobName).first()).toBeVisible();

      // Switch back to Board overview
      await alicePage.getByRole('button', { name: 'Board overview' }).click();

      // Open the same board in Bob's live browser session BEFORE mutations for realtime checks!
      await bobPage.goto(boardUrl);
      await expect(bobPage.getByRole('heading', { name: boardName })).toBeVisible();
      await expect(bobPage.getByLabel('Realtime board status')).toContainText(/Live sync on/i, {
        timeout: 15_000,
      });
      await expect(alicePage.getByLabel('Realtime board status')).toContainText(/Live sync on/i, {
        timeout: 15_000,
      });

      // =====================================================================
      // 5. LIST CREATION ("To Do" and "In Progress")
      // =====================================================================
      await alicePage.getByRole('button', { name: 'Add list' }).click();
      await alicePage.getByLabel('List name').fill('To Do');
      await alicePage.getByRole('button', { name: 'Create list' }).click();
      await expect(alicePage.getByRole('article', { name: 'List To Do' })).toBeVisible();

      // Button toggled back to 'Add list' after submit
      await alicePage.getByRole('button', { name: 'Add list' }).click();
      await alicePage.getByLabel('List name').fill('In Progress');
      await alicePage.getByRole('button', { name: 'Create list' }).click();
      await expect(alicePage.getByRole('article', { name: 'List In Progress' })).toBeVisible();

      // Also verify Bob received the lists over Socket.IO without reloading!
      await expect(bobPage.getByRole('article', { name: 'List To Do' })).toBeVisible({
        timeout: 15_000,
      });
      await expect(bobPage.getByRole('article', { name: 'List In Progress' })).toBeVisible({
        timeout: 15_000,
      });

      // =====================================================================
      // 9 (early setup). LABELS: Create label on board so we can attach in modal
      // =====================================================================
      await alicePage.getByRole('button', { name: /^Labels \(/ }).click();
      await alicePage.getByLabel('Label name').fill('Backend');
      await alicePage.getByRole('button', { name: 'Add label' }).click();
      await expect(alicePage.locator('.labels-manager')).toContainText('Backend');
      await alicePage.getByRole('button', { name: 'Hide labels' }).click();

      // =====================================================================
      // 6. CARD CREATION & EDITING
      // =====================================================================
      const todoColumn = alicePage.getByRole('article', { name: 'List To Do' });
      await todoColumn.getByRole('button', { name: '+ Add card' }).click();
      await todoColumn.getByLabel('Card title').fill('Draft initial task');
      await todoColumn.getByRole('button', { name: 'Add card' }).click();

      await expect(
        todoColumn.getByRole('button', { name: 'Open card Draft initial task' }),
      ).toBeVisible();

      // Open Card Detail Modal & edit title, description, due date & assign Bob
      await todoColumn.getByRole('button', { name: 'Open card Draft initial task' }).click();
      const modal = alicePage.getByRole('dialog');
      await expect(modal).toBeVisible();
      await modal.getByLabel('Title', { exact: true }).fill(editedCardTitle);
      await modal
        .getByPlaceholder('Add a more detailed description...')
        .fill('Persisted in MongoDB 8 via real API.');
      await modal.getByLabel('Due date').fill('2026-12-20');

      // =====================================================================
      // 8. MEMBER ASSIGNMENT (Assign Bob to trigger real assignment + notif)
      // =====================================================================
      await modal.getByRole('checkbox', { name: new RegExp(bobName) }).check();
      await modal.getByRole('button', { name: 'Save changes' }).click();
      await expect(modal.getByRole('heading', { name: editedCardTitle })).toBeVisible({
        timeout: 10_000,
      });
      await expect(modal.getByRole('checkbox', { name: new RegExp(bobName) })).toBeChecked();

      // =====================================================================
      // 9. ATTACH LABEL TO CARD
      // =====================================================================
      await modal.getByRole('button', { name: /Backend/ }).click();
      await expect(modal.getByRole('button', { name: /Backend/ })).toHaveClass(/btn--primary/, {
        timeout: 10_000,
      });

      // =====================================================================
      // 7. CARD MOVEMENT (Move card from "To Do" to "In Progress")
      // =====================================================================
      await modal.locator('#card-move-list').selectOption({ label: 'In Progress' });
      await modal.getByRole('button', { name: 'Move card' }).click();
      await expect(modal).toContainText(/In list: In Progress/i, { timeout: 10_000 });

      // =====================================================================
      // 10. COMMENTS (Alice posts comment inside Card Detail Modal)
      // =====================================================================
      await modal.getByPlaceholder('Write a comment...').fill('Initial API wiring complete');
      await modal.getByRole('button', { name: 'Post comment' }).click();
      await expect(modal.locator('.comments-list')).toContainText('Initial API wiring complete', {
        timeout: 10_000,
      });

      // Capture modal screenshot in 1440px before closing
      await capture(alicePage, '05-card-detail-modal-1440-light.png');
      await modal.getByRole('button', { name: 'Close card dialog' }).click();
      await expect(modal).toBeHidden();

      // Reload Alice's browser & verify card edits, list move, label, assignee persisted in MongoDB!
      await alicePage.reload();
      const inProgressColumn = alicePage.getByRole('article', { name: 'List In Progress' });
      const movedCardBtn = inProgressColumn.getByRole('button', {
        name: `Open card ${editedCardTitle}`,
      });
      await expect(movedCardBtn).toBeVisible();
      await expect(inProgressColumn).toContainText('Backend');

      // =====================================================================
      // 13. REALTIME UPDATES (Alice adds a brand new card -> Bob sees it live without reload!)
      // =====================================================================
      const aliceTodoAfterReload = alicePage.getByRole('article', { name: 'List To Do' });
      await aliceTodoAfterReload.getByRole('button', { name: '+ Add card' }).click();
      await aliceTodoAfterReload.getByLabel('Card title').fill(realtimeCardTitle);
      await aliceTodoAfterReload.getByRole('button', { name: 'Add card' }).click();

      await expect(
        bobPage
          .getByRole('article', { name: 'List To Do' })
          .getByRole('button', { name: `Open card ${realtimeCardTitle}` }),
      ).toBeVisible({ timeout: 15_000 });

      // =====================================================================
      // 11. NOTIFICATIONS (Bob receives real unread notification & marks read)
      // =====================================================================
      const bobBellBtn = bobPage.getByRole('button', { name: /Notifications/i });
      await expect(bobBellBtn).toContainText(/\d+/, { timeout: 15_000 });
      await bobBellBtn.click();
      const bobNotifPopover = bobPage.getByRole('dialog', { name: 'Notification center' });
      await expect(bobNotifPopover).toBeVisible();
      await expect(bobNotifPopover).toContainText(editedCardTitle);
      await bobPage.keyboard.press('Escape');
      await expect(bobNotifPopover).toBeHidden();

      await bobPage.getByRole('link', { name: 'Notifications' }).click();
      await bobPage.waitForURL('**/notifications');
      await expect(bobPage.getByLabel('Notifications list')).toContainText(editedCardTitle);
      await bobPage.getByRole('button', { name: 'Mark all as read' }).click();
      await expect(bobPage.getByRole('button', { name: 'Mark all as read' })).toBeDisabled({
        timeout: 10_000,
      });
      await bobPage.reload();
      await expect(bobPage.getByLabel('Unread')).toHaveCount(0);

      // =====================================================================
      // 12. ACTIVITY (Global Activity page & Board Activity tab)
      // =====================================================================
      await alicePage.getByRole('button', { name: 'Board activity' }).click();
      await expect(alicePage.locator('main')).toContainText(editedCardTitle);

      await alicePage.getByRole('link', { name: 'Activity' }).click();
      await alicePage.waitForURL('**/activity');
      await expect(alicePage.getByLabel('Activity timeline')).toContainText(boardName);

      // =====================================================================
      // GLOBAL SEARCH VERIFICATION (/search against real API results)
      // =====================================================================
      await alicePage.getByRole('link', { name: 'Search' }).click();
      await alicePage.waitForURL('**/search');
      await alicePage.getByLabel('Search query').fill(editedCardTitle);
      await expect(alicePage.getByLabel('Global search')).toContainText(editedCardTitle, {
        timeout: 10_000,
      });

      // =====================================================================
      // 14. THEME PERSISTENCE (Light -> Dark on SettingsPage -> reload persists)
      // =====================================================================
      await alicePage.getByRole('link', { name: 'Settings' }).click();
      await alicePage.waitForURL('**/settings');
      await alicePage.getByRole('button', { name: 'Appearance' }).click();
      await alicePage
        .getByRole('group', { name: 'Theme mode selection' })
        .getByRole('button', { name: /^Dark/i })
        .click();
      await expect(alicePage.locator('html')).toHaveAttribute('data-theme', 'dark');
      await alicePage.reload();
      await expect(alicePage.locator('html')).toHaveAttribute('data-theme', 'dark');

      // =====================================================================
      // STEP 4: RESPONSIVE & DARK/LIGHT VIEWPORT AUDIT + SCREENSHOTS
      // Viewports: 1440x900, 1280x800, 768x1024, 390x844
      // =====================================================================
      const boardPath = new URL(boardUrl).pathname;
      const orgIdMatch = await alicePage.evaluate((idKeyPrefix) => {
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const k = window.localStorage.key(i);
          if (k?.startsWith(idKeyPrefix)) {
            return window.localStorage.getItem(k);
          }
        }
        return null;
      }, 'trello:selectedOrganizationId:');

      // Capture Dark Mode at 1440x900 on Board & Dashboard before returning to Light
      await alicePage.goto(boardPath);
      await expect(alicePage.getByRole('heading', { name: boardName })).toBeVisible();
      await assertNoHorizontalOverflow(alicePage, 'Board 1440px dark');
      await capture(alicePage, '06-board-1440-dark.png');

      await alicePage.goto('/settings');
      await alicePage.getByRole('button', { name: 'Appearance' }).click();
      await alicePage
        .getByRole('group', { name: 'Theme mode selection' })
        .getByRole('button', { name: /^Light/i })
        .click();
      await expect(alicePage.locator('html')).toHaveAttribute('data-theme', 'light');

      const responsiveRoutes: Array<{ route: string; slug: string; waitText: string }> = [
        { route: '/dashboard', slug: 'dashboard', waitText: orgName },
        ...(orgIdMatch
          ? [{ route: `/workspaces/${orgIdMatch}`, slug: 'workspace', waitText: orgName }]
          : []),
        { route: '/boards', slug: 'boards', waitText: boardName },
        { route: boardPath, slug: 'board', waitText: editedCardTitle },
        { route: '/members', slug: 'members', waitText: bobEmail },
        { route: '/notifications', slug: 'notifications', waitText: 'Notifications' },
        { route: '/activity', slug: 'activity', waitText: 'Activity' },
        { route: '/search', slug: 'search', waitText: 'Search' },
        { route: '/settings', slug: 'settings', waitText: 'Account' },
      ];

      const viewports: Array<{ width: number; height: number; tag: string }> = [
        { width: 1440, height: 900, tag: '1440' },
        { width: 1280, height: 800, tag: '1280' },
        { width: 768, height: 1024, tag: '768' },
        { width: 390, height: 844, tag: '390' },
      ];

      for (const vp of viewports) {
        await alicePage.setViewportSize({ width: vp.width, height: vp.height });

        for (const item of responsiveRoutes) {
          await alicePage.goto(item.route);
          await expect(alicePage.locator('main')).toContainText(item.waitText, { timeout: 10_000 });
          await assertNoHorizontalOverflow(alicePage, `${item.slug} @ ${vp.tag}`);

          // Capture screenshots of key surfaces at each viewport
          if (
            vp.tag === '1440' &&
            ['dashboard', 'workspace', 'boards', 'board', 'search', 'settings'].includes(item.slug)
          ) {
            await capture(alicePage, `vp1440-${item.slug}.png`);
          }
          if (vp.tag === '1280' && ['dashboard', 'board'].includes(item.slug)) {
            await capture(alicePage, `vp1280-${item.slug}.png`);
          }
          if (vp.tag === '768' && ['dashboard', 'board', 'members'].includes(item.slug)) {
            await capture(alicePage, `vp768-${item.slug}.png`);
          }
          if (vp.tag === '390' && ['dashboard', 'board', 'settings'].includes(item.slug)) {
            await capture(alicePage, `vp390-${item.slug}.png`);
          }
        }

        // Verify mobile navigation drawer opens & closes cleanly on tablet (768px) and mobile (390px)
        if (vp.width < 1024) {
          await alicePage.goto('/dashboard');
          const menuBtn = alicePage.getByRole('button', { name: 'Open navigation menu' });
          await expect(menuBtn).toBeVisible();
          await menuBtn.click();
          const drawer = alicePage.getByRole('dialog', { name: 'Mobile navigation' });
          await expect(drawer).toBeVisible();
          if (vp.tag === '390') {
            await capture(alicePage, 'vp390-mobile-drawer.png');
          }
          await alicePage.keyboard.press('Escape');
          await expect(drawer).toBeHidden();
        }
      }

      // Reset to 1440x900 for sign-out / sign-in verification
      await alicePage.setViewportSize({ width: 1440, height: 900 });

      // =====================================================================
      // 15. SIGN-OUT & SIGN-IN (Verifies session clear, route protection & DB re-login)
      // =====================================================================
      await alicePage.getByRole('button', { name: 'Sign out' }).click();
      await alicePage.waitForURL('**/login');

      // Confirm protected routes cannot be accessed while signed out
      await alicePage.goto('/dashboard');
      await alicePage.waitForURL('**/login');

      // Sign back in with Alice's persisted MongoDB account
      await alicePage.getByLabel('Email address').fill(aliceEmail);
      await alicePage.getByLabel('Password', { exact: true }).fill(alicePassword);
      await alicePage.getByRole('button', { name: 'Sign in' }).click();

      await alicePage.waitForURL('**/dashboard');
      await expect(alicePage.getByRole('heading', { name: orgName })).toBeVisible();
      await expect(alicePage.getByText(boardName).first()).toBeVisible();

      assertCleanTracker(aliceTracker);
      assertCleanTracker(bobTracker);
    } finally {
      await aliceContext.close();
      await bobContext.close();
    }
  });
});
