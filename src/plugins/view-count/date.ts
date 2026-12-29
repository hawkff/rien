/** The upload day on the site, not midnight converted to the listener's zone. */
export const uploadDate = (locale?: string) => {
  const exact = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeZone: 'UTC',
  });
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  return (value: string, mode: 'relative' | 'exact', now = new Date()) => {
    const day = value.slice(0, 10);
    const date = new Date(day);
    if (
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== day
    )
      return '';
    if (mode === 'exact' || date > now) return exact.format(date);

    const months =
      (now.getUTCFullYear() - date.getUTCFullYear()) * 12 +
      now.getUTCMonth() -
      date.getUTCMonth() -
      Number(now.getUTCDate() < date.getUTCDate());
    if (months >= 12) return relative.format(-Math.floor(months / 12), 'year');
    if (months) return relative.format(-months, 'month');
    const days = Math.floor((now.getTime() - date.getTime()) / 86_400_000);
    return relative.format(-days, 'day');
  };
};
