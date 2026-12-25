package com.example

import com.example.data.DmbEventEntity
import com.example.data.DmbSettings
import com.example.data.GitHubUpdateManager
import com.example.domain.ArmyNumberTrivia
import com.example.domain.DateUtils
import com.example.domain.DmbCalculator
import com.example.domain.MilestoneKind
import com.example.domain.ServiceStatus
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.util.Calendar
import java.util.TimeZone

class DmbLogicAuditTest {

    private lateinit var originalTimeZone: TimeZone

    @Before
    fun setUp() {
        originalTimeZone = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Moscow"))
    }

    @After
    fun tearDown() {
        TimeZone.setDefault(originalTimeZone)
    }

    @Test
    fun draftSeasonLabel_handlesAllMonthsIncludingJanFeb() {
        assertEquals("ОСЕНЬ 2025", DateUtils.draftSeasonLabel(DateUtils.createLocalDate(2026, Calendar.JANUARY, 12)))
        assertEquals("ОСЕНЬ 2025", DateUtils.draftSeasonLabel(DateUtils.createLocalDate(2026, Calendar.FEBRUARY, 5)))
        assertEquals("ВЕСНА 2026", DateUtils.draftSeasonLabel(DateUtils.createLocalDate(2026, Calendar.APRIL, 20)))
        assertEquals("ВЕСНА 2026", DateUtils.draftSeasonLabel(DateUtils.createLocalDate(2026, Calendar.JULY, 10)))
        assertEquals("ОСЕНЬ 2026", DateUtils.draftSeasonLabel(DateUtils.createLocalDate(2026, Calendar.OCTOBER, 15)))
        assertEquals("ОСЕНЬ 2026", DateUtils.draftSeasonLabel(DateUtils.createLocalDate(2026, Calendar.DECEMBER, 20)))
    }

    @Test
    fun findOrderDateOrNull_correctForMarAndSepBeforeOrderDay() {
        // ДМБ 15 марта 2026: приказ должен быть 27 сентября 2025, а не 27 марта 2026 (который уже после ДМБ!)
        val startMar = DateUtils.createLocalDate(2025, Calendar.MARCH, 15)
        val endMar = DateUtils.createLocalDate(2026, Calendar.MARCH, 15)
        assertEquals(
            DateUtils.createLocalDate(2025, Calendar.SEPTEMBER, 27),
            DateUtils.findOrderDateOrNull(startMar, endMar),
        )

        // ДМБ 10 сентября 2026: приказ должен быть 27 марта 2026, а не 27 сентября 2026!
        val startSep = DateUtils.createLocalDate(2025, Calendar.SEPTEMBER, 10)
        val endSep = DateUtils.createLocalDate(2026, Calendar.SEPTEMBER, 10)
        assertEquals(
            DateUtils.createLocalDate(2026, Calendar.MARCH, 27),
            DateUtils.findOrderDateOrNull(startSep, endSep),
        )

        // Короткий интервал без приказа внутри возвращает null
        val shortStart = DateUtils.createLocalDate(2026, Calendar.APRIL, 1)
        val shortEnd = DateUtils.createLocalDate(2026, Calendar.MAY, 15)
        assertNull(DateUtils.findOrderDateOrNull(shortStart, shortEnd))
    }

    @Test
    fun buildMilestones_exact31EventsInExactOrderFor365DayYear() {
        val start = DateUtils.createLocalDate(2025, Calendar.NOVEMBER, 15)
        val end = DateUtils.addDaysLocal(start, 365)
        val settings = DmbSettings(startDateMillis = start, endDateMillis = end)

        val items = DmbCalculator.buildMilestones(settings, emptyList(), start)
        val expected = listOf(
            0 to "Призыв",
            44 to "Маленькие стульчики",
            65 to "300 дней до дембеля",
            77 to "Малые топорики",
            88 to "Малые матрёшки",
            91 to "Прошла четверть службы",
            100 to "100 дней после призыва",
            111 to "Малый заборчик",
            121 to "Прошла треть службы",
            143 to "Лебеди",
            145 to "Маленькая розетка",
            165 to "200 дней до дембеля",
            182 to "Экватор",
            200 to "200 дней после призыва",
            220 to "Большая розетка",
            222 to "Гуси-лебеди",
            244 to "Осталась треть службы",
            254 to "Большой заборчик",
            265 to "100 дней до дембеля",
            274 to "Осталась четверть службы",
            277 to "Матрёшки",
            288 to "Топорики",
            300 to "300 дней после призыва",
            315 to "Ставьте водку в холодильник — вам до дембеля полтинник",
            321 to "Стульчики",
            345 to "Армейская пачка",
            355 to "Космос",
            362 to "Светофор красный",
            363 to "Светофор жёлтый",
            364 to "Светофор зелёный",
            365 to "Дембель",
        )

        val actual = items.map { item ->
            DateUtils.daysBetween(start, item.dateMillis).toInt() to item.title
        }
        assertEquals(expected, actual)
    }

    @Test
    fun buildMilestones_shortSpanExcludesOutOfRangeEventsAndNoOrderOrOath() {
        val shortSettings = DmbSettings(
            startDateMillis = DateUtils.createLocalDate(2026, Calendar.APRIL, 1),
            endDateMillis = DateUtils.createLocalDate(2026, Calendar.JUNE, 1),
        )
        val items = DmbCalculator.buildMilestones(shortSettings, emptyList(), shortSettings.startDateMillis)
        assertFalse(items.any { it.title.contains("приказ", ignoreCase = true) })
        assertFalse(items.any { it.title.contains("присяга", ignoreCase = true) })
        assertTrue(items.all { it.dateMillis in shortSettings.startDateMillis..shortSettings.endDateMillis })
        assertEquals("Призыв", items.first().title)
        assertEquals("Дембель", items.last().title)
    }

    @Test
    fun armyNumberTrivia_directionalNicknamesPreventWrongPassedLabels() {
        val start = DateUtils.createLocalDate(2026, Calendar.JANUARY, 1)
        val end = DateUtils.addDaysLocal(start, 365)

        val day1Badges = ArmyNumberTrivia.badgesForDay(DateUtils.addDaysLocal(start, 1), start, end, start)
        val day1Passed = day1Badges.first { it.isPassedMetric }
        assertEquals("Первый день службы", day1Passed.label)

        val day3Badges = ArmyNumberTrivia.badgesForDay(DateUtils.addDaysLocal(start, 3), start, end, start)
        assertFalse(day3Badges.any { it.isPassedMetric && it.label.contains("Светофор") })

        val day10Badges = ArmyNumberTrivia.badgesForDay(DateUtils.addDaysLocal(start, 10), start, end, start)
        assertFalse(day10Badges.any { it.isPassedMetric && it.label.contains("Космос") })

        val tenLeftBadges = ArmyNumberTrivia.badgesForDay(DateUtils.addDaysLocal(end, -10), start, end, start)
        assertTrue(tenLeftBadges.any { !it.isPassedMetric && it.label == "Космос" })

        val threeLeftBadges = ArmyNumberTrivia.badgesForDay(DateUtils.addDaysLocal(end, -3), start, end, start)
        assertTrue(threeLeftBadges.any { !it.isPassedMetric && it.label == "Светофор красный" })

        val twoLeftBadges = ArmyNumberTrivia.badgesForDay(DateUtils.addDaysLocal(end, -2), start, end, start)
        assertTrue(twoLeftBadges.any { !it.isPassedMetric && it.label == "Светофор жёлтый" })

        val oneLeftBadges = ArmyNumberTrivia.badgesForDay(DateUtils.addDaysLocal(end, -1), start, end, start)
        assertTrue(oneLeftBadges.any { !it.isPassedMetric && it.label == "Светофор зелёный" })

        val day44Badges = ArmyNumberTrivia.badgesForDay(DateUtils.addDaysLocal(start, 44), start, end, start)
        assertTrue(day44Badges.any { it.isPassedMetric && it.label == "Маленькие стульчики" })

        val left44Badges = ArmyNumberTrivia.badgesForDay(DateUtils.addDaysLocal(end, -44), start, end, start)
        assertTrue(left44Badges.any { !it.isPassedMetric && it.label == "Стульчики" })
    }

    @Test
    fun armyNumberTrivia_findsUpcomingSpecialEvenIfStartIsOver400DaysAway() {
        val today = DateUtils.createLocalDate(2026, Calendar.JANUARY, 1)
        val start = DateUtils.addDaysLocal(today, 500)
        val end = DateUtils.addDaysLocal(start, 365)
        val (_, next) = ArmyNumberTrivia.findTodayAndNextSpecial(start, end, today)
        assertNotNull(next)
    }

    @Test
    fun dstTransition_passedAndRemainingDaysSumToTotalDays() {
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Berlin"))
        // Spring forward crosses March 29, 2026 (23-hour day)
        val start = DateUtils.createLocalDate(2026, Calendar.MARCH, 1)
        val end = DateUtils.createLocalDate(2026, Calendar.APRIL, 10)
        val settings = DmbSettings(startDateMillis = start, endDateMillis = end)
        val justAfterMidnightAfterDst = DateUtils.createLocalDate(2026, Calendar.MARCH, 30) + 5_000L

        val snap = DmbCalculator.calculate(settings, justAfterMidnightAfterDst)
        assertEquals(ServiceStatus.IN_SERVICE, snap.status)
        assertEquals(40L, snap.totalDays)
        assertEquals(29L, snap.passedDays)
        assertEquals(11L, snap.remainingDays)
        assertEquals(snap.totalDays, snap.passedDays + snap.remainingDays)
    }

    @Test
    fun githubUpdateManager_versionAndUrlValidation() {
        assertTrue(GitHubUpdateManager.isVersionNewer("1.1", "1.0"))
        assertTrue(GitHubUpdateManager.isVersionNewer("v1.0.1", "1.0.0"))
        assertFalse(GitHubUpdateManager.isVersionNewer("1.0.2-rc1", "1.0.2"))
        assertFalse(GitHubUpdateManager.isVersionNewer("1.0", "1.0"))

        assertTrue(GitHubUpdateManager.isAllowedGitHubUrl("https://github.com/odisodisseyt-design/Dmb_timer/releases"))
        assertTrue(GitHubUpdateManager.isAllowedGitHubUrl("https://raw.githubusercontent.com/odisodisseyt-design/Dmb_timer/main/content/quotes.json"))
        assertFalse(GitHubUpdateManager.isAllowedGitHubUrl("https://github.com.evil.example/app.apk"))
        assertFalse(GitHubUpdateManager.isAllowedGitHubUrl("http://github.com/odisodisseyt-design/Dmb_timer"))
    }

    @Test
    fun findOrderDateOrNull_excludesStartAndEndBoundaryOrderDates() {
        // Призыв 27 сентября 2025 -> ДМБ 27 сентября 2026: оба края — даты приказа,
        // реальный приказ внутри интервала — 27 марта 2026.
        val sepStart = DateUtils.createLocalDate(2025, Calendar.SEPTEMBER, 27)
        val sepEnd = DateUtils.createLocalDate(2026, Calendar.SEPTEMBER, 27)
        assertEquals(
            DateUtils.createLocalDate(2026, Calendar.MARCH, 27),
            DateUtils.findOrderDateOrNull(sepStart, sepEnd),
        )

        // Призыв 27 марта 2026 -> ДМБ 27 марта 2027: реальный приказ внутри — 27 сентября 2026.
        val marStart = DateUtils.createLocalDate(2026, Calendar.MARCH, 27)
        val marEnd = DateUtils.createLocalDate(2027, Calendar.MARCH, 27)
        assertEquals(
            DateUtils.createLocalDate(2026, Calendar.SEPTEMBER, 27),
            DateUtils.findOrderDateOrNull(marStart, marEnd),
        )

        // Короткий интервал ровно между двумя соседними приказами: внутри приказа нет.
        assertNull(
            DateUtils.findOrderDateOrNull(
                DateUtils.createLocalDate(2026, Calendar.MARCH, 27),
                DateUtils.createLocalDate(2026, Calendar.SEPTEMBER, 27),
            ),
        )
    }

    @Test
    fun dateUtils_threadLocalFormattersFollowTimeZoneSwitches() {
        val instant = DateUtils.createLocalDate(2026, Calendar.MARCH, 15) + 23L * 3_600_000L // 23:00 MSK

        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Moscow"))
        assertEquals("15.03.2026", DateUtils.formatShortDate(instant))
        assertEquals("15 марта 2026", DateUtils.formatLongDate(instant))
        assertTrue(DateUtils.formatDayMonth(instant).startsWith("15 "))

        // 23:00 MSK (UTC+3) = 20:00 UTC = 16:00 EDT (UTC-4) 15 марта
        TimeZone.setDefault(TimeZone.getTimeZone("America/New_York"))
        assertEquals("15.03.2026", DateUtils.formatShortDate(instant))
        assertEquals("15 марта 2026", DateUtils.formatLongDate(instant))
        assertEquals(
            DateUtils.createLocalDate(2026, Calendar.MARCH, 15),
            DateUtils.startOfLocalDay(instant),
        )

        // 23:00 MSK (UTC+3) = 20:00 UTC = 05:00 JST 16 марта
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Tokyo"))
        assertEquals("16.03.2026", DateUtils.formatShortDate(instant))
        assertEquals("16 марта 2026", DateUtils.formatLongDate(instant))
        assertTrue(DateUtils.formatDayMonth(instant).startsWith("16 "))
        assertEquals(
            DateUtils.createLocalDate(2026, Calendar.MARCH, 16),
            DateUtils.startOfLocalDay(instant),
        )
    }

    @Test
    fun armyNumberTrivia_fastPathMatchesDayByDayLookupAcrossFullDstYear() {
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Berlin"))
        val start = DateUtils.createLocalDate(2026, Calendar.JANUARY, 1)
        val end = DateUtils.addDaysLocal(start, 365)

        for (offset in 0..365) {
            val day = DateUtils.addDaysLocal(start, offset)
            val (todaySpecial, nextSpecial) = ArmyNumberTrivia.findTodayAndNextSpecial(start, end, day)

            val expectedTodayBadges = ArmyNumberTrivia.badgesForDay(day, start, end, day)
            assertEquals("Today badges mismatch on offset $offset", expectedTodayBadges, todaySpecial)

            // Brute-force verify the next special day after `day`
            var expectedNextDate: Long? = null
            for (d in 1..400) {
                val candidate = DateUtils.addDaysLocal(day, d)
                if (candidate > end) break
                val badges = ArmyNumberTrivia.badgesForDay(candidate, start, end, day)
                if (badges.isNotEmpty()) {
                    expectedNextDate = candidate
                    break
                }
            }
            assertEquals("Mismatch on offset $offset", expectedNextDate, nextSpecial?.dateMillis)
        }
    }

    @Test
    fun buildMilestones_tieBreaksCustomEventsDeterministicallyById() {
        val start = DateUtils.createLocalDate(2026, Calendar.JANUARY, 1)
        val end = DateUtils.createLocalDate(2026, Calendar.DECEMBER, 31)
        val sameDay = DateUtils.createLocalDate(2026, Calendar.MAY, 10)
        val settings = DmbSettings(startDateMillis = start, endDateMillis = end)

        val eventB = DmbEventEntity(
            id = 20L,
            title = "Второе",
            dateMillis = sameDay,
            category = "Служба",
            note = "Заметка Б",
            createdAtMillis = 200L,
        )
        val eventA = DmbEventEntity(
            id = 10L,
            title = "Первое",
            dateMillis = sameDay,
            category = "Личное",
            note = "Заметка А",
            createdAtMillis = 100L,
        )

        val forward = DmbCalculator.buildMilestones(settings, listOf(eventA, eventB), start)
            .filter { it.isCustom }
            .map { it.id }
        val reversed = DmbCalculator.buildMilestones(settings, listOf(eventB, eventA), start)
            .filter { it.isCustom }
            .map { it.id }

        assertEquals(listOf("custom_10", "custom_20"), forward)
        assertEquals(forward, reversed)
    }

    @Test
    fun beforeService_countdownTargetsCallUpWhileRemainingDaysTargetsDmb() {
        val now = DateUtils.createLocalDate(2026, Calendar.MAY, 1) + 12L * 3_600_000L // 1 мая, 12:00
        val start = DateUtils.createLocalDate(2026, Calendar.MAY, 3) // 3 мая, 00:00 (через 1 дн 12 ч)
        val end = DateUtils.createLocalDate(2027, Calendar.MAY, 3) // через 365 дней после призыва
        val settings = DmbSettings(startDateMillis = start, endDateMillis = end)

        val snap = DmbCalculator.calculate(settings, now)
        assertEquals(ServiceStatus.BEFORE_SERVICE, snap.status)
        assertEquals(1L, snap.displayDays)
        assertEquals(12L, snap.displayHours)
        assertEquals(0L, snap.displayMinutes)
        assertEquals(0f, snap.progressFraction, 0.0001f)
        assertEquals(367L, snap.remainingDays)
        assertTrue(snap.shareText.contains("До начала службы осталось 1 день 12 ч."))
    }

    @Test
    fun onboardingDefaults_falseByDefaultAndAutoOneYearProduces365DaysAnd31Milestones() {
        val defaults = DmbSettings()
        assertFalse(defaults.onboardingCompleted)

        val start = DateUtils.createLocalDate(2026, Calendar.MAY, 15)
        val autoEnd = DateUtils.addDaysLocal(start, 365)
        assertEquals(365L, DateUtils.daysBetween(start, autoEnd))

        val settings = DmbSettings(
            startDateMillis = start,
            endDateMillis = autoEnd,
            onboardingCompleted = true,
        )
        assertTrue(settings.onboardingCompleted)
        val milestones = DmbCalculator.buildMilestones(settings, emptyList(), start)
        assertEquals(31, milestones.size)
        assertEquals("Призыв", milestones.first().title)
        assertEquals("Дембель", milestones.last().title)
    }
}
