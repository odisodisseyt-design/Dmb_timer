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
    fun buildMilestones_noBogusHundredToOrderOnShortSpan_andUsesOathOffset() {
        val shortSettings = DmbSettings(
            startDateMillis = DateUtils.createLocalDate(2026, Calendar.APRIL, 1),
            endDateMillis = DateUtils.createLocalDate(2026, Calendar.JUNE, 1),
            oathDayOffset = 21,
        )
        val items = DmbCalculator.buildMilestones(shortSettings, emptyList(), shortSettings.startDateMillis)
        assertFalse(items.any { it.kind == MilestoneKind.ORDER })
        assertFalse(items.any { it.kind == MilestoneKind.HUNDRED_TO_ORDER })
        val oath = items.firstOrNull { it.kind == MilestoneKind.OATH }
        assertNotNull(oath)
        assertTrue(oath!!.subtitle.contains("21 день"))
    }

    @Test
    fun buildMilestones_mar15DischargeIncludesRealOrderAndHundredToOrder() {
        val settings = DmbSettings(
            startDateMillis = DateUtils.createLocalDate(2025, Calendar.MARCH, 15),
            endDateMillis = DateUtils.createLocalDate(2026, Calendar.MARCH, 15),
        )
        val items = DmbCalculator.buildMilestones(settings, emptyList(), DateUtils.createLocalDate(2025, Calendar.JUNE, 1))
        val order = items.firstOrNull { it.kind == MilestoneKind.ORDER }
        val hundred = items.firstOrNull { it.kind == MilestoneKind.HUNDRED_TO_ORDER }
        assertNotNull(order)
        assertNotNull(hundred)
        assertEquals(DateUtils.createLocalDate(2025, Calendar.SEPTEMBER, 27), order!!.dateMillis)
        assertEquals(DateUtils.addDaysLocal(order.dateMillis, -100), hundred!!.dateMillis)
    }

    @Test
    fun armyNumberTrivia_directionalNicknamesPreventWrongPassedLabels() {
        val start = DateUtils.createLocalDate(2026, Calendar.JANUARY, 1)
        val end = DateUtils.addDaysLocal(start, 365)

        val day1Badges = ArmyNumberTrivia.badgesForDay(DateUtils.addDaysLocal(start, 1), start, end, start)
        val day1Passed = day1Badges.first { it.isPassedMetric }
        assertFalse("Day 1 passed must not say 'Финальный рывок'", day1Passed.label.contains("Финальн"))

        val day3Badges = ArmyNumberTrivia.badgesForDay(DateUtils.addDaysLocal(start, 3), start, end, start)
        assertFalse(day3Badges.any { it.isPassedMetric && it.label.contains("до дома") })

        val day10Badges = ArmyNumberTrivia.badgesForDay(DateUtils.addDaysLocal(start, 10), start, end, start)
        assertFalse(day10Badges.any { it.isPassedMetric && it.label.contains("Космос") })

        val tenLeftBadges = ArmyNumberTrivia.badgesForDay(DateUtils.addDaysLocal(end, -10), start, end, start)
        assertTrue(tenLeftBadges.any { !it.isPassedMetric && it.label == "Космос!" })

        val oneLeftBadges = ArmyNumberTrivia.badgesForDay(DateUtils.addDaysLocal(end, -1), start, end, start)
        assertTrue(oneLeftBadges.any { !it.isPassedMetric && it.label.contains("Финальный рывок") })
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
}
