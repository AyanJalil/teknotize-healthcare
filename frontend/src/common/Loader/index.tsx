const Loader = ({ fullScreen = true, size = 'h-12 w-12' }: { fullScreen?: boolean; size?: string }) => {
  const ring = (
    <div className={`${size} animate-spin rounded-full border-4 border-solid border-primary border-t-transparent`} />
  );
  if (!fullScreen) return ring;
  return <div className="flex h-screen items-center justify-center bg-white">{ring}</div>;
};

export default Loader;
