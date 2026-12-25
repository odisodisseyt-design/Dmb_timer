package com.example.domain

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.abs

object DateUtils {
    private val ruLocale = Locale.forLanguageTag("ru-RU")

    fun startOfLocalDay(epochMillis: Long): Long {
        val cal = Calendar.getInstance()
        cal.timeInMillis = epochMillis
        cal.set(Calendar.HOUR_OF_DAY, 0)
        cal.set(Calendar.MINUTE, 0)
        cal.set(Calendar.SECOND, 0)
        cal.set(Calendar.MILLISECOND, 0)
        return cal.timeInMillis
    }

    fun addDaysLocal(epochMillis: Long, days: Int): Long {
        val cal = Calendar.getInstance()
        cal.timeInMillis = startOfLocalDay(epochMillis)
        cal.add(Calendar.DAY_OF_YEAR, days)
        return cal.timeInMillis
    }

    fun localDayToUtcPickerMillis(localMillis: Long): Long {
        val local = Calendar.getInstance().apply { timeInMillis = localMillis }
        return Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
            clear()
            set(
                local.get(Calendar.YEAR),
                local.get(Calendar.MONTH),
                local.get(Calendar.DAY_OF_MONTH),
            )
        }.timeInMillis
    }

    fun utcPickerMillisToLocalDay(utcMillis: Long): Long {
        val utc = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
            timeInMillis = utcMillis
        }
        return Calendar.getInstance().apply {
            clear()
            set(
                utc.get(Calendar.YEAR),
                utc.get(Calendar.MONTH),
                utc.get(Calendar.DAY_OF_MONTH),
                0,
                0,
                0,
            )
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
    }

    fun createLocalDate(year: Int, monthZeroBased: Int, dayOfMonth: Int): Long {
        return Calendar.getInstance().apply {
            clear()
            set(year, monthZeroBased, dayOfMonth, 0, 0, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
    }

    fun formatShortDate(epochMillis: Long): String {
        val fmt = SimpleDateFormat("dd.MM.yyyy", ruLocale)
        return fmt.format(Date(epochMillis))
    }

    fun formatLongDate(epochMillis: Long): String {
        val fmt = SimpleDateFormat("d MMMM yyyy", ruLocale)
        return fmt.format(Date(epochMillis))
    }

    fun formatDayMonth(epochMillis: Long): String {
        val fmt = SimpleDateFormat("d MMM", ruLocale)
        return fmt.format(Date(epochMillis)).replace(".", "")
    }

    fun draftSeasonLabel(epochMillis: Long): String {
        val cal = Calendar.getInstance().apply { timeInMillis = epochMillis }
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
     * Возвращает ближайший прошедший приказ об увольнении (27 марта или 27 сентября),
     * попадающий в диапазон [startMillis, endMillis], либо null, если ни один приказ не попадает внутрь службы.
     */
    fun findOrderDateOrNull(startMillis: Long, endMillis: Long): Long? {
        val startDay = startOfLocalDay(startMillis)
        val endDay = startOfLocalDay(endMillis)
        if (endDay <= startDay) return null

        val endCal = Calendar.getInstance().apply { timeInMillis = endDay }
        val endYear = endCal.get(Calendar.YEAR)
        val candidates = listOf(
            createLocalDate(endYear - 1, Calendar.MARCH, 27),
            createLocalDate(endYear - 1, Calendar.SEPTEMBER, 27),
            createLocalDate(endYear, Calendar.MARCH, 27),
            createLocalDate(endYear, Calendar.SEPTEMBER, 27),
        ).sorted()

        return candidates.lastOrNull { it in startDay..endDay }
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
        return Math.round(diff.toDouble() / 86_400_000.0)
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
