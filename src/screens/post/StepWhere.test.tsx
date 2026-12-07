import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { emptyDraft, type Draft } from '@/post/draft';
import { mockGeolocation, removeGeolocation } from '@/test/geo';
import '@/i18n';
import { StepWhere, type WhereErrors } from './StepWhere';

function Harness({
  start,
  errors,
  onNext,
  onLater,
  seen,
}: {
  start?: Partial<Draft>;
  errors?: WhereErrors;
  onNext?: () => void;
  onLater?: () => void;
  seen?: (draft: Draft) => void;
}) {
  const [draft, setDraft] = useState<Draft>({ ...emptyDraft('me'), step: 2, ...start });
  seen?.(draft);
  return (
    <StepWhere
      draft={draft}
      errors={errors}
      onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
      onNext={onNext ?? (() => undefined)}
      onLater={onLater ?? (() => undefined)}
    />
  );
}

const privacy =
  'Only you see this exact spot. Neighbors see an area about 700 m wide. The helper you pick sees the pin and landmark until 7 days after the job.';

afterEach(() => {
  vi.useRealTimers();
  removeGeolocation();
  vi.restoreAllMocks();
});

describe('Step 2 · Where', () => {
  test('nothing is asked until Use my location is tapped', () => {
    const ask = mockGeolocation({ latitude: 9.3068, longitude: 123.3054, accuracy: 40 });
    render(<Harness />);
    expect(screen.getByRole('heading', { name: 'Stand where the job is' })).toBeVisible();
    expect(screen.getByText(/^Only you see this exact spot\./).closest('p')).toHaveTextContent(
      privacy,
    );
    expect(
      screen.getByText(
        'Not there right now? Your task is saved. Come back to this step when you are.',
      ),
    ).toBeVisible();
    expect(ask).not.toHaveBeenCalled();
  });

  test('found within 40 m keeps the spot and opens the landmark and address', async () => {
    const ask = mockGeolocation({ latitude: 9.3068, longitude: 123.3054, accuracy: 40 });
    let last: Draft | undefined;
    const onNext = vi.fn();
    render(<Harness onNext={onNext} seen={(draft) => (last = draft)} />);
    await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    expect(ask.mock.calls[0]![2]).toEqual({
      enableHighAccuracy: true,
      timeout: 20_000,
      maximumAge: 0,
    });
    const found = await screen.findByRole('heading', { name: 'Found you' });
    expect(found).toHaveFocus();
    expect(screen.getByText('Within about 40 m · just now')).toBeVisible();
    expect(last?.spot).toMatchObject({ lat: 9.3068, lng: 123.3054, accuracy: 40 });
    expect(screen.getByRole('textbox', { name: /Landmark/ })).toHaveAttribute('maxLength', '120');
    expect(screen.getByRole('textbox', { name: /House, street or purok/ })).toHaveAttribute(
      'maxLength',
      '200',
    );
    expect(screen.getByText(/^Only you see this exact spot\./)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Next: when and points' }));
    expect(onNext).toHaveBeenCalledOnce();
  });

  test('Use my location asks the browser once for a fresh, precise reading, and a second tap while it asks does not ask again', async () => {
    const asked = mockGeolocation('never');
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    expect(asked).toHaveBeenCalledOnce();
    expect(asked.mock.calls[0]![2]).toEqual({
      enableHighAccuracy: true,
      timeout: 20_000,
      maximumAge: 0,
    });
    expect(screen.queryByRole('button', { name: 'Use my location' })).toBeNull();
    expect(asked).toHaveBeenCalledOnce();
  });

  test('while finding, the wait is said out loud', async () => {
    mockGeolocation('never');
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    expect(screen.getByRole('heading', { name: 'Finding you…' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Finding your location');
    expect(screen.getByText(/^Only you see this exact spot\./)).toBeVisible();
  });

  test('poor accuracy warns and lets the poster use it anyway', async () => {
    mockGeolocation({ latitude: 9.3068, longitude: 123.3054, accuracy: 250 });
    const onNext = vi.fn();
    render(<Harness onNext={onNext} />);
    await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    expect(await screen.findByRole('heading', { name: 'Only roughly found' })).toBeVisible();
    expect(screen.getByText(/This could be the wrong street\./).closest('p')).toHaveTextContent(
      'This could be the wrong street. Your phone only knows where you are to about 250 m. Step outside or near a window and try again.',
    );
    expect(screen.getByText('Add a landmark so your helper can still find you.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Next: when and points' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Use it anyway' }));
    expect(onNext).toHaveBeenCalledOnce();
  });

  test('blocked explains how to allow it, and Try again asks again', async () => {
    const ask = mockGeolocation({ code: 1 });
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    const heading = await screen.findByRole('heading', {
      name: 'Location is blocked for Bayanihan',
    });
    expect(heading).toHaveFocus();
    const steps = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(steps.map((step) => step.textContent)).toEqual([
      'Tap the lock or ⓘ beside the web address',
      'Open Permissions → Location',
      'Choose Allow',
    ]);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(ask).toHaveBeenCalledTimes(2);
  });

  test.each([
    [2, 'Your phone’s location is off', 'Turn on Location from the quick settings'],
    [3, 'We couldn’t find you in time', 'GPS is slow indoors and under roofs.'],
  ] as const)('code %i says what to do', async (code, title, body) => {
    mockGeolocation({ code });
    const onLater = vi.fn();
    render(<Harness onLater={onLater} />);
    await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    expect(await screen.findByRole('heading', { name: title })).toBeVisible();
    expect(screen.getByText(new RegExp(`^${body}`))).toBeVisible();
    expect(screen.getByText(/^Only you see this exact spot\./)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Save and finish later' }));
    expect(onLater).toHaveBeenCalledOnce();
  });

  test('a browser without location reads as location off', async () => {
    removeGeolocation();
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    expect(
      await screen.findByRole('heading', { name: 'Your phone’s location is off' }),
    ).toBeVisible();
  });

  test('Next before a location asks for one', async () => {
    mockGeolocation('never');
    const onNext = vi.fn();
    render(<Harness onNext={onNext} />);
    await userEvent.click(screen.getByRole('button', { name: 'Next: when and points' }));
    expect(screen.getByText('Use your location first.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Use my location' })).toHaveFocus();
    expect(onNext).not.toHaveBeenCalled();
  });

  test('outside the service area comes back here from posting', () => {
    render(
      <Harness
        start={{ spot: { lat: 10.3157, lng: 123.8854, accuracy: 30, at: Date.now() } }}
        errors={{ spot: 'outside' }}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This spot is outside the area we serve. Bayanihan is open in Dumaguete City for now. Post when you’re at the job inside the city.',
    );
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('a saved spot says when it was found', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-25T01:41:00Z'));
    render(
      <Harness
        start={{
          spot: { lat: 9.3, lng: 123.3, accuracy: 35, at: Date.parse('2026-11-25T00:12:00Z') },
        }}
      />,
    );
    expect(screen.getByText('Within about 35 m · found at 8:12 AM')).toBeVisible();
  });
});
