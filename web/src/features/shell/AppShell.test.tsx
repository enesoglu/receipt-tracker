import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../api/client';
import { createAppQueryClient } from '../../api/query-client';
import { QueryProvider } from '../../api/QueryProvider';
import { getUploadQueue } from '../../api/upload-queue';
import { AppShell } from './AppShell';

const sampleUser = {
  id: 'u1',
  email: 'ada@example.com',
  name: 'Ada Example',
  isAdmin: true,
};

function unsettledPipelineItem(index: number) {
  return {
    receiptId: `rec-${index}`,
    stage: index === 0 ? 'queued' : 'extracting',
    queuePosition: index === 0 ? 1 : null,
    failureReason: null,
  };
}

function renderShell(
  initialPath = '/receipts',
  totalOpen = 2,
  pipelineItems: ReturnType<typeof unsettledPipelineItem>[] = [],
) {
  const client = createAppQueryClient({ staleTime: 0 });
  vi.spyOn(api, 'GET').mockImplementation((path) => {
    if (path === '/pipeline') {
      return Promise.resolve({
        data: { items: pipelineItems },
        response: new Response(null, { status: 200 }),
      }) as never;
    }
    if (path === '/receipts') {
      return Promise.resolve({
        data: { items: [{ id: 'receipt-1' }], nextCursor: null },
        response: new Response(null, { status: 200 }),
      }) as never;
    }
    return Promise.resolve({
      data: { items: [], nextCursor: null, totalOpen },
      response: new Response(null, { status: 200 }),
    }) as never;
  });
  vi.spyOn(api, 'POST').mockResolvedValue({
    data: undefined,
    response: new Response(null, { status: 204 }),
  } as never);

  return render(
    <QueryProvider client={client}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route element={<AppShell user={sampleUser} />}>
            <Route path="/receipts" element={<div>Receipts view</div>} />
            <Route path="/review" element={<div>Review view</div>} />
            <Route path="/upload" element={<div>Upload view</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryProvider>,
  );
}

describe('AppShell', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps More open for a press inside it when the browser does not focus the target', () => {
    renderShell('/receipts', 4);
    const summary = screen.getByText('More');
    const more = summary.closest('details');
    more?.setAttribute('open', '');
    fireEvent.blur(summary, { relatedTarget: null });
    fireEvent.pointerDown(screen.getByRole('link', { name: 'Stores' }));
    expect(more).toHaveAttribute('open');
    fireEvent.pointerDown(document.body);
    expect(more).not.toHaveAttribute('open');
  });

  it('renders primary header links, More destinations, and the inline review count', async () => {
    renderShell('/receipts', 4);

    const activeLink = screen.getByRole('link', { name: 'Receipts' });
    expect(activeLink).toHaveAttribute('aria-current', 'page');

    expect(screen.getByRole('link', { name: 'Products' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Spending' })).toBeInTheDocument();
    const more = screen.getByText('More').closest('details');
    expect(more).not.toHaveAttribute('open');
    expect(more).toHaveTextContent('StoresCategoriesSettingsUpload');

    expect(
      await screen.findByRole('link', { name: 'Review 4' }),
    ).toHaveAttribute('href', '/review');
  });

  it('resumes waiting uploads on any page', async () => {
    const queue = await getUploadQueue();
    const setOwner = vi.spyOn(queue, 'setOwner');
    const resume = vi.spyOn(queue, 'resume');

    renderShell('/receipts');

    await waitFor(() => expect(resume).toHaveBeenCalledTimes(1));
    expect(setOwner).toHaveBeenCalledWith(sampleUser.id);
  });

  it('shows the mobile review count before opening the menu', async () => {
    renderShell('/receipts', 4);

    const reviewLink = await screen.findByRole('link', { name: '4 to review' });
    expect(reviewLink).toHaveAttribute('href', '/review');
    expect(screen.queryByRole('navigation', { name: 'Mobile' })).toBeNull();
  });

  it('shows the account name and opens Upload from the mobile menu', () => {
    renderShell();

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const mobileNav = screen.getByRole('navigation', { name: 'Mobile' });
    expect(mobileNav.parentElement).toHaveTextContent(sampleUser.name);

    fireEvent.click(within(mobileNav).getByRole('link', { name: 'Upload' }));
    expect(screen.getByText('Upload view')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Menu' })).toHaveFocus();
    expect(screen.queryByRole('navigation', { name: 'Mobile' })).toBeNull();
  });

  it('toggles the mobile menu and signs out', async () => {
    renderShell('/receipts', 0);

    const menuButton = screen.getByRole('button', { name: 'Menu' });
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(menuButton);
    expect(screen.getByRole('button', { name: 'Close' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(
      screen.getByRole('navigation', { name: 'Mobile' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('1 this month')).toBeInTheDocument();

    const signOutButtons = screen.getAllByRole('button', { name: 'Sign out' });
    fireEvent.click(signOutButtons[0]);

    await waitFor(() => expect(api.POST).toHaveBeenCalledWith('/auth/logout'));
  });

  it('shows the processing count once in the responsive shell', async () => {
    renderShell('/receipts', 2, [
      unsettledPipelineItem(0),
      unsettledPipelineItem(1),
    ]);

    const indicator = await screen.findByRole('link', {
      name: 'Processing 2 receipts',
    });
    expect(indicator).toHaveAttribute('href', '/upload');
    expect(indicator.querySelector('svg')).toBeNull();
  });

  it('closes the mobile menu on Escape and returns focus to the toggle', () => {
    renderShell();
    const menuButton = screen.getByRole('button', { name: 'Menu' });
    fireEvent.click(menuButton);
    fireEvent.keyDown(screen.getByRole('navigation', { name: 'Mobile' }), {
      key: 'Escape',
    });
    expect(menuButton).toHaveFocus();
    expect(
      screen.queryByRole('navigation', { name: 'Mobile' }),
    ).not.toBeInTheDocument();
  });

  it('hides the processing indicator when nothing is unsettled', async () => {
    renderShell('/receipts', 0);

    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Receipts' })).toHaveAttribute(
        'aria-current',
        'page',
      ),
    );
    expect(
      screen.queryByRole('link', { name: /Processing/ }),
    ).not.toBeInTheDocument();
  });
});
