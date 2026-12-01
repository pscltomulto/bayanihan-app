import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { startInstall } from '@/pwa/useInstall';
import { renderRoute } from '@/test/renderRoute';

const iPhoneSafari =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const iPhoneChrome =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
const iPhoneFacebook =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [FBAN/FBIOS;FBAV/490.0.0.34.105;FBBV/668234104]';
const title = 'Add Bayanihan to your home screen';

function installRow() {
  return within(screen.getByRole('main')).queryByRole('button', { name: 'Install app' });
}

function fireBeforeInstallPrompt() {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(() => Promise.resolve()),
    userChoice: Promise.resolve({ outcome: 'accepted', platform: 'web' }),
  });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

describe('the install sheet and the Me row', () => {
  let stop = () => {};

  afterEach(() => {
    stop();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  test('no Install app row when the browser cannot install', async () => {
    stop = startInstall();
    await renderRoute('/me');
    expect(screen.getByRole('heading', { level: 1, name: 'Me' })).toBeInTheDocument();
    expect(installRow()).toBeNull();
  });

  test('on Android the row opens the sheet with the install button', async () => {
    const user = userEvent.setup();
    stop = startInstall();
    await renderRoute('/me');
    const event = fireBeforeInstallPrompt();

    await user.click(installRow()!);
    const sheet = await screen.findByRole('dialog', { name: title });
    expect(sheet).toHaveTextContent(
      'Opens in one tap, loads faster on mobile data, and you will see replies sooner.',
    );
    expect(
      within(sheet)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Install app', 'Not now']);
    await waitFor(() => expect(sheet).toContainElement(document.activeElement as HTMLElement));

    await user.click(within(sheet).getByRole('button', { name: 'Install app' }));
    expect(event.prompt).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(installRow()).toBeNull());
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Me' })).toHaveFocus(),
    );
  });

  test('"Not now" closes the sheet and puts focus back on the row', async () => {
    const user = userEvent.setup();
    stop = startInstall();
    await renderRoute('/me');
    fireBeforeInstallPrompt();

    const row = installRow()!;
    await user.click(row);
    const sheet = await screen.findByRole('dialog', { name: title });
    await user.click(within(sheet).getByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(row).toHaveFocus());
  });

  test('Esc closes the sheet and puts focus back on the row', async () => {
    const user = userEvent.setup();
    stop = startInstall();
    await renderRoute('/me');
    fireBeforeInstallPrompt();

    const row = installRow()!;
    await user.click(row);
    await screen.findByRole('dialog', { name: title });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(row).toHaveFocus());
  });

  test('on iPhone the row opens the Add to Home Screen steps', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(iPhoneSafari);
    stop = startInstall();
    await renderRoute('/me');

    const row = installRow()!;
    await user.click(row);
    const sheet = await screen.findByRole('dialog', { name: title });
    const steps = within(sheet)
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(steps).toEqual([
      'Tap Share (the square with an arrow) in Safari’s toolbar.',
      'Choose Add to Home Screen.',
      'Open Bayanihan from your Home Screen.',
    ]);
    expect(
      within(sheet)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Got it']);

    await user.click(within(sheet).getByRole('button', { name: 'Got it' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(row).toHaveFocus());
  });

  test('in Chrome on iPhone the first step does not name Safari', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(iPhoneChrome);
    stop = startInstall();
    await renderRoute('/me');

    await user.click(installRow()!);
    const sheet = await screen.findByRole('dialog', { name: title });
    expect(
      within(sheet)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Tap Share (the square with an arrow).',
      'Choose Add to Home Screen.',
      'Open Bayanihan from your Home Screen.',
    ]);
  });

  test('in an app’s built-in browser the sheet says to open the page in Safari', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(iPhoneFacebook);
    stop = startInstall();
    await renderRoute('/me');

    const row = installRow()!;
    await user.click(row);
    const sheet = await screen.findByRole('dialog', { name: title });
    expect(sheet).toHaveTextContent('Open this page in Safari to install.');
    expect(within(sheet).queryByRole('list')).toBeNull();
    expect(
      within(sheet)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Got it']);
    await user.click(within(sheet).getByRole('button', { name: 'Got it' }));
    await waitFor(() => expect(row).toHaveFocus());
  });

  test('the row goes once the app is installed', async () => {
    stop = startInstall();
    await renderRoute('/me');
    fireBeforeInstallPrompt();
    expect(installRow()).not.toBeNull();
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(installRow()).toBeNull();
  });
});
