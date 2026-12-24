package com.example.domain

import com.example.data.DmbEventEntity
import com.example.data.DmbSettings
import java.util.Locale
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.max

enum class ServiceStatus {
    BEFORE_SERVICE,
    IN_SERVICE,
    COMPLETED,
}

enum class MilestoneKind {
    CALL_UP,
    OATH,
    HUNDRED_PASSED,
    EQUATOR,
    HUNDRED_TO_ORDER,
    ORDER,
    FIFTY_LEFT,
    SPACE_TEN,
    DMB,
    CUSTOM,
}

data class MilestoneItem(
    val id: String,
    val title: String,
    val subtitle: String,
    val dateMillis: Long,
    val daysFromNow: Long,
    val isPassed: Boolean,
    val isToday: Boolean,
    val isCustom: Boolean,
    val kind: MilestoneKind,
    val customEvent: DmbEventEntity? = null,
)

data class DmbSnapshot(
    val status: ServiceStatus,
    val totalDays: Long,
    val passedDays: Long,
    val remainingDays: Long,
    val progressFraction: Float,
    val progressPercentFormatted: String,
    val displayDays: Long,
    val displayHours: Long,
    val displayMinutes: Long,
    val displaySeconds: Long,
    val remainingWeeks: Long,
    val remainingMonths: Double,
    val remainingBanyas: Long,
    val remainingSleeps: Long,
    val remainingMeals: Long,
    val passedHoursTotal: Long,
    val orderProgressFraction: Float,
    val dayProgressFraction: Float,
    val dayHoursLeft: Long,
    val dayMinutesLeft: Long,
    val clockSecond: Int,
    val draftSeasonLabel: String,
    val quoteOfDay: ArmyQuote,
    val shareText: String,
)

data class ArmyQuote(
    val text: String,
    val tag: String,
)

object DmbCalculator {
    private const val MILLIS_PER_SECOND = 1000L
    private const val MILLIS_PER_MINUTE = 60L * MILLIS_PER_SECOND
    private const val MILLIS_PER_HOUR = 60L * MILLIS_PER_MINUTE
    private const val MILLIS_PER_DAY = 24L * MILLIS_PER_HOUR

    @Volatile
    private var remoteQuotes: List<ArmyQuote> = emptyList()

    fun setRemoteQuotes(quotesList: List<ArmyQuote>) {
        remoteQuotes = quotesList.filter { it.text.isNotBlank() }
    }

    private val quotes = listOf(
        ArmyQuote(
            text = "Дембель неизбежен, как рассвет — каждый пройденный день приближает дорогу домой.",
            tag = "НАСТРОЙ ДНЯ",
        ),
        ArmyQuote(
            text = "Спокойствие, выдержка и чувство юмора — главный комплект снаряжения на весь год.",
            tag = "ПРАВИЛО СЛУЖБЫ",
        ),
        ArmyQuote(
            text = "Время идёт не медленно — оно просто учит ценить простые вещи и людей рядом.",
            tag = "РАЗМЫШЛЕНИЕ",
        ),
        ArmyQuote(
            text = "Каждая баня — минус неделя. Каждое утро — шаг ближе к гражданке.",
            tag = "ТРАДИЦИЯ",
        ),
        ArmyQuote(
            text = "Надёжное плечо товарища и письмо из дома делают любую смену короче.",
            tag = "БРАТСТВО",
        ),
        ArmyQuote(
            text = "Считай не то, сколько осталось, а сколько уже пройдено достойно.",
            tag = "МОТИВАЦИЯ",
        ),
        ArmyQuote(
            text = "За любым нарядом наступает увольнение, а за последней проверкой — поезд домой.",
            tag = "НАСТРОЙ ДНЯ",
        ),
    )

    fun calculate(settings: DmbSettings, nowMillis: Long): DmbSnapshot {
        val startMillis = DateUtils.startOfLocalDay(settings.startDateMillis)
        val endMillis = DateUtils.startOfLocalDay(settings.endDateMillis)
            .coerceAtLeast(startMillis + MILLIS_PER_DAY)
        val totalMillis = max(endMillis - startMillis, MILLIS_PER_DAY)
        val totalDays = max(DateUtils.daysBetween(startMillis, endMillis), 1L)

        val status = when {
            nowMillis < startMillis -> ServiceStatus.BEFORE_SERVICE
            nowMillis >= endMillis -> ServiceStatus.COMPLETED
            else -> ServiceStatus.IN_SERVICE
        }

        val elapsedMillis = (nowMillis - startMillis).coerceIn(0L, totalMillis)
        val remainingMillis = when (status) {
            ServiceStatus.BEFORE_SERVICE -> endMillis - nowMillis
            ServiceStatus.IN_SERVICE -> (endMillis - nowMillis).coerceAtLeast(0L)
            ServiceStatus.COMPLETED -> nowMillis - endMillis
        }

        val progress = when (status) {
            ServiceStatus.BEFORE_SERVICE -> 0f
            ServiceStatus.IN_SERVICE -> (elapsedMillis.toDouble() / totalMillis.toDouble())
                .toFloat()
                .coerceIn(0f, 1f)
            ServiceStatus.COMPLETED -> 1f
        }

        val orderMillis = DateUtils.findOrderDate(startMillis, endMillis)
        val orderProgress = ((orderMillis - startMillis).toDouble() / totalMillis.toDouble())
            .toFloat()
            .coerceIn(0.05f, 0.96f)

        val todayStart = DateUtils.startOfLocalDay(nowMillis)
        val dayElapsed = (nowMillis - todayStart).coerceIn(0L, MILLIS_PER_DAY)
        val dayFraction = (dayElapsed.toDouble() / MILLIS_PER_DAY.toDouble()).toFloat().coerceIn(0f, 1f)
        val dayRemaining = (MILLIS_PER_DAY - dayElapsed).coerceAtLeast(0L)
        val dayHoursLeft = dayRemaining / MILLIS_PER_HOUR
        val dayMinutesLeft = (dayRemaining % MILLIS_PER_HOUR) / MILLIS_PER_MINUTE
        val clockSecond = ((nowMillis / MILLIS_PER_SECOND) % 60L).toInt()

        val displayDays = remainingMillis / MILLIS_PER_DAY
        val displayHours = (remainingMillis % MILLIS_PER_DAY) / MILLIS_PER_HOUR
        val displayMinutes = (remainingMillis % MILLIS_PER_HOUR) / MILLIS_PER_MINUTE
        val displaySeconds = (remainingMillis % MILLIS_PER_MINUTE) / MILLIS_PER_SECOND

        val passedDays = when (status) {
            ServiceStatus.BEFORE_SERVICE -> 0L
            ServiceStatus.IN_SERVICE -> elapsedMillis / MILLIS_PER_DAY
            ServiceStatus.COMPLETED -> totalDays
        }

        val remainingDaysExact = when (status) {
            ServiceStatus.BEFORE_SERVICE -> ceil((endMillis - nowMillis).toDouble() / MILLIS_PER_DAY).toLong()
            ServiceStatus.IN_SERVICE -> ceil(remainingMillis.toDouble() / MILLIS_PER_DAY).toLong()
            ServiceStatus.COMPLETED -> 0L
        }

        val remainingWeeks = if (status == ServiceStatus.COMPLETED) 0L else max(0L, (remainingDaysExact + 6) / 7)
        val remainingMonths = if (status == ServiceStatus.COMPLETED) 0.0 else remainingDaysExact / 30.4375
        val remainingBanyas = if (status == ServiceStatus.COMPLETED) 0L else remainingWeeks
        val remainingSleeps = if (status == ServiceStatus.COMPLETED) 0L else remainingDaysExact
        val remainingMeals = if (status == ServiceStatus.COMPLETED) 0L else remainingDaysExact * 3L

        val percentStr = String.format(Locale.US, "%.2f%%", progress * 100f)
        val activeQuotes = remoteQuotes.ifEmpty { quotes }
        val dayOfYearIndex = abs((nowMillis / MILLIS_PER_DAY).toInt()) % activeQuotes.size
        val quote = activeQuotes[dayOfYearIndex]
        val draftLabel = DateUtils.draftSeasonLabel(startMillis)

        val shareText = buildShareText(
            settings = settings,
            status = status,
            days = displayDays,
            hours = displayHours,
            minutes = displayMinutes,
            passedDays = passedDays,
            totalDays = totalDays,
            percent = percentStr,
            endMillis = endMillis,
        )

        return DmbSnapshot(
            status = status,
            totalDays = totalDays,
            passedDays = passedDays,
            remainingDays = remainingDaysExact,
            progressFraction = progress,
            progressPercentFormatted = percentStr,
            displayDays = displayDays,
            displayHours = displayHours,
            displayMinutes = displayMinutes,
            displaySeconds = displaySeconds,
            remainingWeeks = remainingWeeks,
            remainingMonths = remainingMonths,
            remainingBanyas = remainingBanyas,
            remainingSleeps = remainingSleeps,
            remainingMeals = remainingMeals,
            passedHoursTotal = elapsedMillis / MILLIS_PER_HOUR,
            orderProgressFraction = orderProgress,
            dayProgressFraction = dayFraction,
            dayHoursLeft = dayHoursLeft,
            dayMinutesLeft = dayMinutesLeft,
            clockSecond = clockSecond,
            draftSeasonLabel = draftLabel,
            quoteOfDay = quote,
            shareText = shareText,
        )
    }

    fun buildMilestones(
        settings: DmbSettings,
        customEvents: List<DmbEventEntity>,
        nowMillis: Long,
    ): List<MilestoneItem> {
        val start = DateUtils.startOfLocalDay(settings.startDateMillis)
        val end = DateUtils.startOfLocalDay(settings.endDateMillis)
            .coerceAtLeast(start + MILLIS_PER_DAY)
        val totalDays = max(DateUtils.daysBetween(start, end), 1L).toInt()
        val today = DateUtils.startOfLocalDay(nowMillis)

        val orderDate = DateUtils.findOrderDate(start, end)
        val autoItems = mutableListOf<MilestoneItem>()

        fun addAuto(
            id: String,
            title: String,
            subtitle: String,
            dateMillis: Long,
            kind: MilestoneKind,
        ) {
            val dayMillis = DateUtils.startOfLocalDay(dateMillis)
            val diff = DateUtils.daysBetween(today, dayMillis)
            autoItems.add(
                MilestoneItem(
                    id = id,
                    title = title,
                    subtitle = subtitle,
                    dateMillis = dayMillis,
                    daysFromNow = diff,
                    isPassed = diff < 0,
                    isToday = diff == 0L,
                    isCustom = false,
                    kind = kind,
                )
            )
        }

        addAuto(
            id = "auto_call_up",
            title = "День призыва",
            subtitle = "Начало службы · ${DateUtils.draftSeasonLabel(start)}",
            dateMillis = start,
            kind = MilestoneKind.CALL_UP,
        )

        if (totalDays > 45) {
            addAuto(
                id = "auto_oath",
                title = "Военная присяга",
                subtitle = "Ориентировочно через 30 дней после призыва",
                dateMillis = DateUtils.addDaysLocal(start, settings.oathDayOffset),
                kind = MilestoneKind.OATH,
            )
        }

        if (totalDays > 120) {
            addAuto(
                id = "auto_100_passed",
                title = "Соточка (100 дней)",
                subtitle = "Первые сто дней службы позади",
                dateMillis = DateUtils.addDaysLocal(start, 100),
                kind = MilestoneKind.HUNDRED_PASSED,
            )
        }

        if (totalDays > 20) {
            val half = totalDays / 2
            addAuto(
                id = "auto_equator",
                title = "Экватор — 50%",
                subtitle = "Ровно половина пути до дома",
                dateMillis = DateUtils.addDaysLocal(start, half),
                kind = MilestoneKind.EQUATOR,
            )
        }

        val hundredToOrder = DateUtils.addDaysLocal(orderDate, -100)
        if (hundredToOrder in (start + MILLIS_PER_DAY)..(end - MILLIS_PER_DAY)) {
            addAuto(
                id = "auto_100_to_order",
                title = "Стодневка до приказа",
                subtitle = "Традиционный отсчёт до приказа об увольнении",
                dateMillis = hundredToOrder,
                kind = MilestoneKind.HUNDRED_TO_ORDER,
            )
        }

        if (orderDate in (start + MILLIS_PER_DAY)..(end - MILLIS_PER_DAY)) {
            addAuto(
                id = "auto_order",
                title = "Приказ министра обороны",
                subtitle = "Официальный старт финишной прямой",
                dateMillis = orderDate,
                kind = MilestoneKind.ORDER,
            )
        }

        if (totalDays > 70) {
            addAuto(
                id = "auto_50_left",
                title = "Полтинник до дома",
                subtitle = "Осталось 50 дней до увольнения",
                dateMillis = DateUtils.addDaysLocal(end, -50),
                kind = MilestoneKind.FIFTY_LEFT,
            )
        }

        if (totalDays > 20) {
            addAuto(
                id = "auto_space",
                title = "Космос — 10 дней",
                subtitle = "Обратный отсчёт перед поездом домой",
                dateMillis = DateUtils.addDaysLocal(end, -10),
                kind = MilestoneKind.SPACE_TEN,
            )
        }

        addAuto(
            id = "auto_dmb",
            title = "ДМБ — Домой!",
            subtitle = "Увольнение в запас",
            dateMillis = end,
            kind = MilestoneKind.DMB,
        )

        val customItems = customEvents.map { entity ->
            val dayMillis = DateUtils.startOfLocalDay(entity.dateMillis)
            val diff = DateUtils.daysBetween(today, dayMillis)
            MilestoneItem(
                id = "custom_${entity.id}",
                title = entity.title,
                subtitle = entity.description.ifBlank { categoryLabelRu(entity.category) },
                dateMillis = dayMillis,
                daysFromNow = diff,
                isPassed = diff < 0,
                isToday = diff == 0L,
                isCustom = true,
                kind = MilestoneKind.CUSTOM,
                customEvent = entity,
            )
        }

        return (autoItems + customItems).sortedWith(compareBy({ it.dateMillis }, { !it.isCustom }))
    }

    fun categoryLabelRu(category: String): String = when (category) {
        "MEETING" -> "Встреча"
        "LEAVE" -> "Увольнение / Отпуск"
        "SERVICE" -> "Служба"
        else -> "Личная дата"
    }

    private fun buildShareText(
        settings: DmbSettings,
        status: ServiceStatus,
        days: Long,
        hours: Long,
        minutes: Long,
        passedDays: Long,
        totalDays: Long,
        percent: String,
        endMillis: Long,
    ): String {
        val header = buildString {
            append("ДМБ Таймер")
            if (settings.soldierName.isNotBlank()) {
                append(" · ${settings.rank.displayName} ${settings.soldierName}")
            }
            if (settings.unit.isNotBlank()) {
                append(" (${settings.unit})")
            }
        }
        return when (status) {
            ServiceStatus.BEFORE_SERVICE ->
                "$header\nДо начала службы осталось $days ${DateUtils.pluralRu(days, "день", "дня", "дней")} $hours ч.\nДМБ: ${DateUtils.formatLongDate(endMillis)}"
            ServiceStatus.IN_SERVICE ->
                "$header\nДо дома осталось: $days ${DateUtils.pluralRu(days, "день", "дня", "дней")} $hours ч $minutes мин\nПройдено: $passedDays из $totalDays сут ($percent)\nДМБ: ${DateUtils.formatLongDate(endMillis)}"
            ServiceStatus.COMPLETED ->
                "$header\nДМБ состоялся! Дома уже $days ${DateUtils.pluralRu(days, "день", "дня", "дней")}.\nДата увольнения: ${DateUtils.formatLongDate(endMillis)}"
        }
    }
}
