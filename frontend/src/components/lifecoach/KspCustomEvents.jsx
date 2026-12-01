import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import { apiRequest, getErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import ConfirmationModal from '../shared/ConfirmationModal';
import FilePreviewModal from '../shared/FilePreviewModal';
import PaginationControls from '../shared/PaginationControls';
import { createCustomEventReport } from '../../utils/customEventReport';

const eventCategories = ['KSP Gathering', 'Seminars', 'Other'];
const inputClass =
  'mt-1 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 shadow-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100';
const buttonClass =
  'inline-flex min-h-12 items-center justify-center rounded-xl bg-emerald-700 px-5 py-3 text-base font-bold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50';

export default function KspCustomEvents({ getIdToken, apiBaseUrl = '/api' }) {
  const { user } = useAuth();
  const scannerElementId = `ksp-event-qr-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const scannerRef = useRef(null);
  const busyRef = useRef(false);
  const deletingEventRef = useRef('');
  const [events, setEvents] = useState([]);
  const [eventPage, setEventPage] = useState(1);
  const [eventTotalPages, setEventTotalPages] = useState(1);
  const [selectedEventId, setSelectedEventId] = useState('');
  const selectedEventIdRef = useRef(selectedEventId);
  const [attendees, setAttendees] = useState([]);
  const [attendeePage, setAttendeePage] = useState(1);
  const [attendeeTotalPages, setAttendeeTotalPages] = useState(1);
  const [attendeeTotal, setAttendeeTotal] = useState(0);
  const [attendeesLoading, setAttendeesLoading] = useState(false);
  const [category, setCategory] = useState(eventCategories[0]);
  const [customName, setCustomName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [filePreview, setFilePreview] = useState(null);
  const [deletingEventId, setDeletingEventId] = useState('');
  const [pendingDeleteEvent, setPendingDeleteEvent] = useState(null);
  const [scannerState, setScannerState] = useState('idle');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    selectedEventIdRef.current = selectedEventId;
  }, [selectedEventId]);

  const loadEvents = useCallback(async (page = 1) => {
    const result = await apiRequest(`/custom-events?page=${page}&limit=10`, { getIdToken, apiBaseUrl });
    setEvents(result.events || []);
    setEventPage(result.page || page);
    setEventTotalPages(result.totalPages || 1);
    setSelectedEventId((current) =>
      current && result.events?.some((event) => event._id === current)
        ? current
        : result.events?.[0]?._id || ''
    );
  }, [apiBaseUrl, getIdToken]);

  const loadAttendees = useCallback(async (eventId, page = 1) => {
    if (!eventId) {
      setAttendees([]);
      setAttendeeTotal(0);
      setAttendeePage(1);
      setAttendeeTotalPages(1);
      return;
    }
    setAttendeesLoading(true);
    try {
      const result = await apiRequest(
        `/custom-events/${encodeURIComponent(eventId)}/attendees?page=${page}&limit=10`,
        { getIdToken, apiBaseUrl }
      );
      setAttendees(result.attendees || []);
      setAttendeeTotal(result.total || 0);
      setAttendeePage(result.page || page);
      setAttendeeTotalPages(result.totalPages || 1);
    } finally {
      setAttendeesLoading(false);
    }
  }, [apiBaseUrl, getIdToken]);

  useEffect(() => {
    let active = true;
    loadEvents()
      .catch((loadError) => {
        if (active) setError(getErrorMessage(loadError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      const scanner = scannerRef.current;
      if (scanner?.isScanning) {
        scanner.stop().catch((stopError) => {
          console.error('Unable to stop custom event QR scanner during cleanup.', stopError);
        });
      }
    };
  }, [loadEvents]);

  useEffect(() => {
    loadAttendees(selectedEventId, attendeePage).catch((loadError) => {
      setError(getErrorMessage(loadError));
    });
  }, [attendeePage, loadAttendees, selectedEventId]);

  useEffect(() => {
    const refreshEvents = () => {
      if (document.visibilityState === 'visible') {
        loadEvents(eventPage).catch((loadError) => {
          setError(getErrorMessage(loadError));
        });
      }
    };
    const timer = window.setInterval(refreshEvents, 30_000);
    window.addEventListener('focus', refreshEvents);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshEvents);
    };
  }, [eventPage, loadEvents]);

  useEffect(() => {
    let active = true;
    let socket;
    getIdToken()
      .then((token) => {
        if (!active) return;
        const configuredUrl = import.meta.env.VITE_SOCKET_URL;
        const socketUrl = configuredUrl
          ? configuredUrl
          : apiBaseUrl.startsWith('http')
            ? new URL(apiBaseUrl).origin
            : window.location.origin;
        socket = io(socketUrl, {
          auth: { token },
          transports: ['websocket', 'polling'],
        });
        socket.on('connect', () => {
          loadEvents(1).catch((loadError) => setError(getErrorMessage(loadError)));
        });
        socket.on('special-event:created', () => {
          loadEvents(1).catch((loadError) => setError(getErrorMessage(loadError)));
        });
        socket.on('special-event:deleted', () => {
          loadEvents(1).catch((loadError) => setError(getErrorMessage(loadError)));
        });
        socket.on('special-event:scan', ({ eventId }) => {
          if (selectedEventIdRef.current !== eventId) return;
          setAttendeePage(1);
          loadAttendees(eventId, 1).catch((loadError) => setError(getErrorMessage(loadError)));
        });
        socket.on('connect_error', (connectError) => {
          console.error('Unable to receive live special-event updates.', connectError.message);
        });
      })
      .catch((tokenError) => {
        if (active) console.error('Unable to authenticate special-event updates.', tokenError);
      });
    return () => {
      active = false;
      socket?.disconnect();
    };
  }, [apiBaseUrl, getIdToken, loadAttendees, loadEvents]);

  async function stopScanner() {
    const scanner = scannerRef.current;
    if (scanner?.isScanning) await scanner.stop();
    setScannerState('idle');
  }

  async function createEvent(event) {
    event.preventDefault();
    setError('');
    setStatus('');
    setSaving(true);
    try {
      const result = await apiRequest('/custom-events', {
        getIdToken,
        apiBaseUrl,
        method: 'POST',
        body: JSON.stringify({
          category,
          ...(category === 'Other' ? { customName } : {}),
        }),
      });
      await loadEvents(1);
      setSelectedEventId(result.event._id);
      setCustomName('');
      setStatus(`${result.event.name} is ready for QR attendance scans.`);
    } catch (createError) {
      setError(getErrorMessage(createError));
    } finally {
      setSaving(false);
    }
  }

  async function deleteEvent() {
    const event = pendingDeleteEvent;
    if (!event || deletingEventRef.current) return;

    deletingEventRef.current = event._id;
    setDeletingEventId(event._id);
    setError('');
    setStatus('');
    try {
      const result = await apiRequest(
        `/custom-events/${encodeURIComponent(event._id)}`,
        { getIdToken, apiBaseUrl, method: 'DELETE' }
      );
      setPendingDeleteEvent(null);
      setStatus(result.message || `${event.name} was deleted.`);
      await loadEvents(1).catch((loadError) => {
        setError(getErrorMessage(loadError));
      });
    } catch (deleteError) {
      setPendingDeleteEvent(null);
      setError(getErrorMessage(deleteError));
    } finally {
      deletingEventRef.current = '';
      setDeletingEventId('');
    }
  }

  async function generateReport(format) {
    if (!selectedEvent || reportLoading) return;

    setReportLoading(true);
    setError('');
    setStatus('');
    try {
      const result = await apiRequest(
        `/custom-events/${encodeURIComponent(selectedEvent._id)}/report`,
        { getIdToken, apiBaseUrl }
      );
      if (!result?.event || !Array.isArray(result.attendees)) {
        throw new Error('The custom-event report response was invalid.');
      }

      const report = createCustomEventReport(
        result.event,
        result.attendees,
        result.total
      );
      setFilePreview({
        ...report,
        filename: `${report.filenameBase}.${format}`,
        format,
        metadata: {
          ...report.metadata,
          preparedBy:
            [user?.name || user?.displayName, user?.email]
              .filter(Boolean)
              .join(' · ') || 'Life Coach',
        },
      });
    } catch (reportError) {
      setError(getErrorMessage(reportError));
    } finally {
      setReportLoading(false);
    }
  }

  async function recordScan(qrToken) {
    if (busyRef.current || !selectedEventId) return;
    busyRef.current = true;
    setError('');
    setStatus('');
    try {
      if (scannerRef.current?.isScanning) await stopScanner();
      const result = await apiRequest(
        `/custom-events/${encodeURIComponent(selectedEventId)}/scans`,
        {
          getIdToken,
          apiBaseUrl,
          method: 'POST',
          body: JSON.stringify({ qrToken }),
        }
      );
      setStatus(`${result.message} · ${result.event.name}`);
      setAttendeePage(1);
      await loadAttendees(selectedEventId, 1);
    } catch (scanError) {
      setError(getErrorMessage(scanError));
    } finally {
      busyRef.current = false;
    }
  }

  async function startScanner() {
    if (!selectedEventId) {
      setError('Create or select a custom event before scanning.');
      return;
    }
    setError('');
    setStatus('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera access is not available. Open this page over HTTPS.');
      }
      let scanner = scannerRef.current;
      if (!scanner) {
        scanner = new Html5Qrcode(scannerElementId, {
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
          verbose: false,
        });
        scannerRef.current = scanner;
      }
      setScannerState('starting');
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 }, aspectRatio: 1 },
        (decodedText) => recordScan(decodedText),
        () => {}
      );
      setScannerState('scanning');
    } catch (startError) {
      setScannerState('idle');
      setError(getErrorMessage(startError));
    }
  }

  const selectedEvent = events.find((event) => event._id === selectedEventId);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-3xl">
        <header className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">
            The Life Builder Church · Life Coach
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl font-bold tracking-tight">Custom event attendance</h1>
            <Link
              to="/scanner"
              className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Sunday scanner
            </Link>
          </div>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Create a Life Coach gathering or seminar, then scan member QR IDs. These scans are stored separately from Sunday attendance.
          </p>
        </header>

        {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
        {status && <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{status}</p>}

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <h2 className="text-lg font-bold">Create an event</h2>
          <form className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end" onSubmit={createEvent}>
            <label className="block text-sm font-semibold text-slate-700">
              Event type
              <select className={inputClass} value={category} onChange={(event) => setCategory(event.target.value)}>
                {eventCategories.map((eventCategory) => (
                  <option key={eventCategory} value={eventCategory}>{eventCategory}</option>
                ))}
              </select>
            </label>
            {category === 'Other' && (
              <label className="block text-sm font-semibold text-slate-700 sm:col-span-2">
                Custom event name
                <input
                  className={inputClass}
                  value={customName}
                  onChange={(event) => setCustomName(event.target.value)}
                  minLength={2}
                  maxLength={100}
                  required
                  placeholder="Enter event name"
                />
              </label>
            )}
            <button className={`${buttonClass} sm:col-start-2`} disabled={saving}>
              {saving ? 'Creating…' : 'Create event'}
            </button>
          </form>
        </section>

        <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="min-w-0 flex-1 text-sm font-semibold text-slate-700">
              Select event to scan
              <select
                className={inputClass}
                value={selectedEventId}
                onChange={(event) => setSelectedEventId(event.target.value)}
                disabled={loading || events.length === 0 || scannerState !== 'idle'}
              >
                {events.length === 0 && <option value="">No custom events yet</option>}
                {events.map((event) => (
                  <option key={event._id} value={event._id}>
                    {event.name} · {new Date(event.createdAt).toLocaleDateString()}
                  </option>
                ))}
              </select>
            </label>
            {scannerState === 'scanning' ? (
              <button type="button" className={`${buttonClass} bg-slate-700 hover:bg-slate-800`} onClick={() => stopScanner().catch((stopError) => setError(getErrorMessage(stopError)))}>
                Stop camera
              </button>
            ) : (
              <button type="button" className={buttonClass} onClick={startScanner} disabled={!selectedEventId || loading || scannerState === 'starting'}>
                {scannerState === 'starting' ? 'Starting camera…' : 'Open event scanner'}
              </button>
            )}
          </div>
          {selectedEvent && <p className="mt-3 text-sm text-slate-600">Scanning for <strong>{selectedEvent.name}</strong>.</p>}
          <div id={scannerElementId} className="mx-auto mt-5 min-h-4 w-full max-w-md overflow-hidden rounded-xl bg-slate-950 [&_video]:rounded-xl" />
          <p className="mt-3 text-center text-xs leading-5 text-slate-500">
            Each member can be scanned once per event. Allow camera access to continue.
          </p>
        </section>

        <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <h2 className="text-lg font-bold">Special events</h2>
          {loading ? (
            <p className="mt-3 text-sm text-slate-500">Loading events…</p>
          ) : events.length ? (
            <ul className="mt-3 divide-y divide-slate-100">
              {events.map((event) => (
                <li key={event._id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <div>
                    <p className="font-semibold">{event.name}</p>
                    <p className="text-xs text-slate-500">{event.category} · {new Date(event.createdAt).toLocaleString()}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedEventId(event._id)}
                      disabled={scannerState !== 'idle'}
                      className="min-h-10 rounded-lg border border-emerald-200 px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                    >
                      Select
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${event.name}`}
                      onClick={() => setPendingDeleteEvent(event)}
                      disabled={scannerState !== 'idle' || deletingEventId === event._id}
                      className="min-h-10 rounded-lg border border-red-200 px-3 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      {deletingEventId === event._id ? 'Deleting…' : 'Delete'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-slate-500">Create an event to enable event attendance scanning.</p>
          )}
          <PaginationControls
            page={eventPage}
            totalPages={eventTotalPages}
            onPageChange={(page) => loadEvents(page).catch((loadError) => setError(getErrorMessage(loadError)))}
            label="Special event pages"
          />
        </section>

        {selectedEvent && (
          <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">{selectedEvent.name} attendees</h2>
                <p className="text-sm text-slate-500">{attendeeTotal} checked in</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => generateReport('csv')}
                  disabled={reportLoading}
                  className="min-h-10 rounded-lg border border-emerald-200 px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:cursor-wait disabled:opacity-50"
                >
                  {reportLoading ? 'Preparing report…' : 'Preview CSV report'}
                </button>
                <button
                  type="button"
                  onClick={() => generateReport('pdf')}
                  disabled={reportLoading}
                  className="min-h-10 rounded-lg border border-emerald-200 px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:cursor-wait disabled:opacity-50"
                >
                  {reportLoading ? 'Preparing report…' : 'Preview PDF report'}
                </button>
              </div>
            </div>
            {attendeesLoading ? (
              <p role="status" className="mt-3 text-sm text-slate-500">Loading attendees…</p>
            ) : attendees.length ? (
              <ul className="mt-3 divide-y divide-slate-100">
                {attendees.map((attendee) => (
                  <li key={attendee._id} className="flex flex-wrap justify-between gap-2 py-3">
                    <span className="font-semibold text-slate-800">{attendee.user?.displayName || 'Former member'}</span>
                    <span className="text-xs text-slate-500">
                      {new Date(attendee.scannedAt).toLocaleString()}
                      {attendee.scannedBy?.displayName ? ` · scanned by ${attendee.scannedBy.displayName}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-slate-500">No attendees have been scanned for this event yet.</p>
            )}
            <PaginationControls
              page={attendeePage}
              totalPages={attendeeTotalPages}
              onPageChange={setAttendeePage}
              label="Attendee pages"
            />
        </section>
        )}
        <FilePreviewModal
          open={Boolean(filePreview)}
          onClose={() => setFilePreview(null)}
          title={filePreview?.title || ''}
          filename={filePreview?.filename || ''}
          format={filePreview?.format}
          rows={filePreview?.rows || []}
          metadata={filePreview?.metadata}
          onDownload={() => setStatus(`${filePreview?.eventName || 'Custom event'} attendance report downloaded.`)}
        />
        <ConfirmationModal
        open={Boolean(pendingDeleteEvent)}
        title="Delete custom event?"
        message={`Delete ${pendingDeleteEvent?.name || 'this event'}? It will be removed from active events and scanning, but its attendance records will be retained.`}
        confirmText="Delete event"
        cancelText="Keep event"
        onConfirm={deleteEvent}
        onCancel={() => {
          if (!deletingEventRef.current) setPendingDeleteEvent(null);
        }}
        />
      </div>
    </main>
  );
}
