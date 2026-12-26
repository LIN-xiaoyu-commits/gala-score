const shanghaiFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

/** Format an ISO timestamp as `YYYY-MM-DD HH:mm:ss` in Asia/Shanghai. */
export function formatShanghai(iso) {
  return shanghaiFormatter.format(new Date(iso));
}

/** Compact timestamp for download filenames, e.g. 20261226-2045. */
export function fileStamp(date = new Date()) {
  return formatShanghai(date.toISOString()).slice(0, 16).replace(/[-:]/g, '').replace(' ', '-');
}
