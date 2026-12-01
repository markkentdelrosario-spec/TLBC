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
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-3 backdrop-blur-sm sm:p-6"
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
        className="attendance-confirmation-card my-auto"
      >
        <div className="flex items-start gap-4">
          <span
            aria-hidden="true"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/10 text-xl font-bold text-emerald-300"
          >
            ✓
          </span>
          <div className="min-w-0 pt-1">
            <h2
              id="attendance-confirmation-title"
              className="attendance-confirmation-card__heading"
            >
              Attendance confirmed
            </h2>
            <p
              id="attendance-confirmation-message"
              className="mt-2 break-words text-sm leading-6 text-white/90"
            >
              {message}
            </p>
          </div>
        </div>
        <div className="mt-6 flex justify-end">
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            className="min-h-11 w-full rounded-xl bg-white px-5 py-2 text-sm font-bold text-slate-950 transition hover:bg-slate-200 focus:outline-none focus:ring-2 focus:ring-white focus:ring-offset-2 focus:ring-offset-slate-950 sm:w-auto"
          >
            Close
          </button>
        </div>
      </section>
    </div>
  );
}
