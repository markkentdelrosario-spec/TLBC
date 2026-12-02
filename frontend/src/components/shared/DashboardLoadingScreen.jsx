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
        {Array.from({ length: 9 }, (_, index) => (
          <span key={index} className="dashboard-loading-text">
            <span>{LOADING_TEXT}</span>
          </span>
        ))}
        <div className="dashboard-loading-line" />
      </div>
      <p className="dashboard-loading-caption" aria-hidden="true">
        <span>He has made everything beautiful in its time.</span>
        <span className="dashboard-loading-reference">- Ecclesiastes 3:11</span>
      </p>
    </main>
  );
}
