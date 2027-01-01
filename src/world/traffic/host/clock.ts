/** Timetable clock: env.timeOfDay * 3600, plus seconds since start or the last time jump while env time is frozen. */
export class TimetableClock {
  private hour = NaN;
  private base = 0;
  read(hour: number, timeScale: number, now: number): number {
    if (Number.isNaN(this.hour) || Math.abs(hour - this.hour) > 0.01 || timeScale) this.base = now;
    this.hour = hour;
    return (((hour * 3600 + (timeScale ? 0 : now - this.base)) % 86400) + 86400) % 86400;
  }
}
