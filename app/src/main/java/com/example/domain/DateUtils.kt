package com.example.domain

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.abs

object DateUtils {
    private val ruLocale = Locale.forLanguageTag("ru-RU")
    private const val DAY_MS = 86_400_000.0

    private val threadCalendar = object : ThreadLocal<Calendar>() {
        override fun initialValue(): Calendar = Calendar.getInstance()
    }
    private val shortDateFmt = object : ThreadLocal<SimpleDateFormat>() {
        override fun initialValue(): SimpleDateFormat = SimpleDateFormat("dd.MM.yyyy", ruLocale)
    }
    private val longDateFmt = object : ThreadLocal<SimpleDateFormat>() {
        override fun initialValue(): SimpleDateFormat = SimpleDateFormat("d MMMM yyyy", ruLocale)
    }
    private val dayMonthFmt = object : ThreadLocal<SimpleDateFormat>() {
        override fun initialValue(): SimpleDateFormat = SimpleDateFormat("d MMM", ruLocale)
    }

    private fun localCalendar(): Calendar {
        val cal = threadCalendar.get() ?: Calendar.getInstance().also { threadCalendar.set(it) }
        val tz = TimeZone.getDefault()
        if (cal.timeZone.id != tz.id) {
            cal.timeZone = tz
        }
        return cal
    }

    private fun syncedFormat(holder: ThreadLocal<SimpleDateFormat>, pattern: String): SimpleDateFormat {
        val fmt = holder.get() ?: SimpleDateFormat(pattern, ruLocale).also { holder.set(it) }
        val tz = TimeZone.getDefault()
        if (fmt.timeZone.id != tz.id) {
            fmt.timeZone = tz
        }
        return fmt
    }

    fun startOfLocalDay(epochMillis: Long): Long {
        val cal = localCalendar()
        cal.timeInMillis = epochMillis
        cal.set(Calendar.HOUR_OF_DAY, 0)
        cal.set(Calendar.MINUTE, 0)
        cal.set(Calendar.SECOND, 0)
        cal.set(Calendar.MILLISECOND, 0)
        return cal.timeInMillis
    }

    fun addDaysLocal(epochMillis: Long, days: Int): Long {
        val cal = localCalendar()
        cal.timeInMillis = startOfLocalDay(epochMillis)
        cal.add(Calendar.DAY_OF_YEAR, days)
        return cal.timeInMillis
    }

    fun localDayToUtcPickerMillis(localMillis: Long): Long {
        val local = localCalendar().apply { timeInMillis = localMillis }
        val year = local.get(Calendar.YEAR)
        val month = local.get(Calendar.MONTH)
        val day = local.get(Calendar.DAY_OF_MONTH)
        return Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
            clear()
            set(year, month, day)
        }.timeInMillis
    }

    fun utcPickerMillisToLocalDay(utcMillis: Long): Long {
        val utc = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
            timeInMillis = utcMillis
        }
        val year = utc.get(Calendar.YEAR)
        val month = utc.get(Calendar.MONTH)
        val day = utc.get(Calendar.DAY_OF_MONTH)
        return localCalendar().apply {
            clear()
            set(year, month, day, 0, 0, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
    }

    fun createLocalDate(year: Int, monthZeroBased: Int, dayOfMonth: Int): Long {
        return localCalendar().apply {
            clear()
            set(year, monthZeroBased, dayOfMonth, 0, 0, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
    }

    fun formatShortDate(epochMillis: Long): String {
        return syncedFormat(shortDateFmt, "dd.MM.yyyy").format(Date(epochMillis))
    }

    fun formatLongDate(epochMillis: Long): String {
        return syncedFormat(longDateFmt, "d MMMM yyyy").format(Date(epochMillis))
    }

    fun formatDayMonth(epochMillis: Long): String {
        return syncedFormat(dayMonthFmt, "d MMM").format(Date(epochMillis)).replace(".", "")
    }

    fun draftSeasonLabel(epochMillis: Long): String {
        val cal = localCalendar().apply { timeInMillis = epochMillis }
        val month = cal.get(Calendar.MONTH)
        val year = cal.get(Calendar.YEAR)
        return when (month) {
            Calendar.JANUARY, Calendar.FEBRUARY -> "ОСЕНЬ ${year - 1}"
            Calendar.MARCH, Calendar.APRIL, Calendar.MAY,
            Calendar.JUNE, Calendar.JULY, Calendar.AUGUST -> "ВЕСНА $year"
            else -> "ОСЕНЬ $year"
        }
    }

    /**
     * Возвращает ближайший приказ об увольнении (27 марта или 27 сентября),
     * строго попадающий внутрь срока службы (startMillis, endMillis), либо null.
     */
    fun findOrderDateOrNull(startMillis: Long, endMillis: Long): Long? {
        val startDay = startOfLocalDay(startMillis)
        val endDay = startOfLocalDay(endMillis)
        if (endDay <= startDay) return null

        val endCal = localCalendar().apply { timeInMillis = endDay }
        val endYear = endCal.get(Calendar.YEAR)
        val candidates = longArrayOf(
            createLocalDate(endYear - 1, Calendar.MARCH, 27),
            createLocalDate(endYear - 1, Calendar.SEPTEMBER, 27),
            createLocalDate(endYear, Calendar.MARCH, 27),
            createLocalDate(endYear, Calendar.SEPTEMBER, 27),
        )

        var best: Long? = null
        for (candidate in candidates) {
            if (candidate > startDay && candidate < endDay && (best == null || candidate > best)) {
                best = candidate
            }
        }
        return best
    }

    fun findOrderDate(startMillis: Long, endMillis: Long): Long {
        val startDay = startOfLocalDay(startMillis)
        val endDay = startOfLocalDay(endMillis)
        return findOrderDateOrNull(startDay, endDay) ?: endDay
    }

    fun daysBetween(fromMillis: Long, toMillis: Long): Long {
        val a = startOfLocalDay(fromMillis)
        val b = startOfLocalDay(toMillis)
        val diff = b - a
        return Math.round(diff.toDouble() / DAY_MS)
    }

    fun pluralRu(value: Long, one: String, few: String, many: String): String {
        val n = abs(value) % 100
        val n1 = n % 10
        return when {
            n in 11..19 -> many
            n1 == 1L -> one
            n1 in 2..4 -> few
            else -> many
        }
    }

    fun defaultStartMillis(nowMillis: Long = System.currentTimeMillis()): Long {
        return addDaysLocal(nowMillis, -187)
    }

    fun defaultEndMillis(nowMillis: Long = System.currentTimeMillis()): Long {
        return addDaysLocal(nowMillis, 178)
    }
}
