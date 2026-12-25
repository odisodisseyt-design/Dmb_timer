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
    FRACTION,
    NUMBER_TRADITION,
    EQUATOR,
    FIFTY_LEFT,
    SPACE_TEN,
    TRAFFIC_RED,
    TRAFFIC_YELLOW,
    TRAFFIC_GREEN,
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
        val minEndMillis = DateUtils.addDaysLocal(startMillis, 1)
        val endMillis = DateUtils.startOfLocalDay(settings.endDateMillis)
            .coerceAtLeast(minEndMillis)
        val totalMillis = max(endMillis - startMillis, MILLIS_PER_DAY)
        val totalDays = max(DateUtils.daysBetween(startMillis, endMillis), 1L)

        val status = when {
            nowMillis < startMillis -> ServiceStatus.BEFORE_SERVICE
            nowMillis >= endMillis -> ServiceStatus.COMPLETED
            else -> ServiceStatus.IN_SERVICE
        }

        val elapsedMillis = (nowMillis - startMillis).coerceIn(0L, totalMillis)
        val remainingMillis = when (status) {
            ServiceStatus.BEFORE_SERVICE -> (startMillis - nowMillis).coerceAtLeast(0L)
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

        val orderMillis = DateUtils.findOrderDateOrNull(startMillis, endMillis)
        val orderProgress = if (orderMillis != null) {
            ((orderMillis - startMillis).toDouble() / totalMillis.toDouble())
                .toFloat()
                .coerceIn(0.05f, 0.96f)
        } else {
            0.5f
        }

        val todayStart = DateUtils.startOfLocalDay(nowMillis)
        val nextDayStart = DateUtils.addDaysLocal(todayStart, 1)
        val actualDayMillis = max(nextDayStart - todayStart, MILLIS_PER_HOUR)
        val dayElapsed = (nowMillis - todayStart).coerceIn(0L, actualDayMillis)
        val dayFraction = (dayElapsed.toDouble() / actualDayMillis.toDouble()).toFloat().coerceIn(0f, 1f)
        val dayRemaining = (actualDayMillis - dayElapsed).coerceAtLeast(0L)
        val dayHoursLeft = dayRemaining / MILLIS_PER_HOUR
        val dayMinutesLeft = (dayRemaining % MILLIS_PER_HOUR) / MILLIS_PER_MINUTE
        val clockSecond = ((nowMillis / MILLIS_PER_SECOND) % 60L).toInt()

        val displayDays = remainingMillis / MILLIS_PER_DAY
        val displayHours = (remainingMillis % MILLIS_PER_DAY) / MILLIS_PER_HOUR
        val displayMinutes = (remainingMillis % MILLIS_PER_HOUR) / MILLIS_PER_MINUTE
        val displaySeconds = (remainingMillis % MILLIS_PER_MINUTE) / MILLIS_PER_SECOND

        val passedDays = when (status) {
            ServiceStatus.BEFORE_SERVICE -> 0L
            ServiceStatus.IN_SERVICE -> DateUtils.daysBetween(startMillis, todayStart).coerceIn(0L, totalDays)
            ServiceStatus.COMPLETED -> totalDays
        }

        val remainingDaysExact = when (status) {
            ServiceStatus.BEFORE_SERVICE -> ceil((endMillis - nowMillis).toDouble() / MILLIS_PER_DAY).toLong()
            ServiceStatus.IN_SERVICE -> DateUtils.daysBetween(todayStart, endMillis).coerceAtLeast(0L)
            ServiceStatus.COMPLETED -> 0L
        }

        val remainingWeeks = if (status == ServiceStatus.COMPLETED) 0L else max(0L, (remainingDaysExact + 6) / 7)
        val remainingMonths = if (status == ServiceStatus.COMPLETED) 0.0 else remainingDaysExact / 30.4375
        val remainingBanyas = if (status == ServiceStatus.COMPLETED) 0L else remainingWeeks
        val remainingSleeps = if (status == ServiceStatus.COMPLETED) 0L else remainingDaysExact
        val remainingMeals = if (status == ServiceStatus.COMPLETED) 0L else remainingDaysExact * 3L

        val percentStr = String.format(Locale.US, "%.2f%%", progress * 100f)
        val activeQuotes = remoteQuotes.ifEmpty { quotes }
        val localDayIndex = abs(DateUtils.daysBetween(DateUtils.createLocalDate(2020, 0, 1), todayStart).toInt())
        val quote = activeQuotes[localDayIndex % activeQuotes.size]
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
        val minEnd = DateUtils.addDaysLocal(start, 1)
        val end = DateUtils.startOfLocalDay(settings.endDateMillis).coerceAtLeast(minEnd)
        val totalDays = max(DateUtils.daysBetween(start, end), 1L).toInt()
        val today = DateUtils.startOfLocalDay(nowMillis)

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

        fun addInnerAuto(
            id: String,
            title: String,
            subtitle: String,
            dateMillis: Long,
            kind: MilestoneKind,
        ) {
            val dayMillis = DateUtils.startOfLocalDay(dateMillis)
            if (dayMillis > start && dayMillis < end) {
                addAuto(id, title, subtitle, dayMillis, kind)
            }
        }

        addAuto(
            id = "auto_call_up",
            title = "Призыв",
            subtitle = "День начала службы · ${DateUtils.draftSeasonLabel(start)}",
            dateMillis = start,
            kind = MilestoneKind.CALL_UP,
        )

        addInnerAuto(
            id = "auto_44_passed",
            title = "Маленькие стульчики",
            subtitle = "44 дня служим",
            dateMillis = DateUtils.addDaysLocal(start, 44),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        addInnerAuto(
            id = "auto_300_left",
            title = "300 дней до дембеля",
            subtitle = "До дома осталось 300 дней",
            dateMillis = DateUtils.addDaysLocal(end, -300),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        addInnerAuto(
            id = "auto_77_passed",
            title = "Малые топорики",
            subtitle = "77 дней службы",
            dateMillis = DateUtils.addDaysLocal(start, 77),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        addInnerAuto(
            id = "auto_88_passed",
            title = "Малые матрёшки",
            subtitle = "88 дней службы",
            dateMillis = DateUtils.addDaysLocal(start, 88),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        val quarter = totalDays / 4
        if (totalDays >= 40) {
            val quarterWord = DateUtils.pluralRu(quarter.toLong(), "день", "дня", "дней")
            addInnerAuto(
                id = "auto_quarter_passed",
                title = "Прошла четверть службы",
                subtitle = "$quarter $quarterWord после призыва",
                dateMillis = DateUtils.addDaysLocal(start, quarter),
                kind = MilestoneKind.FRACTION,
            )
        }

        addInnerAuto(
            id = "auto_100_passed",
            title = "100 дней после призыва",
            subtitle = "Первая сотня службы позади",
            dateMillis = DateUtils.addDaysLocal(start, 100),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        addInnerAuto(
            id = "auto_111_passed",
            title = "Малый заборчик",
            subtitle = "111 дней после призыва",
            dateMillis = DateUtils.addDaysLocal(start, 111),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        val third = totalDays / 3
        if (totalDays >= 30) {
            val thirdWord = DateUtils.pluralRu(third.toLong(), "день", "дня", "дней")
            addInnerAuto(
                id = "auto_third_passed",
                title = "Прошла треть службы",
                subtitle = "$third $thirdWord после призыва",
                dateMillis = DateUtils.addDaysLocal(start, third),
                kind = MilestoneKind.FRACTION,
            )
        }

        addInnerAuto(
            id = "auto_222_left",
            title = "Лебеди",
            subtitle = "222 дня до дембеля",
            dateMillis = DateUtils.addDaysLocal(end, -222),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        addInnerAuto(
            id = "auto_220_left",
            title = "Маленькая розетка",
            subtitle = "220 дней до дембеля",
            dateMillis = DateUtils.addDaysLocal(end, -220),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        addInnerAuto(
            id = "auto_200_left",
            title = "200 дней до дембеля",
            subtitle = "До дома осталось 200 дней",
            dateMillis = DateUtils.addDaysLocal(end, -200),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        val half = totalDays / 2
        if (totalDays >= 20) {
            val halfWord = DateUtils.pluralRu(half.toLong(), "день", "дня", "дней")
            addInnerAuto(
                id = "auto_equator",
                title = "Экватор",
                subtitle = "Половина службы · $half $halfWord после призыва",
                dateMillis = DateUtils.addDaysLocal(start, half),
                kind = MilestoneKind.EQUATOR,
            )
        }

        addInnerAuto(
            id = "auto_200_passed",
            title = "200 дней после призыва",
            subtitle = "Две сотни службы позади",
            dateMillis = DateUtils.addDaysLocal(start, 200),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        addInnerAuto(
            id = "auto_220_passed",
            title = "Большая розетка",
            subtitle = "220 дней после призыва",
            dateMillis = DateUtils.addDaysLocal(start, 220),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        addInnerAuto(
            id = "auto_222_passed",
            title = "Гуси-лебеди",
            subtitle = "222 дня после призыва",
            dateMillis = DateUtils.addDaysLocal(start, 222),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        if (totalDays >= 30) {
            val thirdWord = DateUtils.pluralRu(third.toLong(), "день", "дня", "дней")
            addInnerAuto(
                id = "auto_third_left",
                title = "Осталась треть службы",
                subtitle = "$third $thirdWord до дембеля",
                dateMillis = DateUtils.addDaysLocal(end, -third),
                kind = MilestoneKind.FRACTION,
            )
        }

        addInnerAuto(
            id = "auto_111_left",
            title = "Большой заборчик",
            subtitle = "111 дней до дембеля",
            dateMillis = DateUtils.addDaysLocal(end, -111),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        addInnerAuto(
            id = "auto_100_left",
            title = "100 дней до дембеля",
            subtitle = "Финишная сотня до дома",
            dateMillis = DateUtils.addDaysLocal(end, -100),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        if (totalDays >= 40) {
            val quarterWord = DateUtils.pluralRu(quarter.toLong(), "день", "дня", "дней")
            addInnerAuto(
                id = "auto_quarter_left",
                title = "Осталась четверть службы",
                subtitle = "$quarter $quarterWord до дембеля",
                dateMillis = DateUtils.addDaysLocal(end, -quarter),
                kind = MilestoneKind.FRACTION,
            )
        }

        addInnerAuto(
            id = "auto_88_left",
            title = "Матрёшки",
            subtitle = "88 дней до дембеля",
            dateMillis = DateUtils.addDaysLocal(end, -88),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        addInnerAuto(
            id = "auto_77_left",
            title = "Топорики",
            subtitle = "77 дней до дембеля",
            dateMillis = DateUtils.addDaysLocal(end, -77),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        addInnerAuto(
            id = "auto_300_passed",
            title = "300 дней после призыва",
            subtitle = "Три сотни службы позади",
            dateMillis = DateUtils.addDaysLocal(start, 300),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        addInnerAuto(
            id = "auto_50_left",
            title = "Ставьте водку в холодильник — вам до дембеля полтинник",
            subtitle = "50 дней до дембеля",
            dateMillis = DateUtils.addDaysLocal(end, -50),
            kind = MilestoneKind.FIFTY_LEFT,
        )

        addInnerAuto(
            id = "auto_44_left",
            title = "Стульчики",
            subtitle = "44 дня до дембеля",
            dateMillis = DateUtils.addDaysLocal(end, -44),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        addInnerAuto(
            id = "auto_20_left",
            title = "Армейская пачка",
            subtitle = "20 дней до дембеля",
            dateMillis = DateUtils.addDaysLocal(end, -20),
            kind = MilestoneKind.NUMBER_TRADITION,
        )

        addInnerAuto(
            id = "auto_space",
            title = "Космос",
            subtitle = "10 дней до дембеля",
            dateMillis = DateUtils.addDaysLocal(end, -10),
            kind = MilestoneKind.SPACE_TEN,
        )

        addInnerAuto(
            id = "auto_traffic_red",
            title = "Светофор красный",
            subtitle = "3 дня до дембеля",
            dateMillis = DateUtils.addDaysLocal(end, -3),
            kind = MilestoneKind.TRAFFIC_RED,
        )

        addInnerAuto(
            id = "auto_traffic_yellow",
            title = "Светофор жёлтый",
            subtitle = "2 дня до дембеля",
            dateMillis = DateUtils.addDaysLocal(end, -2),
            kind = MilestoneKind.TRAFFIC_YELLOW,
        )

        addInnerAuto(
            id = "auto_traffic_green",
            title = "Светофор зелёный",
            subtitle = "1 день до дембеля",
            dateMillis = DateUtils.addDaysLocal(end, -1),
            kind = MilestoneKind.TRAFFIC_GREEN,
        )

        addAuto(
            id = "auto_dmb",
            title = "Дембель",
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

        return (autoItems + customItems).sortedWith(
            compareBy({ it.dateMillis }, { !it.isCustom }, { it.id })
        )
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
