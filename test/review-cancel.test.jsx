import React from 'react';
import { act, create } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { invoke } from '@forge/bridge';
import { ReopenCard } from '../src/frontend/common';

vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
vi.mock('@forge/react', () => ({
  Box: 'box', Button: 'button', ErrorMessage: 'error', Inline: 'inline',
  Label: 'label', Lozenge: 'lozenge', RadioGroup: 'radio', Stack: 'stack',
  Text: 'text', TextArea: 'textarea', xcss: style => style,
}));

it('discards a cancelled review draft but retains a failed submission for retry', async () => {
  const item = { isOpen: true, event: { id: 'test', cause: 'reasoning_affected' }, reviewVersion: 'v1' };
  const done = vi.fn();
  const view = create(<ReopenCard item={item} canResolve onDone={done} />);
  const button = label => view.root.findAllByType('button').find(b => b.props.children === label);
  const field = type => view.root.findByType(type).props;
  const click = label => act(() => { button(label).props.onClick(); });
  const change = (type, value) => act(() => field(type).onChange({ target: { value } }));

  click('Reaffirm');
  change('textarea', 'Discard this reason');
  click('Cancel');
  click('Replace');
  expect(field('textarea').value).toBe('');
  expect(button('Record replacement').props.isDisabled).toBe(true);
  expect(invoke).not.toHaveBeenCalled();

  change('radio', 'document_to_file');
  change('textarea', 'Retry this reason');
  invoke.mockResolvedValueOnce({ ok: false, error: 'Try again' });
  await act(async () => { await button('Record replacement').props.onClick(); });
  expect(field('textarea').value).toBe('Retry this reason');
  expect(field('error').children).toBe('Try again');
  click('Cancel');
  click('Replace');
  expect(field('radio').value).toBe('more_evidence');
  expect(view.root.findAllByType('error')).toHaveLength(0);
  expect(field('textarea').value).toBe('');
  change('textarea', 'Different draft');
  click('Cancel');
  click('Reaffirm');
  expect(field('textarea').value).toBe('');
  expect(button('Record reaffirmation').props.isDisabled).toBe(true);
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(done).not.toHaveBeenCalled();
  view.unmount();
});
