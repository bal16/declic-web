import { afterEach, describe, expect, it } from 'bun:test';

import { cleanup, render } from '@testing-library/react';
import type { ComponentType } from 'react';

import { getApiUrl } from '@/lib/env';

import { Route } from './index';

afterEach(() => {
  cleanup();
});

describe('home route', () => {
  it('renders the skeleton copy and api url', () => {
    const Component = Route.options.component as ComponentType;
    const { getByText } = render(<Component />);
    expect(getByText('Dclic')).not.toBeNull();
    expect(getByText(/Momen yang diabadikan/)).not.toBeNull();
    // Assert against the resolver, not a hardcoded value: the env module
    // must never be mocked (process-global in Bun — see testing.md §11).
    expect(getByText(`API: ${getApiUrl()}`)).not.toBeNull();
  });
});
