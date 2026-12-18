import { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import useStore from '../store/store';
import { can, type Permission } from '../constants/permissions';
import DefaultLayout from '../layout/DefaultLayout';
import PageTitle from './PageTitle';
import Forbidden from '../pages/Forbidden';

/** Signed-in + permission check + layout + document title, in one wrapper. */
const RouteGuard = ({ perm, title, children }: { perm: Permission; title: string; children: ReactNode }) => {
  const { isAuthenticated, userDetails } = useStore();
  if (!isAuthenticated || !userDetails) {
    return <Navigate to="/auth/signin" replace />;
  }
  return (
    <DefaultLayout>
      <PageTitle title={title} />
      {can(userDetails.role, perm) ? children : <Forbidden />}
    </DefaultLayout>
  );
};

export default RouteGuard;
