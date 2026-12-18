import useStore from '../store/store';
import { can, type Permission } from '../constants/permissions';

/** UX-only check. The server enforces the same rule on every request. */
export default function usePermission() {
  const user = useStore((s) => s.userDetails);
  return {
    user,
    can: (perm: Permission) => can(user?.role, perm),
  };
}
