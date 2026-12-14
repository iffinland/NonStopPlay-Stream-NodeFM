// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { TrackCover } from './TrackCover';

afterEach(cleanup);

it('shows the station picture for a track without a cover', () => {
  const view = render(<TrackCover placeholder={<i>loading</i>} />);
  expect(view.container.querySelector('img')?.getAttribute('src')).toMatch(/default-cover/);
  expect(view.container.textContent).toBe('');
});
