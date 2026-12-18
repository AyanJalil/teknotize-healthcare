import { Link } from 'react-router-dom';
import { ShieldExclamationIcon } from '@heroicons/react/24/outline';

const Forbidden = () => (
  <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
    <ShieldExclamationIcon className="h-12 w-12 text-body" aria-hidden />
    <h1 className="mt-4 text-xl font-semibold text-black">You don't have access to this page</h1>
    <p className="mt-1 max-w-md text-sm text-body">Your role does not include this module. Ask a hospital administrator if you need access.</p>
    <Link to="/dashboard" className="mt-5 text-sm font-medium text-primary hover:underline">
      Back to dashboard
    </Link>
  </div>
);

export default Forbidden;
