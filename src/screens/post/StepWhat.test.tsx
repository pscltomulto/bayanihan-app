import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { createQueryClient } from '@/auth/queryClient';
import { emptyDraft, type Draft } from '@/post/draft';
import '@/i18n';
import { StepWhat, type WhatErrors } from './StepWhat';

const preparing = vi.hoisted((): { hold: Promise<void> | null } => ({ hold: null }));

vi.mock('@/lib/image/compress', () => ({
  prepareImage: async (file: File) => {
    await preparing.hold;
    return new File([file], 'photo.jpg', { type: 'image/jpeg' });
  },
}));

function Harness({
  start,
  errors,
  onNext,
}: {
  start?: Partial<Draft>;
  errors?: WhatErrors;
  onNext?: () => void;
}) {
  const [draft, setDraft] = useState<Draft>({ ...emptyDraft('me'), ...start });
  return (
    <StepWhat
      draft={draft}
      language="en"
      errors={errors}
      onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
      onNext={onNext ?? (() => undefined)}
    />
  );
}

function show(props: Parameters<typeof Harness>[0] = {}) {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <Harness {...props} />
    </QueryClientProvider>,
  );
}

const jpg = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

describe('Step 1 · What', () => {
  test('a new form starts empty: no category, no errors, counters at zero and no photos', async () => {
    show();
    await screen.findByRole('radio', { name: 'Repairs' });
    expect(
      screen.getAllByRole('radio').filter((radio) => radio.getAttribute('aria-checked') === 'true'),
    ).toEqual([]);
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'Description' })).toHaveValue('');
    expect(screen.getByText('0 / 60')).toBeVisible();
    expect(screen.getByText('0 / 1,000')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('Pick a category.')).toBeNull();
    expect(screen.queryAllByRole('img', { name: /^Photo/ })).toEqual([]);
    expect(screen.getByLabelText('Add a photo')).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next: where' })).toBeEnabled();
  });

  test('Next with blanks names each missing field and does not move on', async () => {
    const next = vi.fn();
    show({ onNext: next });
    await userEvent.click(screen.getByRole('button', { name: 'Next: where' }));
    expect(screen.getByText('Pick a category.')).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveAccessibleDescription(
      /Add a title\./,
    );
    expect(screen.getByText('Add a description of at least 20 characters.')).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveFocus();
    expect(next).not.toHaveBeenCalled();
  });

  test('filled in, the counters follow and Next moves on', async () => {
    const next = vi.fn();
    show({ onNext: next });
    await userEvent.click(await screen.findByRole('radio', { name: 'Repairs' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Clean the roof gutter');
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Description' }),
      'About 12 m of gutter along the front.',
    );
    expect(screen.getByText('21 / 60')).toBeVisible();
    expect(screen.getByText('37 / 1,000')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Next: where' }));
    expect(next).toHaveBeenCalledTimes(1);
  });

  test('a short title or description says how much more', async () => {
    show({ start: { category: 'repairs', title: 'Fix', description: 'Clean it' } });
    await userEvent.click(screen.getByRole('button', { name: 'Next: where' }));
    expect(screen.getByText('Use at least 5 characters.')).toBeVisible();
    expect(screen.getByText('Tell helpers a little more: at least 20 characters.')).toBeVisible();
  });

  test('errors from posting are shown on their fields, and blocked words are never named', () => {
    show({ errors: { description: 'blocked' } });
    expect(screen.getByRole('textbox', { name: 'Description' })).toHaveAccessibleDescription(
      /Change this text\./,
    );
  });

  test('up to 4 photos; the wrong type is refused before anything is sent', async () => {
    show();
    const input = screen.getByLabelText('Add a photo');
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'a.gif', { type: 'image/gif' })] },
    });
    expect(await screen.findByText(/That file can’t be used\./)).toBeVisible();
    for (const name of ['1.jpg', '2.jpg', '3.jpg', '4.jpg']) {
      fireEvent.change(input, { target: { files: [jpg(name)] } });
      await screen.findByRole('img', { name: `Photo ${name[0]}` });
    }
    expect(screen.getByText('4 of 4 photos. Remove one to add another.')).toBeVisible();
    expect(screen.queryByLabelText('Add a photo')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Remove photo 2' }));
    await waitFor(() => expect(screen.getAllByRole('img', { name: /^Photo/ })).toHaveLength(3));
    expect(within(document.body).getByLabelText('Add a photo')).toBeInTheDocument();
  });

  test('a photo removed while another is being prepared stays removed', async () => {
    show();
    const input = screen.getByLabelText('Add a photo');
    for (const name of ['1.jpg', '2.jpg']) {
      fireEvent.change(input, { target: { files: [jpg(name)] } });
      await screen.findByRole('img', { name: `Photo ${name[0]}` });
    }
    let release = () => {};
    preparing.hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    try {
      fireEvent.change(input, { target: { files: [jpg('3.jpg')] } });
      await userEvent.click(screen.getByRole('button', { name: 'Remove photo 1' }));
      await waitFor(() => expect(screen.getAllByRole('img', { name: /^Photo/ })).toHaveLength(1));
      await act(() => {
        release();
        return preparing.hold!;
      });
      await waitFor(() => expect(screen.getAllByRole('img', { name: /^Photo/ })).toHaveLength(2));
      expect(screen.queryByRole('img', { name: 'Photo 3' })).toBeNull();
    } finally {
      preparing.hold = null;
    }
  });
});
