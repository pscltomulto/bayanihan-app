import { fireEvent, render } from '@testing-library/react';
import { expect, test } from 'vitest';
import { Avatar } from './Avatar';

test('a photo that fails to load falls back to the initials', () => {
  const { container } = render(
    <Avatar name="Ana Reyes" photo="https://files.example.test/gone.jpg" />,
  );
  fireEvent.error(container.querySelector('img')!);
  expect(container.querySelector('img')).toBeNull();
  expect(container).toHaveTextContent('AR');
});

test('a new photo is tried again after an earlier one failed', () => {
  const { container, rerender } = render(
    <Avatar name="Ana Reyes" photo="https://files.example.test/gone.jpg" />,
  );
  fireEvent.error(container.querySelector('img')!);
  rerender(<Avatar name="Ana Reyes" photo="https://files.example.test/new.jpg" />);
  expect(container.querySelector('img')).toHaveAttribute(
    'src',
    'https://files.example.test/new.jpg',
  );
});
