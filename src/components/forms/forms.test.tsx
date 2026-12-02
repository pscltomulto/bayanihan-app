import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ApiError } from '@/api/errors';
import { applyApiErrors } from './applyApiErrors';
import { FormAlert } from './FormAlert';
import { RetryNotice } from './RetryNotice';
import { deadlineIn, formatCountdown, useCountdown, type Deadline } from './useCountdown';

type Values = { display_name: string; bio: string };

function ProfileForm({ error }: { error: ApiError }) {
  const form = useForm<Values>({ defaultValues: { display_name: '', bio: '' } });
  const [alert, setAlert] = useState<string | null>(null);
  const { errors } = form.formState;

  return (
    <form
      noValidate
      onSubmit={(event) =>
        void form.handleSubmit(() =>
          setAlert(applyApiErrors(form, error, ['display_name', 'bio'])),
        )(event)
      }
    >
      {alert && <FormAlert>{alert}</FormAlert>}
      <label htmlFor="name">Name</label>
      <input
        id="name"
        aria-invalid={errors.display_name ? true : undefined}
        aria-describedby={errors.display_name ? 'name-error' : undefined}
        {...form.register('display_name')}
      />
      {errors.display_name && <p id="name-error">{errors.display_name.message}</p>}
      <label htmlFor="bio">Bio</label>
      <textarea id="bio" {...form.register('bio')} />
      {errors.bio && <p>{errors.bio.message}</p>}
      <button type="submit">Save</button>
    </form>
  );
}

function validation(errors: Record<string, string[]>) {
  return new ApiError({
    kind: 'http',
    status: 422,
    code: 'VALIDATION_FAILED',
    message: Object.values(errors)[0]![0]!,
    errors,
  });
}

describe('applyApiErrors', () => {
  test('a 422 lands on its field, and focus moves to the first invalid field', async () => {
    const user = userEvent.setup();
    render(
      <ProfileForm
        error={validation({
          bio: ['The bio may not be greater than 300 characters.'],
          display_name: ['The display name field must be at least 2 characters.'],
        })}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));

    const name = screen.getByRole('textbox', { name: 'Name' });
    expect(
      await screen.findByText('The display name field must be at least 2 characters.'),
    ).toBeVisible();
    expect(screen.getByText('The bio may not be greater than 300 characters.')).toBeVisible();
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveAccessibleDescription(
      'The display name field must be at least 2 characters.',
    );
    expect(name).toHaveFocus();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('keys that are not fields go to the form alert', async () => {
    const user = userEvent.setup();
    render(
      <ProfileForm error={validation({ 'categories.1': ['The selected category is invalid.'] })} />,
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The selected category is invalid.');
  });

  test('any other error goes to the form alert with its message', async () => {
    const user = userEvent.setup();
    render(
      <ProfileForm
        error={
          new ApiError({
            kind: 'http',
            status: 403,
            code: 'ACCOUNT_SUSPENDED',
            message: 'This account is suspended.',
          })
        }
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This account is suspended.');
  });
});

describe('formatCountdown', () => {
  test.each([
    [2530, '42:10'],
    [60, '1:00'],
    [9, '0:09'],
    [0, '0:00'],
  ])('%i seconds read %s', (seconds, text) => {
    expect(formatCountdown(seconds)).toBe(text);
  });
});

function Countdown({ event }: { event: Deadline }) {
  const left = useCountdown(event);
  return (
    <>
      <RetryNotice seconds={left} deadline={event}>
        {(time) => <>You can ask again in {time}.</>}
      </RetryNotice>
      <button type="button" disabled={left > 0}>
        Send code
      </button>
    </>
  );
}

describe('RetryNotice and useCountdown', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test('counts 42:10 down to 0:00 and keeps the action disabled until then', () => {
    vi.useFakeTimers();
    render(<Countdown event={deadlineIn(2530)} />);
    const button = screen.getByRole('button', { name: 'Send code' });
    expect(
      screen.getByText(/You can ask again in/, { selector: '[data-countdown]' }),
    ).toHaveTextContent('42:10');
    expect(button).toBeDisabled();

    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(
      screen.getByText(/You can ask again in/, { selector: '[data-countdown]' }),
    ).toHaveTextContent('42:00');
    expect(button).toBeDisabled();

    act(() => {
      vi.advanceTimersByTime(2520_000);
    });
    expect(button).toBeEnabled();
    expect(screen.queryByText(/You can ask again in/, { selector: '[data-countdown]' })).toBeNull();
  });

  test('announces once at the start and once at the end, never every second', () => {
    vi.useFakeTimers();
    render(<Countdown event={deadlineIn(5)} />);
    const live = screen.getByTestId('retry-live');
    expect(live).toHaveAttribute('aria-live', 'polite');
    const heard = [live.textContent];
    for (let i = 0; i < 12; i++) {
      act(() => {
        vi.advanceTimersByTime(500);
      });
      if (live.textContent !== heard.at(-1)) heard.push(live.textContent);
    }

    expect(heard).toEqual(['', 'You can ask again in 0:05.', 'You can try again now.']);
  });

  test('a second refusal with the same wait restarts the countdown', () => {
    vi.useFakeTimers();
    const { rerender } = render(<Countdown event={deadlineIn(5)} />);
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    const visible = () =>
      screen.getByText(/You can ask again in/, { selector: '[data-countdown]' });
    expect(visible()).toHaveTextContent('0:02');
    rerender(<Countdown event={deadlineIn(5)} />);
    expect(visible()).toHaveTextContent('0:05');
  });

  test('two refusals with the same wait are both announced', () => {
    vi.useFakeTimers();
    const first = deadlineIn(60);
    const { rerender } = render(<Countdown event={first} />);
    const live = screen.getByTestId('retry-live');
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(live).toHaveTextContent('You can ask again in 1:00.');

    rerender(<Countdown event={{ ...first }} />);
    expect(live).toBeEmptyDOMElement();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(live).toHaveTextContent('You can ask again in 1:00.');
  });

  test('the visible countdown is not itself a live region', () => {
    vi.useFakeTimers();
    render(<Countdown event={deadlineIn(30)} />);
    const visible = screen.getByText(/You can ask again in/, { selector: '[data-countdown]' });
    expect(visible.closest('[aria-live]')).toBeNull();
    expect(visible.closest('[role="status"], [role="alert"]')).toBeNull();
  });
});

describe('FormAlert', () => {
  test('is an alert with an icon hidden from screen readers', () => {
    render(<FormAlert>We could not send the code.</FormAlert>);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('We could not send the code.');
    expect(alert.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});
