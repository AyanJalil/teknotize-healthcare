import { ReactNode, Suspense, useState } from 'react';
import Header from '../components/Header';
import Sidebar from '../components/Sidebar';
import Loader from '../common/Loader';
import ErrorBoundary from '../components/ErrorBoundary';

// Shown only in the content area: the sidebar and header stay mounted while a
// page chunk that has not been prefetched yet finishes loading.
const PageLoader = () => (
  <div className="flex min-h-[60vh] items-center justify-center">
    <Loader fullScreen={false} />
  </div>
);

const DefaultLayout = ({ children }: { children: ReactNode }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="flex h-screen overflow-hidden bg-whiten">
      <div className="print:hidden">
        <Sidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
      </div>
      <div className="relative flex flex-1 flex-col overflow-y-auto overflow-x-hidden">
        <Header setSidebarOpen={setSidebarOpen} />
        <main className="mx-auto w-full max-w-screen-2xl p-4 md:p-6 2xl:p-8 print:p-0">
          <ErrorBoundary>
            <Suspense fallback={<PageLoader />}>{children}</Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
};

export default DefaultLayout;
