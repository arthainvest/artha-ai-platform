export interface LocalDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dayOfWeek: number;
  minuteOfDay: number;
  dateKey: string;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getLocalDateParts(
  utcDate: Date,
  timezone: string
): LocalDateParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(utcDate);
  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "";

  const year = Number(get("year"));
  const month = Number(get("month"));
  const day = Number(get("day"));
  const rawHour = Number(get("hour"));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(get("minute"));
  const dayOfWeek = WEEKDAY_MAP[get("weekday")] ?? 0;

  const dateKey = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  return {
    year,
    month,
    day,
    hour,
    minute,
    dayOfWeek,
    minuteOfDay: hour * 60 + minute,
    dateKey,
  };
}

/**
 * Converts a local wall-clock (YYYY-MM-DD, minuteOfDay) in an IANA timezone
 * into an exact UTC Date. Returns null if the local time does not exist
 * (e.g., skipped during a DST spring-forward gap).
 */
export function localDateMinuteToUtc(
  dateKey: string,
  minuteOfDay: number,
  timezone: string
): Date | null {
  const [yStr, mStr, dStr] = dateKey.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;

  // Initial UTC guess
  const utcGuessMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let candidate = new Date(utcGuessMs);

  // Iterative fixed-point offset adjustment (converges in <= 2 steps)
  for (let i = 0; i < 3; i++) {
    const observed = getLocalDateParts(candidate, timezone);
    const observedUtcMs = Date.UTC(
      observed.year,
      observed.month - 1,
      observed.day,
      observed.hour,
      observed.minute,
      0,
      0
    );
    const diffMs = utcGuessMs - observedUtcMs;
    if (diffMs === 0) {
      break;
    }
    candidate = new Date(candidate.getTime() + diffMs);
  }

  // Verify round-trip matches exact requested local wall-clock (rejects DST gaps)
  const verified = getLocalDateParts(candidate, timezone);
  if (
    verified.dateKey !== dateKey ||
    verified.minuteOfDay !== minuteOfDay
  ) {
    return null;
  }

  return candidate;
}

export function enumerateDateKeys(fromDate: string, toDate: string): string[] {
  const [fy, fm, fd] = fromDate.split("-").map(Number);
  const [ty, tm, td] = toDate.split("-").map(Number);
  const start = Date.UTC(fy!, fm! - 1, fd!);
  const end = Date.UTC(ty!, tm! - 1, td!);
  const result: string[] = [];
  const maxDays = 60;
  for (
    let ms = start, count = 0;
    ms <= end && count < maxDays;
    ms += 86_400_000, count++
  ) {
    const d = new Date(ms);
    result.push(
      `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`
    );
  }
  return result;
}

