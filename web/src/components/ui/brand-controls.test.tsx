import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { ListRow } from './ListRow';
import { MonthStepper } from './MonthStepper';
import { PhoneSheet } from './PhoneSheet';
import { Progress } from './Progress';
import { Radio } from './Radio';
import { Switch } from './Switch';
import { Toast } from './Toast';

it('steps across a year boundary and disables months outside the range', () => {
  const change = vi.fn();
  render(<MonthStepper value="2026-12" min="2026-12" onChange={change} />);
  expect(screen.getByText('December 2026')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
  expect(change).toHaveBeenCalledWith('2027-01');
});

it('uses one link for the row, including its status and value', () => {
  render(
    <MemoryRouter>
      <ListRow
        to="/receipts/example"
        title="Example Market"
        detail="14 November"
        status="2 to check"
        value="₺12.00"
      />
    </MemoryRouter>,
  );
  expect(
    screen.getByRole('link', {
      name: 'Example Market 14 November 2 to check ₺12.00',
    }),
  ).toHaveAttribute('href', '/receipts/example');
});

it('supports native switch, radio and progress states', () => {
  render(
    <>
      <Switch label="Only to check" />
      <Switch label="Unavailable" disabled />
      <Radio name="theme" label="Light" defaultChecked />
      <Radio name="theme" label="Dark" />
      <Progress label="Reading allowance" value={42} max={500} />
    </>,
  );
  const toggle = screen.getByRole('switch', { name: 'Only to check' });
  expect(toggle).not.toBeChecked();
  fireEvent.click(toggle);
  expect(toggle).toBeChecked();
  expect(screen.getByRole('switch', { name: 'Unavailable' })).toBeDisabled();
  fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
  expect(screen.getByRole('radio', { name: 'Light' })).not.toBeChecked();
  expect(
    screen.getByRole('progressbar', { name: 'Reading allowance' }),
  ).toHaveAttribute('value', '42');
});

it('focuses the safe action in a confirmation and dismisses a phone sheet on Escape', () => {
  const close = vi.fn();
  const { rerender } = render(
    <Dialog
      open
      variant="confirmation"
      title="Delete this receipt?"
      onClose={close}
      footer={
        <>
          <Button variant="danger">Delete</Button>
          <Button data-dialog-focus onClick={close}>
            Keep it
          </Button>
        </>
      }
    />,
  );
  expect(screen.getByRole('button', { name: 'Keep it' })).toHaveFocus();
  rerender(
    <PhoneSheet open onClose={close} title="Edit item">
      <input aria-label="Name" />
    </PhoneSheet>,
  );
  const sheet = screen.getByRole('dialog', { name: 'Edit item' });
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus();
  fireEvent.keyDown(sheet, { key: 'Escape' });
  expect(close).toHaveBeenCalledOnce();
});

it('announces the undo message and exposes independent actions', () => {
  const undo = vi.fn();
  const dismiss = vi.fn();
  render(<Toast message="Item deleted" onUndo={undo} onDismiss={dismiss} />);
  expect(screen.getByRole('status')).toHaveTextContent('Item deleted');
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(undo).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
  expect(dismiss).toHaveBeenCalledOnce();
});
