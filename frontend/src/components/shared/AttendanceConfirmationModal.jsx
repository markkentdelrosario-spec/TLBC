import { useEffect, useRef } from 'react';

export default function AttendanceConfirmationModal({ open, message, onClose }) {
  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    const previouslyFocused = document.activeElement;
    dialogRef.current?.focus();

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === 'Tab') {
        event.preventDefault();
        closeButtonRef.current?.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [onClose, open]);

  if (!open || !message) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-x-hidden overflow-y-auto bg-slate-950/60 p-4 backdrop-blur-sm sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="attendance-confirmation-title"
        aria-describedby="attendance-confirmation-message"
        tabIndex="-1"
        className="my-auto flex max-h-[calc(100dvh-2rem)] w-full max-w-sm flex-col overflow-y-auto rounded-3xl border border-slate-200 bg-white shadow-2xl outline-none dark:border-slate-700 dark:bg-slate-900 sm:max-h-[calc(100dvh-3rem)]"
      >
        <header className="flex items-center gap-3 bg-emerald-950 px-5 py-5 text-white sm:px-6">
          <span
            aria-hidden="true"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-emerald-800 text-2xl font-bold text-white ring-4 ring-white/10"
          >
            ✓
          </span>
          <div className="min-w-0">
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-200">
              QR attendance
            </p>
            <h2
              id="attendance-confirmation-title"
              className="text-xl font-bold leading-tight tracking-tight"
            >
              Attendance confirmed
            </h2>
          </div>
        </header>
        <div className="p-5 sm:p-6">
          <p
            id="attendance-confirmation-message"
            className="break-words text-sm leading-6 text-slate-600 dark:text-slate-300"
          >
            {message}
          </p>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            className="mt-6 min-h-11 w-full rounded-xl bg-emerald-900 px-5 py-2 text-sm font-bold text-white transition hover:bg-emerald-950 focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:ring-offset-2 dark:focus:ring-offset-slate-900"
          >
            Close
          </button>
        </div>
      </section>
    </div>
  );
}
