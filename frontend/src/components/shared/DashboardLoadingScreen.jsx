export default function DashboardLoadingScreen({ exiting = false }) {
  return (
    <main
      className={`dashboard-loading-screen${exiting ? ' dashboard-loading-screen--exit' : ''}`}
    >
      <span
        role="status"
        aria-label="Loading your dashboard"
        aria-hidden={exiting}
        className="sr-only"
      >
        Loading your dashboard
      </span>
      <div className="dashboard-loading-loader" aria-hidden="true">
        <span className="dashboard-loading-word">LOADING</span>
        <div className="dashboard-loading-line" />
      </div>
      <p className="dashboard-loading-caption" aria-hidden="true">
        Preparing your dashboard
      </p>
    </main>
  );
}
