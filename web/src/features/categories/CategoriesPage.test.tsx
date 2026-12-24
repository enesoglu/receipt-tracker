import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { resetMockState, setMockAuthMode } from '../../mocks/data';
import { server } from '../../mocks/server';
import { CategoriesPage } from './CategoriesPage';

function makeTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
}

function renderCategoriesPage() {
  const client = makeTestQueryClient();
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/categories']}>
        <CategoriesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CategoriesPage', () => {
  beforeAll(() => {
    server.listen({ onUnhandledRequest: 'error' });
  });

  afterEach(() => {
    server.resetHandlers();
    resetMockState();
    setMockAuthMode('signed_in');
  });

  afterAll(() => {
    server.close();
  });

  it('renders loading, error retry, and empty category states', async () => {
    server.use(
      http.get('/api/v1/categories', () => {
        return HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Internal Server Error',
            status: 500,
            detail: 'category store unavailable',
            requestId: '0193a1b2-0000-7000-8000-000000000099',
          },
          { status: 500 },
        );
      }),
    );

    renderCategoriesPage();
    expect(screen.getByText('Loading categories…')).toBeInTheDocument();

    expect(
      await screen.findByRole('heading', { name: 'Could not load categories' }),
    ).toBeInTheDocument();
    expect(screen.getByText('category store unavailable')).toBeInTheDocument();

    server.use(
      http.get('/api/v1/categories', () => {
        return HttpResponse.json({ items: [], nextCursor: null });
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No categories yet')).toBeInTheDocument();
  });

  it('creates categories, validates blank names, and surfaces 409 duplicate conflicts', async () => {
    renderCategoriesPage();

    expect(screen.getByLabelText('Category name')).toHaveAccessibleDescription(
      'Category names are unique (case-insensitive) and up to 100 characters.',
    );
    expect(await screen.findByText('Dairy')).toBeInTheDocument();
    expect(screen.getByText('9 products')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(
      await screen.findByText('Category name is required.'),
    ).toBeInTheDocument();

    const nameInput = screen.getByLabelText('Category name');
    fireEvent.change(nameInput, { target: { value: 'dairy' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(
      await screen.findByRole('heading', { name: 'Could not create category' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('a category with this name already exists'),
    ).toBeInTheDocument();

    fireEvent.change(nameInput, { target: { value: 'Beverages' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(
      await screen.findByText('Category "Beverages" created.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Beverages')).toBeInTheDocument();
    expect(screen.getByText('0 products')).toBeInTheDocument();
  });

  it('renames categories inline and surfaces 409 conflicts next to the name', async () => {
    renderCategoriesPage();

    expect(await screen.findByText('Bakery')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Rename Bakery' }));

    const form = await screen.findByRole('form', { name: 'Rename Bakery' });
    const renameInput = within(form).getByLabelText('New name');
    expect(renameInput).toHaveFocus();
    const newCategory = screen.getByLabelText('Category name');
    newCategory.focus();
    fireEvent.change(newCategory, { target: { value: 'Produce' } });
    expect(newCategory).toHaveFocus();
    fireEvent.change(renameInput, { target: { value: 'DAIRY' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));

    expect(
      await within(form).findByRole('heading', {
        name: 'Could not rename category',
      }),
    ).toBeInTheDocument();
    expect(
      within(form).getByText('a category with this name already exists'),
    ).toBeInTheDocument();

    fireEvent.change(renameInput, { target: { value: 'Bread & Bakery' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('Category renamed to "Bread & Bakery".'),
    ).toBeInTheDocument();
    expect(screen.getByText('Bread & Bakery')).toBeInTheDocument();
    expect(screen.queryByText('Bakery')).not.toBeInTheDocument();
  });

  it('shows an explicit in-use warning when deleting a category with products and deletes cleanly', async () => {
    renderCategoriesPage();

    expect(await screen.findByText('Dairy')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete Dairy' }));

    const dialog = await screen.findByRole('dialog');
    const alert = within(dialog).getByRole('alert');
    expect(alert).toHaveTextContent('Category currently in use by 9 products');
    expect(alert).toHaveTextContent(
      '9 products will stay in your catalog as uncategorised.',
    );

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Delete category' }),
    );

    expect(
      await screen.findByText('Category "Dairy" deleted.'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Dairy')).not.toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Category name'), {
      target: { value: 'Snacks' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Snacks')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete Snacks' }));
    const unusedDialog = await screen.findByRole('dialog');
    expect(within(unusedDialog).queryByRole('alert')).not.toBeInTheDocument();
    expect(
      within(unusedDialog).getByText(/No products currently use/i),
    ).toBeInTheDocument();

    fireEvent.click(
      within(unusedDialog).getByRole('button', { name: 'Delete category' }),
    );
    expect(
      await screen.findByText('Category "Snacks" deleted.'),
    ).toBeInTheDocument();
  });
});
