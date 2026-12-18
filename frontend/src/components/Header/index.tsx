import { useState } from 'react';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { Bars3Icon, ChevronDownIcon } from '@heroicons/react/24/outline';
import { useNavigate } from 'react-router-dom';
import useStore from '../../store/store';
import { ROLE_LABELS } from '../../constants/permissions';
import { logoutApi } from '../../services/auth';
import { DEMO } from '../../services/config';
import ChangePasswordDialog from './ChangePasswordDialog';

const Header = ({ setSidebarOpen }: { setSidebarOpen: (open: boolean) => void }) => {
  const user = useStore((s) => s.userDetails);
  const logout = useStore((s) => s.logout);
  const navigate = useNavigate();
  const [pwOpen, setPwOpen] = useState(false);

  const signOut = async () => {
    await logoutApi().catch(() => undefined);
    logout();
    navigate('/auth/signin');
  };

  const initials = user?.name
    .replace(/^Dr\.\s*/, '')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('');

  return (
    <header className="sticky top-0 z-999 flex h-16 w-full items-center justify-between border-b border-stroke bg-white px-4 md:px-6 print:hidden">
      <div className="flex items-center gap-3">
        <button
          aria-label="Open menu"
          onClick={(e) => {
            e.stopPropagation();
            setSidebarOpen(true);
          }}
          className="rounded-md border border-stroke p-1.5 text-black lg:hidden"
        >
          <Bars3Icon className="h-5 w-5" />
        </button>
        {DEMO && (
          <span className="hidden rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 sm:inline">
            Demo mode · synthetic data
          </span>
        )}
      </div>

      <Menu as="div" className="relative">
        <MenuButton className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-whiten">
          <span className="hidden text-right sm:block">
            <span className="block text-sm font-medium text-black">{user?.name}</span>
            <span className="block text-xs text-body">{user ? ROLE_LABELS[user.role] : ''}</span>
          </span>
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-sm font-semibold text-white">{initials}</span>
          <ChevronDownIcon className="h-4 w-4 text-body" />
        </MenuButton>
        <MenuItems anchor="bottom end" className="z-9999 mt-2 w-52 rounded-md border border-stroke bg-white py-1 shadow-default focus:outline-none">
          <div className="border-b border-stroke px-4 py-2.5 sm:hidden">
            <p className="text-sm font-medium text-black">{user?.name}</p>
            <p className="text-xs text-body">{user ? ROLE_LABELS[user.role] : ''}</p>
          </div>
          <MenuItem>
            <button onClick={() => setPwOpen(true)} className="block w-full px-4 py-2 text-left text-sm text-black data-[focus]:bg-whiten">
              Change password
            </button>
          </MenuItem>
          <MenuItem>
            <button onClick={signOut} className="block w-full px-4 py-2 text-left text-sm text-danger data-[focus]:bg-whiten">
              Sign out
            </button>
          </MenuItem>
        </MenuItems>
      </Menu>
      <ChangePasswordDialog open={pwOpen} onClose={() => setPwOpen(false)} />
    </header>
  );
};

export default Header;
