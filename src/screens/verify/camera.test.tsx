import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from 'vitest';
import type { Me } from '@/api/types';
import { meExample } from '@/test/msw/fixtures';
import { apiUrl } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderRoute } from '@/test/renderRoute';
import { prepareImage } from '@/lib/image/compress';

vi.mock('@/lib/image/compress', async (original) => ({
  ...(await original<typeof import('@/lib/image/compress')>()),
  prepareImage: vi.fn((file: File) => Promise.resolve(file)),
}));

const tier1: Me = { ...meExample, language: 'en', tier: 1, verification: null };
const stop = vi.fn();
let getUserMedia: ReturnType<typeof vi.fn>;
let toBlob: MockInstance<HTMLCanvasElement['toBlob']>;

function phoneLike(coarse: boolean) {
  window.matchMedia = vi.fn(
    (query: string) =>
      ({
        matches: coarse && query.includes('coarse'),
        media: query,
        addEventListener() {},
        removeEventListener() {},
      }) as unknown as MediaQueryList,
  );
}

beforeEach(() => {
  stop.mockClear();
  getUserMedia = vi.fn(() =>
    Promise.resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream),
  );
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', {
    value: 1920,
    configurable: true,
  });
  Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', {
    value: 1080,
    configurable: true,
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(),
  } as never);
  toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (callback) {
    callback(new Blob([new Uint8Array(100)], { type: 'image/jpeg' }));
  });
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:photo');
  globalThis.URL.revokeObjectURL = vi.fn();
  server.use(http.get(apiUrl('/me'), () => HttpResponse.json({ data: tier1 })));
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function start(user = userEvent.setup()) {
  phoneLike(true);
  const view = await renderRoute('/verify');
  await user.click(
    await screen.findByRole('checkbox', { name: /I agree that Bayanihan uses my ID photo/ }),
  );
  await user.click(screen.getByRole('button', { name: 'Take ID photo' }));
  return { ...view, user };
}

describe('ID and selfie camera', () => {
  test('on a phone it explains, then opens the rear camera with a frame and the stream ends on leaving', async () => {
    const { user, router } = await start();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Allow the camera' }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledOnce());
    expect(getUserMedia.mock.calls[0]![0]).toMatchObject({
      video: { facingMode: 'environment' },
      audio: false,
    });
    expect(screen.getByLabelText('Camera view for your ID photo')).toBeInTheDocument();
    expect(screen.getByText('Fit the whole ID inside the frame')).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Close the camera' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/verify'));
    expect(stop).toHaveBeenCalled();
  });

  test('a capture is checked, then the front camera takes the selfie and both go to Check and send', async () => {
    const { user, router } = await start();
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    await user.click(await screen.findByRole('button', { name: 'Take photo' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Check your photo' }),
    ).toBeVisible();
    expect(stop).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Use this photo' }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
    expect(getUserMedia.mock.calls[1]![0]).toMatchObject({ video: { facingMode: 'user' } });
    expect(screen.getByText('Put your face inside the oval')).toBeVisible();
    expect(screen.getByText('No cap or sunglasses')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Take photo' }));
    await user.click(await screen.findByRole('button', { name: 'Use this photo' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/verify/send'));
    expect(await screen.findByRole('button', { name: 'Send for review' })).toBeEnabled();
  });

  test('Retake opens the camera again', async () => {
    const { user } = await start();
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    await user.click(await screen.findByRole('button', { name: 'Take photo' }));
    await user.click(await screen.findByRole('button', { name: 'Retake' }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
  });

  test('a blocked camera offers the upload path or another try', async () => {
    getUserMedia.mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
    const { user, router } = await start();
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'The camera is blocked' }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Try the camera again' }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
    await user.click(await screen.findByRole('link', { name: 'Upload a photo of my ID' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/verify/photos'));
  });

  test('a blocked front camera offers the selfie upload', async () => {
    const { user, router } = await start();
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    await user.click(await screen.findByRole('button', { name: 'Take photo' }));
    getUserMedia.mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
    await user.click(await screen.findByRole('button', { name: 'Use this photo' }));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'The camera is blocked' }),
    ).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Upload a selfie' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/verify/photos'));
  });

  test('after a blurry rejection the camera shows the matching tip', async () => {
    server.use(
      http.get(apiUrl('/me'), () =>
        HttpResponse.json({ data: { ...tier1, verification: { status: 'rejected' } } }),
      ),
      http.get(apiUrl('/me/verification'), () =>
        HttpResponse.json({
          data: {
            status: 'rejected',
            submitted_at: '2026-11-25T01:12:00Z',
            reject_reason: 'blurry',
            reviewed_at: null,
          },
        }),
      ),
    );
    const { user } = await start();
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Avoid glare: tilt the card away from the light')).toBeVisible();
  });

  test('a camera address opened before the ID consent goes back to the intro without opening the camera', async () => {
    phoneLike(true);
    const { router } = await renderRoute('/verify/camera/selfie');
    await waitFor(() => expect(router.state.location.pathname).toBe('/verify'));
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  test('a photo that cannot be prepared keeps the camera open and the shutter works again', async () => {
    vi.mocked(prepareImage).mockRejectedValueOnce(new Error('decode'));
    const { user } = await start();
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    await user.click(await screen.findByRole('button', { name: 'Take photo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not take the photo. Try again.',
    );
    expect(stop).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Take photo' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Check your photo' }),
    ).toBeVisible();
    expect(stop).toHaveBeenCalled();
  });

  test('the shutter does nothing until the camera shows a picture', async () => {
    Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', {
      value: 0,
      configurable: true,
    });
    const { user } = await start();
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    await user.click(await screen.findByRole('button', { name: 'Take photo' }));
    expect(toBlob).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Camera view for your ID photo')).toBeInTheDocument();
  });

  test('a photo still being prepared when the camera is left makes no preview', async () => {
    let finish: (file: File) => void = () => undefined;
    vi.mocked(prepareImage).mockImplementationOnce(
      () =>
        new Promise<File>((resolve) => {
          finish = resolve;
        }),
    );
    const { user, router } = await start();
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    await user.click(await screen.findByRole('button', { name: 'Take photo' }));
    await user.click(screen.getByRole('link', { name: 'Close the camera' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/verify'));
    finish(new File([new Uint8Array(10)], 'id.jpg', { type: 'image/jpeg' }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(vi.mocked(URL).createObjectURL).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalled();
  });

  test('on a computer, Take ID photo opens the upload path directly', async () => {
    const user = userEvent.setup();
    phoneLike(false);
    const { router } = await renderRoute('/verify');
    await user.click(
      screen.getByRole('checkbox', { name: /I agree that Bayanihan uses my ID photo/ }),
    );
    await user.click(screen.getByRole('button', { name: 'Take ID photo' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/verify/photos'));
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  test('on a phone the selfie upload opens the front camera, not the gallery', async () => {
    phoneLike(true);
    const user = userEvent.setup();
    await renderRoute('/verify');
    await user.click(
      screen.getByRole('checkbox', { name: /I agree that Bayanihan uses my ID photo/ }),
    );
    await user.click(screen.getByRole('button', { name: 'Take ID photo' }));
    await user.click(await screen.findByRole('link', { name: 'Upload a photo instead' }));
    expect(await screen.findByLabelText('Selfie')).toHaveAttribute('capture', 'user');
  });
});
