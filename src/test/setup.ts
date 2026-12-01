import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom has no scrolling; ScrollRestoration calls scrollTo on every navigation.
window.scrollTo = () => {};

afterEach(cleanup);
