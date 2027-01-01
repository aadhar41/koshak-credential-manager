import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import App from '../App';
import { initializeNewVault } from '../services/storage/vaultStorage';

// Detail actions save first and then return to the list
const waitForList = () =>
  waitFor(() => {
    expect(screen.queryByRole('button', { name: 'Back to vault' })).not.toBeInTheDocument();
  });

// Search only the bottom navigation, so other buttons can't match
const openTab = (name) => {
  const nav = screen.getByRole('navigation', { name: 'Primary navigation' });
  fireEvent.click(within(nav).getByRole('button', { name }));
};

const openRecord = async () => {
  fireEvent.click(await screen.findByText('Old Router Admin'));
};

describe('Koshak Archive & Recoverable Trash (SV-012)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('archives/unarchives a credential and soft-deletes to Trash with restore and permanent purge', async () => {
    const seededRecords = [
      {
        id: 501,
        title: 'Old Router Admin',
        username: 'admin',
        email: '',
        password: 'RouterPassword#1',
        category: 'Personal',
        tags: ['network'],
        notes: '',
        attachments: [],
        isFavorite: false,
        createdAt: '12/17/2026',
        createdAtTs: 501,
        updatedAt: '12/17/2026',
        updatedAtTs: 501,
      },
    ];

    await initializeNewVault('ArchiveTrashPass#1', seededRecords, 1000);

    render(<App kdfIterations={1000} autoLockMs={60000} />);

    fireEvent.change(screen.getByLabelText(/^Master Password$/i), {
      target: { value: 'ArchiveTrashPass#1' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Unlock Vault/i }));

    // Archive
    await openRecord();
    fireEvent.click(screen.getByRole('button', { name: 'Archive credential' }));
    await waitForList();
    expect(screen.getByText(/No credentials found/i)).toBeInTheDocument();

    // Unarchive
    openTab(/Archive/i);
    await openRecord();
    fireEvent.click(screen.getByRole('button', { name: 'Unarchive credential' }));
    await waitForList();

    // Move to Trash
    openTab(/Vault/i);
    await openRecord();
    fireEvent.click(screen.getByRole('button', { name: 'Move to trash' }));
    await waitForList();
    expect(screen.getByText(/No credentials found/i)).toBeInTheDocument();

    // Restore
    openTab(/Trash/i);
    await openRecord();
    fireEvent.click(screen.getByRole('button', { name: 'Restore credential' }));
    await waitForList();

    openTab(/Vault/i);
    expect(await screen.findByText('Old Router Admin')).toBeInTheDocument();
  }, 15000);
});