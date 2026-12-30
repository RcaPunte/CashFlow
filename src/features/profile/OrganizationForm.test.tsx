import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { OrganizationForm } from './OrganizationForm';

const { updateUser } = vi.hoisted(() => ({ updateUser: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { updateUser } } }));
vi.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({
    user: { user_metadata: { cashflow_organization: { name: 'Example', preparer: 'Alex' } } },
  }),
}));

beforeEach(() => updateUser.mockReset());

it('loads saved organisation details and updates only the organisation metadata', async () => {
  updateUser.mockResolvedValueOnce({ error: null });
  render(<OrganizationForm />);
  expect(screen.getByLabelText(/Organisation name/)).toHaveValue('Example');
  fireEvent.change(screen.getByLabelText(/Organisation name/), { target: { value: '  Example Foundation ' } });
  fireEvent.change(screen.getByLabelText('Registration number'), { target: { value: '00123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save organisation' }));
  await waitFor(() => expect(updateUser).toHaveBeenCalledWith({
    data: { cashflow_organization: {
      name: 'Example Foundation', registration: '00123', preparer: 'Alex', phone: '', email: '', address: '',
    } },
  }));
});

it('rejects blank names and keeps the draft when saving fails', async () => {
  updateUser.mockResolvedValueOnce({ error: new Error('Offline') });
  render(<OrganizationForm />);
  const input = screen.getByLabelText(/Organisation name/);
  const save = screen.getByRole('button', { name: 'Save organisation' });
  fireEvent.change(input, { target: { value: '   ' } });
  fireEvent.click(save);
  expect(updateUser).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: 'New name' } });
  fireEvent.click(save);
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not save'));
  expect(input).toHaveValue('New name');
  expect(save).toBeEnabled();
});
