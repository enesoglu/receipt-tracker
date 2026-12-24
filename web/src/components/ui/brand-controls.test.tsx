import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { MonthStepper } from './MonthStepper';
import { PhoneSheet } from './PhoneSheet';
import { Progress } from './Progress';
import { Switch } from './Switch';

it('steps across a year boundary and disables months outside the range', () => {
  const change = vi.fn();
  render(<MonthStepper value="2026-12" min="2026-12" onChange={change} />);
  expect(screen.getByText('December 2026')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
  expect(change).toHaveBeenCalledWith('2027-01');
});

it('supports native switch and progress states', () => {
  render(
    <>
      <Switch label="Only to check" />
      <Switch label="Unavailable" disabled />
      <Progress label="Reading allowance" value={42} max={500} />
    </>,
  );
  const toggle = screen.getByRole('switch', { name: 'Only to check' });
  expect(toggle).not.toBeChecked();
  fireEvent.click(toggle);
  expect(toggle).toBeChecked();
  expect(screen.getByRole('switch', { name: 'Unavailable' })).toBeDisabled();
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

it('keeps Tab on its native path past a summary and wraps around visible controls', () => {
  render(
    <Dialog open title="Edit item" onClose={vi.fn()}>
      <details>
        <summary>Product code</summary>
        <input aria-label="Product code" />
      </details>
      <button>Save</button>
      <div style={{ display: 'none' }}>
        <button>Hidden action</button>
      </div>
    </Dialog>,
  );
  const summary = screen.getByText('Product code');
  summary.focus();
  expect(fireEvent.keyDown(summary, { key: 'Tab' })).toBe(true);
  expect(summary).toHaveFocus();
  const close = screen.getByRole('button', { name: 'Close dialog' });
  const save = screen.getByRole('button', { name: 'Save' });
  close.focus();
  fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
  expect(save).toHaveFocus();
  fireEvent.keyDown(save, { key: 'Tab' });
  expect(close).toHaveFocus();
  const productCode = screen.getByLabelText('Product code');
  productCode.focus();
  fireEvent.keyDown(productCode, { key: 'Tab' });
  expect(close).toHaveFocus();
});
