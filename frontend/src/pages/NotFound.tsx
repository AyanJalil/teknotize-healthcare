import { Link } from 'react-router-dom';

const NotFound = () => (
  <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
    <p className="text-5xl font-bold text-primary">404</p>
    <h1 className="mt-3 text-xl font-semibold text-black">Page not found</h1>
    <Link to="/dashboard" className="mt-5 text-sm font-medium text-primary hover:underline">
      Back to dashboard
    </Link>
  </div>
);

export default NotFound;
