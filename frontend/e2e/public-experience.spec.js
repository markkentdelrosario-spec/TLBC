import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';

async function mockGet(page, path, handler) {
  await page.route('**/*', (route) => {
    const request = route.request();
    const requestUrl = new URL(request.url());
    if (
      request.method() === 'GET' &&
      request.resourceType() !== 'document' &&
      requestUrl.pathname.replace(/\/+$/, '').endsWith(path)
    ) {
      return handler(route);
    }
    return route.continue();
  });
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('background music stays hidden across public routes and credits Uppbeat on sign-in', async ({ page }) => {
  await page.goto('/');

  const audio = page.locator('audio');
  await expect(audio).toHaveCount(1);
  await expect(audio).toHaveAttribute('src', '/audio/Soundtrack.mp3');
  await expect(audio).toHaveAttribute('loop');
  await expect(audio).toHaveAttribute('preload', 'auto');
  await expect(audio).not.toHaveAttribute('controls');
  await expect.poll(() => audio.evaluate((element) => element.volume)).toBe(0.2);
  await audio.evaluate((element) => {
    element.dataset.persistenceCheck = 'mounted';
  });

  await page.evaluate(() => {
    window.history.pushState({}, '', '/login');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('License code: L03YFYXZ45JWFSXQ')).toBeVisible();
  await expect(audio).toHaveCount(1);
  await expect(audio).toHaveAttribute('data-persistence-check', 'mounted');
});

test('public home page exposes primary navigation and passes automated accessibility checks', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'The Life Builder Church' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Events', exact: true })).toBeVisible();

  const accessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(accessibility.violations).toEqual([]);
});

test('events page renders public events returned by the API', async ({ page }) => {
  await mockGet(page, '/events', (route) =>
    route.fulfill({
      json: {
        events: [{
          _id: 'community-day',
          title: 'Community Day',
          description: 'A day to connect with neighbors.',
          eventDate: '2099-12-01T00:00:00.000Z',
          startTime: '10:00',
          location: 'Church Hall',
          category: 'Outreach',
        }],
      },
    })
  );

  await page.goto('/events?eventId=community-day');
  await expect(page.getByRole('heading', { name: 'Church events' })).toBeVisible();
  await expect(page.getByText('Community Day', { exact: true })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Add Community Day to calendar' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('community-day.ics');
  const calendar = await readFile(await download.path(), 'utf8');
  expect(calendar).toContain('SUMMARY:Community Day');
});

test('public events page offers retry after a failed request', async ({ page }) => {
  let requests = 0;
  await mockGet(page, '/events', (route) => {
    requests += 1;
    if (requests === 1) {
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Events are temporarily unavailable.' }),
      });
    }
    return route.fulfill({ json: { events: [] } });
  });

  await page.goto('/events');
  await expect(page.getByRole('alert')).toContainText('Events are temporarily unavailable.');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(requests).toBe(2);
});

test('ministries page renders published ministry descriptions', async ({ page }) => {
  await mockGet(page, '/ministries', (route) =>
    route.fulfill({
      json: {
        ministries: [{
          slug: 'worship-ministry',
          name: 'Worship Ministry',
          description: 'Serve through music and worship.',
        }],
      },
    })
  );

  await page.goto('/ministries');
  await expect(page.getByRole('heading', { name: /There’s room for you to belong and serve/ })).toBeVisible();
  await expect(page.getByText('Serve through music and worship.')).toBeVisible();
});

test('unauthenticated dashboard access redirects to sign in', async ({ page }) => {
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'WELCOME BACK !' })).toBeVisible();
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
});

test('public pages show and clear the connection-lost notice', async ({ page, context }) => {
  await mockGet(page, '/events', (route) =>
    route.fulfill({ json: { events: [] } })
  );
  await page.goto('/events');
  await expect(page.getByRole('heading', { name: 'Church events' })).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByRole('status')).toContainText('Your device appears to be offline.');
  await context.setOffline(false);
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('signed-in members receive QR confirmations and use Bible reading features', async ({ page }) => {
  test.setTimeout(60_000);
  const savedBookmarks = [];
  const planProgress = [];
  let attendanceSocket;
  let attendanceSocketConnected = false;

  async function expectDashboardEntry() {
    await expect(page.getByRole('heading', { name: 'Personal attendance' }))
      .toBeVisible({ timeout: 8_000 });
    await expect(page.locator('.dashboard-loading-screen')).toHaveCount(0, {
      timeout: 8_000,
    });
  }

  await page.routeWebSocket(/\/socket\.io\/\?EIO=4&transport=websocket/, (socket) => {
    attendanceSocket = socket;
    socket.onMessage((message) => {
      if (String(message).startsWith('40')) {
        attendanceSocketConnected = true;
        socket.send('40{"sid":"e2e-socket"}');
      } else if (String(message) === '2') {
        socket.send('3');
      }
    });
    socket.send('0{"sid":"e2e-engine","upgrades":[],"pingInterval":25000,"pingTimeout":20000,"maxPayload":1000000}');
  });

  await page.route('**/*', async (route) => {
    const request = route.request();
    const requestUrl = new URL(request.url());
    if (requestUrl.hostname === 'identitytoolkit.googleapis.com') {
      if (requestUrl.pathname.endsWith('/accounts:signInWithPassword')) {
        return route.fulfill({
          json: {
            localId: 'e2e-member',
            email: 'member@example.test',
            displayName: 'Test Member',
            idToken: 'e2e-token',
            refreshToken: 'e2e-refresh-token',
            expiresIn: '3600',
            registered: true,
          },
        });
      }
      if (requestUrl.pathname.endsWith('/accounts:lookup')) {
        return route.fulfill({
          json: {
            users: [{
              localId: 'e2e-member',
              email: 'member@example.test',
              displayName: 'Test Member',
              emailVerified: true,
              providerUserInfo: [{ providerId: 'password' }],
              createdAt: '2026-01-01T00:00:00.000Z',
            }],
          },
        });
      }
    }

    if (requestUrl.hostname === 'bible-api.com') {
      return route.fulfill({
        json: {
          reference: 'John 1:1',
          translation_name: 'World English Bible',
          verses: [{ verse: 1, text: 'In the beginning was the Word.' }],
        },
      });
    }

    if (requestUrl.pathname.startsWith('/api/')) {
      const path = requestUrl.pathname;
      if (path === '/api/auth/register') {
        return route.fulfill({ json: { message: 'Profile synchronized.' } });
      }
      if (path === '/api/auth/me') {
        return route.fulfill({
          json: {
            _id: 'member-001',
            name: 'Test Member',
            email: 'member@example.test',
            role: 'member',
            groupName: 'KSP 1',
          },
        });
      }
      if (path === '/api/attendance/my-summary') {
        return route.fulfill({
          json: {
            attendanceCount: 1,
            recentAttendance: [{
              date: '2026-11-16',
              serviceName: 'Sunday Worship',
              groupName: 'KSP 1',
              checkedInAt: '2026-11-16T00:30:00.000Z',
            }],
          },
        });
      }
      if (path === '/api/bible-library' && request.method() === 'GET') {
        return route.fulfill({
          json: {
            plans: [{
              id: 'gospel-of-john',
              title: 'Seven Days in the Gospel of John',
              description: 'Read one chapter from John each day.',
              days: Array.from({ length: 7 }, (_, index) => ({
                dayNumber: index + 1,
                reference: `John ${index + 1}`,
              })),
            }],
            bookmarks: savedBookmarks,
            planProgress,
          },
        });
      }
      if (path === '/api/bible-library/bookmarks' && request.method() === 'POST') {
        const bookmark = {
          _id: 'bookmark-001',
          ...request.postDataJSON(),
        };
        savedBookmarks.unshift(bookmark);
        return route.fulfill({ status: 201, json: { bookmark } });
      }
      if (path === '/api/bible-library/plans/gospel-of-john' && request.method() === 'PUT') {
        let progress = planProgress.find((item) => item.planId === 'gospel-of-john');
        if (!progress) {
          progress = { _id: 'progress-001', planId: 'gospel-of-john', completedDayNumbers: [] };
          planProgress.push(progress);
        }
        return route.fulfill({ json: { progress } });
      }
      if (
        path === '/api/bible-library/plans/gospel-of-john/days/1' &&
        request.method() === 'PATCH'
      ) {
        const progress = planProgress[0];
        progress.completedDayNumbers = progress.completedDayNumbers.includes(1) ? [] : [1];
        return route.fulfill({ json: { progress } });
      }
      if (path === '/api/announcements') {
        return route.fulfill({ json: { announcements: [], page: 1, totalPages: 1 } });
      }
      if (path === '/api/notifications') {
        return route.fulfill({
          json: { notifications: [], unreadCount: 0, page: 1, totalPages: 1 },
        });
      }
      if (path === '/api/birthdays') {
        return route.fulfill({ json: { birthdays: [], page: 1, totalPages: 1 } });
      }
      if (path === '/api/verse-of-day') {
        return route.fulfill({
          json: {
            date: '2026-11-16',
            reference: 'Psalm 23:1',
            reactionCount: 0,
            reacted: false,
          },
        });
      }
      return route.fulfill({ json: {} });
    }

    return route.continue();
  });

  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Email', { exact: true }).fill('member@example.test');
  await page.getByLabel('Password', { exact: true }).fill('e2e-password');
  const signInStartedAt = Date.now();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expectDashboardEntry();
  expect(Date.now() - signInStartedAt).toBeGreaterThanOrEqual(4_000);
  await expect(page.getByText('Nov 16, 2026')).toBeVisible();

  await expect.poll(() => attendanceSocketConnected).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  attendanceSocket.send(
    '42["attendance:check-in-confirmed",{"message":"Your Sunday service attendance has been recorded. Have a blessed service!"}]'
  );
  const confirmationDialog = page.getByRole('dialog', { name: 'Attendance confirmed' });
  await expect(confirmationDialog).toContainText(
    'Your Sunday service attendance has been recorded.'
  );
  const cardStyles = await confirmationDialog.evaluate((dialog) => ({
    backgroundColor: getComputedStyle(dialog).backgroundColor,
    headerColor: getComputedStyle(dialog.querySelector('header')).backgroundColor,
    gradientBorder: getComputedStyle(dialog, '::before').backgroundImage,
  }));
  expect(cardStyles.backgroundColor).toBe('rgb(255, 255, 255)');
  expect(cardStyles.headerColor).toBe('rgb(2, 44, 34)');
  expect(cardStyles.gradientBorder).toBe('none');
  const dialogBounds = await confirmationDialog.boundingBox();
  expect(dialogBounds.x).toBeGreaterThanOrEqual(0);
  expect(dialogBounds.y).toBeGreaterThanOrEqual(0);
  expect(dialogBounds.x + dialogBounds.width).toBeLessThanOrEqual(390);
  expect(dialogBounds.y + dialogBounds.height).toBeLessThanOrEqual(844);
  await expect.poll(() => confirmationDialog.evaluate((dialog) =>
    dialog === document.activeElement
  )).toBe(true);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
  const accessibility = await new AxeBuilder({ page })
    .include('[role="dialog"][aria-labelledby="attendance-confirmation-title"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(accessibility.violations).toEqual([]);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(confirmationDialog).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 900 });

  await page.getByLabel('Bible passage reference').fill('John 1');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(
    page.locator('#bible-reader').getByText('John 1:1', { exact: true })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Save passage' }).click();
  await expect(page.getByRole('heading', { name: 'Saved passages' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'John 1:1 web' })).toBeVisible();

  await page.getByRole('button', { name: 'Start plan' }).click();
  await page.getByRole('button', { name: 'Mark complete', exact: true }).first().click();
  await expect(page.getByText('1 of 7 days complete')).toBeVisible();

  await page.getByRole('button', { name: 'Open settings menu' }).click();
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect.poll(() => page.evaluate(() =>
    localStorage.getItem('tlbc-theme:e2e-member')
  )).toBe('dark');
  await page.getByRole('button', { name: 'Close settings menu' }).click();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/profile$/);
  await expectDashboardEntry();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.getByRole('button', { name: 'Open settings menu' }).click();
  await page.getByRole('button', { name: 'Log Out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email', { exact: true }).fill('member@example.test');
  await page.getByLabel('Password', { exact: true }).fill('e2e-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expectDashboardEntry();
  await expect(page.locator('html')).toHaveClass(/dark/);
});
