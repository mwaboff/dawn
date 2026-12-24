/**
 * Reads a time from the server, which leaves out its time zone.
 *
 * Production runs in UTC. A server on a developer's computer writes local time instead, so its times
 * are off by the hours to UTC.
 */
export function readServerTime(time: string): Date {
  const hasZone = /(Z|[+-]\d{2}:\d{2})$/.test(time);
  return new Date(hasZone ? time : `${time}Z`);
}
