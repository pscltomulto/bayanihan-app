import { ana, feed } from './fixtures/tasks';
import { expect, test } from './support/test';

const first = feed[0]!;

test.use({ viewport: { width: 360, height: 640 } });

test('scrolled to the poster, their name, ID check and profile link sit clear of the task bar', async ({
  page,
}) => {
  await page.goto(`/tasks/${first.ulid}`);
  await expect(page.getByRole('heading', { level: 2, name: first.title })).toBeVisible();
  await page.mouse.wheel(0, 4000);
  // WebKit animates a wheel scroll and creeps through its last pixels; measure once the page is at its end.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const scroller = document.scrollingElement!;
        return scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
      }),
    )
    .toBe(0);
  const poster = page.getByRole('link', { name: new RegExp(`^${ana.display_name}`) });
  await expect(poster).toBeInViewport({ ratio: 1 });
  await expect(poster).toContainText('ID verified');
  const row = (await poster.boundingBox())!;
  const bar = (await page.getByRole('region', { name: 'Apply' }).boundingBox())!;
  expect(row.y + row.height).toBeLessThanOrEqual(bar.y);
  await poster.click();
  await expect(page).toHaveURL(new RegExp(`/users/${ana.ulid}$`));
});
