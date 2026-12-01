function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

function filenamePart(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'custom-event';
}

export function createCustomEventReport(event, attendees, total = attendees.length) {
  const eventName = event.name || 'Custom event';
  const eventDate = formatDate(event.createdAt);
  const rows = [
    ['Event', 'Category', 'Created at', 'Total check-ins', 'Member', 'Email', 'Checked in at', 'Scanned by'],
    ...(attendees.length
      ? attendees.map((attendee) => [
        eventName,
        event.category || '',
        eventDate,
        total,
        attendee.user?.displayName || 'Former member',
        attendee.user?.email || '',
        formatDate(attendee.scannedAt),
        attendee.scannedBy?.displayName || '',
      ])
      : [[eventName, event.category || '', eventDate, total, '', '', '', '']]),
  ];
  const eventId = String(event._id || '').replace(/[^a-z0-9]/gi, '').slice(-8);

  return {
    eventName,
    filenameBase: `tlbc-custom-event-${filenamePart(eventName)}${eventId ? `-${eventId}` : ''}-attendance`,
    title: 'Custom event attendance',
    rows,
    metadata: {
      summary: [
        { label: 'Category', value: event.category || 'Custom event' },
        { label: 'Created at', value: eventDate },
        { label: 'Total check-ins', value: total },
      ],
    },
  };
}
