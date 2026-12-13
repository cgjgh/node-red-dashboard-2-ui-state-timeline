/**
 * Extract calendar and clock parts for a Date in the requested timezone.
 * @param {Date} date - Valid Date instance.
 * @param {string} [timeZone='browser'] - 'browser', 'UTC', or an IANA time zone name.
 * @returns {{ year: number, month: number, day: number, hours24: number, minutes: number, seconds: number, milliseconds: number }}
 */
export function getDateParts (date, timeZone = 'browser') {
    const milliseconds = date.getMilliseconds()
    if (!timeZone || timeZone === 'browser') {
        return {
            year: date.getFullYear(),
            month: date.getMonth() + 1,
            day: date.getDate(),
            hours24: date.getHours(),
            minutes: date.getMinutes(),
            seconds: date.getSeconds(),
            milliseconds
        }
    }

    try {
        const formatter = new Intl.DateTimeFormat('en-US', {
            timeZone,
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: 'numeric',
            minute: 'numeric',
            second: 'numeric',
            hourCycle: 'h23'
        })
        const parts = formatter.formatToParts(date)
        const map = {}
        for (const part of parts) {
            if (part.type !== 'literal') {
                map[part.type] = Number(part.value)
            }
        }
        return {
            year: map.year,
            month: map.month,
            day: map.day,
            hours24: map.hour % 24,
            minutes: map.minute,
            seconds: map.second,
            milliseconds
        }
    } catch (err) {
        console.warn(`Invalid time zone '${timeZone}', falling back to browser local time:`, err)
        return {
            year: date.getFullYear(),
            month: date.getMonth() + 1,
            day: date.getDate(),
            hours24: date.getHours(),
            minutes: date.getMinutes(),
            seconds: date.getSeconds(),
            milliseconds
        }
    }
}

/**
 * Format a Date/time value using the provided format string and time zone.
 * Supports YYYY, YY, MM, M, DD, D, HH, H, hh, h, mm, m, ss, s, SSS, a, A, and [literal].
 * @param {Date|string|number} input - The date/time to format.
 * @param {string} [formatOverride='HH:mm'] - The format string to use.
 * @param {string} [timeZone='browser'] - 'browser', 'UTC', or an IANA time zone name.
 * @returns {string}
 */
export function formatTime (input, formatOverride = 'HH:mm', timeZone = 'browser') {
    let time
    if (input instanceof Date) {
        time = input
    } else if (typeof input === 'string' || typeof input === 'number') {
        time = new Date(input)
    } else {
        console.warn('Unsupported input type for formatTime:', input)
        return 'Invalid Time'
    }

    if (!(time instanceof Date) || isNaN(time.getTime())) {
        console.warn('Invalid date passed to formatTime:', input)
        return 'Invalid Time'
    }

    const format = formatOverride || 'HH:mm'
    const {
        year,
        month,
        day,
        hours24,
        minutes,
        seconds,
        milliseconds
    } = getDateParts(time, timeZone)

    const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12
    const ampm = hours24 < 12 ? 'am' : 'pm'
    const AMPM = ampm.toUpperCase()
    const yearShort = String(year).slice(-2)

    const tokens = {
        YYYY: String(year),
        YY: yearShort,
        MM: String(month).padStart(2, '0'),
        M: String(month),
        DD: String(day).padStart(2, '0'),
        D: String(day),
        HH: String(hours24).padStart(2, '0'),
        H: String(hours24),
        hh: String(hours12).padStart(2, '0'),
        h: String(hours12),
        mm: String(minutes).padStart(2, '0'),
        m: String(minutes),
        ss: String(seconds).padStart(2, '0'),
        s: String(seconds),
        SSS: String(milliseconds).padStart(3, '0'),
        A: AMPM,
        a: ampm
    }

    return format.replace(/\[([^\]]*)\]|YYYY|YY|MM|M|DD|D|HH|H|hh|h|mm|m|ss|s|SSS|A|a/g, (match, escaped) => {
        if (escaped !== undefined) {
            return escaped
        }
        return tokens[match]
    })
}

/**
 * Format the duration between two timestamps with seconds/sub-second precision.
 * @param {Date|string|number} startInput - Start timestamp.
 * @param {Date|string|number} endInput - End timestamp.
 * @returns {string}
 */
export function formatDuration (startInput, endInput) {
    const startMs = new Date(startInput).getTime()
    const endMs = new Date(endInput).getTime()
    const rawDiff = endMs - startMs
    if (isNaN(rawDiff)) {
        return '0 seconds'
    }

    const diffMs = Math.max(0, rawDiff)
    if (diffMs === 0) {
        return '0 seconds'
    }
    if (diffMs < 1000) {
        return `${Math.round(diffMs)} ms`
    }

    const totalSeconds = Math.round(diffMs / 1000)
    const days = Math.floor(totalSeconds / 86400)
    const hours = Math.floor((totalSeconds % 86400) / 3600)
    const minutes = Math.floor((totalSeconds % 3600) / 60)
    const seconds = totalSeconds % 60

    const parts = []
    if (days > 0) {
        parts.push(`${days} day${days !== 1 ? 's' : ''}`)
    }
    if (hours > 0) {
        parts.push(`${hours} hour${hours !== 1 ? 's' : ''}`)
    }
    if (minutes > 0) {
        parts.push(`${minutes} minute${minutes !== 1 ? 's' : ''}`)
    }
    if (seconds > 0) {
        parts.push(`${seconds} second${seconds !== 1 ? 's' : ''}`)
    }

    return parts.length > 0 ? parts.join(' ') : '0 seconds'
}
