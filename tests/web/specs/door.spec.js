// The door display (web/door.html): weather now and the next hours on an upright phone.
import { test, expect } from '../harness.js';
import { weather } from '../fixtures.js';

const storage = { 'door.place': { name: 'Göteborg', lat: 57.71, lon: 11.97 } };
const open = (display, o = {}) => display.open({ path: '/door.html', storage, ...o });

test('shows now, the next 6 hours and what to take @phone', async ({ page, display }) => {
  await open(display);
  await expect(page.locator('#temp')).toHaveText('4°');
  await expect(page.locator('#feel')).toHaveText('Feels 1°');
  await expect(page.locator('#head')).toHaveText('Rain from around 08:15');
  await expect(page.locator('#take')).toContainText('umbrella');
  await expect(page.locator('#hours li')).toHaveCount(6);
  await expect(page.locator('#hours li').first()).toContainText('08:00');
  await expect(page.locator('#foot')).toHaveText('Updated 07:30');
});

test('everything fits on small and tall phones @phone', async ({ page, display }) => {
  await open(display);
  for (const [width, height] of [[320, 568], [375, 667], [360, 800], [412, 915]]) {
    await page.setViewportSize({ width, height });
    const over = await page.evaluate(() => [...document.querySelectorAll('main *')].filter(e => {
      const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1 || r.top < -1; }).map(e => e.id || e.tagName));
    expect(over, `${width}x${height}`).toEqual([]);
    const rows = await page.locator('#hours li').evaluateAll(l => l.every(e => e.scrollHeight <= e.clientHeight + 2));
    expect(rows, `rows at ${width}x${height}`).toBe(true);
  }
});

test('asks for the town the first time and remembers it @phone', async ({ page, display }) => {
  await open(display, { storage: {} });
  await page.getByLabel('Town', { exact: true }).fill('Mölndal');
  await page.getByRole('button', { name: 'Search' }).click();
  await page.getByRole('button', { name: /Mölndal/ }).click();
  await expect(page.locator('#temp')).toHaveText('4°');
  await page.reload();
  await expect(page.locator('#town')).toHaveText('Mölndal');
});

test('snow in the cold: boots and a slippery warning @phone', async ({ page, display }) => {
  const w = weather();
  w.minutely_15.snowfall = w.minutely_15.precipitation.map(p => p * 0.7);
  w.hourly.temperature_2m = w.hourly.temperature_2m.map(() => -4);
  w.hourly.apparent_temperature = w.hourly.apparent_temperature.map(() => -9);
  await open(display, { weatherData: w });
  await expect(page.locator('#head')).toHaveText('Snow from around 08:15');
  await expect(page.locator('#take')).toHaveText('Winter coat, hat, gloves, winter boots. May be slippery');
});

test('says so when the forecast is old @phone', async ({ page, display }) => {
  const at = new Date('2026-11-18T05:00:00+01:00').getTime();
  await open(display, { weatherData: null, storage: { ...storage, 'door.data': { at, j: weather() } } });
  await expect(page.locator('#foot')).toHaveText('No connection. Forecast from 05:00');
  await expect(page.locator('#hours li')).toHaveCount(6);
});

const body = page => page.locator('body');
const pass = (page, min) => page.clock.runFor(min * 60_000);

test('bright for a minute, then dim, then asleep; one tap wakes it @phone', async ({ page, display }) => {
  await open(display);
  await expect(body(page)).toHaveClass('');
  await pass(page, 1.2);
  await expect(body(page)).toHaveClass('dim');
  await pass(page, 27);
  await expect(body(page)).toHaveClass('dim');
  await pass(page, 3);
  await expect(body(page)).toHaveClass('sleep');
  await page.locator('#town').click();
  await expect(body(page)).toHaveClass('');
  await expect(page.locator('#pick')).toBeHidden();  // that tap only woke the screen
  await pass(page, 1.2);
  await expect(body(page)).toHaveClass('dim');
});

test('at night it goes straight to sleep a minute after a tap @phone', async ({ page, display }) => {
  await open(display, { time: new Date('2026-11-18T23:30:00+01:00') });
  await pass(page, 1.2);
  await expect(body(page)).toHaveClass('sleep');
  await page.locator('#clock').click();
  await expect(body(page)).toHaveClass('');
});

test('the sleep time can be changed, and Never keeps it dim @phone', async ({ page, display }) => {
  await open(display);
  await page.locator('#town').click();
  await expect(page.getByLabel('Go to sleep after')).toHaveValue('30');
  await page.getByLabel('Go to sleep after').selectOption('Never, stay dim');
  await page.getByRole('button', { name: 'Done' }).click();
  await pass(page, 200);
  await expect(body(page)).toHaveClass('dim');
  await page.reload();
  await expect(body(page)).toHaveClass('dim');  // a reload doesn't light the screen up
});

test('in the Android app it turns the screen itself down @phone', async ({ page, display }) => {
  await page.addInitScript(() => { window.levels = []; window.FamilyDisplay = { setBrightness: l => window.levels.push(l) }; });
  await open(display);
  await pass(page, 1.2);
  await expect(body(page)).toHaveClass('');  // the screen is dimmed, not the page
  await pass(page, 31);
  await expect(body(page)).toHaveClass('sleep');
  await page.locator('#clock').click();
  expect(await page.evaluate(() => window.levels)).toEqual([-1, 0.12, 0.004, -1]);
});

test('the theme can be chosen and is remembered @phone', async ({ page, display }) => {
  await open(display, { time: new Date('2026-11-18T11:00:00+01:00') });
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.locator('#town').click();
  await page.getByRole('combobox', { name: /^Theme/ }).selectOption('Always dark');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('#temp')).toHaveText('4°');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.locator('#town').click();
  await expect(page.getByRole('combobox', { name: /^Theme/ })).toHaveValue('dark');
  await page.getByRole('combobox', { name: /^Theme/ }).selectOption('Automatic: dark after sunset');
  await expect(html).toHaveAttribute('data-theme', 'light');
});

test('the gear opens the settings @phone', async ({ page, display }) => {
  await open(display);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.locator('#townNow')).toHaveText('Town: Göteborg');
  await expect(page.getByRole('combobox', { name: /^Theme/ })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('#pick')).toBeHidden();
});
