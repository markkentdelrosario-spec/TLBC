const LOADING_TEXT = 'LOADING..';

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
        {Array.from(LOADING_TEXT).map((letter, index) => (
          <span key={`${letter}-${index}`} className="dashboard-loading-text">
            <span>{letter}</span>
          </span>
        ))}
        <div className="dashboard-loading-line" />
      </div>
    </main>
  );
}
