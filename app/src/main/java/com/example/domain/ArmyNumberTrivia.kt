package com.example.domain

data class ArmyNumberBadge(
    val number: Long,
    val label: String,
    val isPassedMetric: Boolean, // true = "отслужено", false = "осталось"
    val dateMillis: Long,
    val daysFromToday: Long = 0L,
)

object ArmyNumberTrivia {

    @Volatile
    private var remoteNicknames: Map<Long, String> = emptyMap()

    fun setRemoteNicknames(overrides: Map<Long, String>) {
        remoteNicknames = overrides
    }

    fun nicknameFor(n: Long, isPassedMetric: Boolean = false): String? {
        if (n < 0) return null
        if (!isPassedMetric) {
            remoteNicknames[n]?.takeIf { it.isNotBlank() }?.let { return it }
            when (n) {
                0L -> return "ДМБ! Домой!"
                1L -> return "Кол · Финальный рывок"
                3L -> return "Три дня до дома"
                10L -> return "Космос!"
            }
        } else {
            remoteNicknames[n]?.takeIf { it.isNotBlank() }?.let { label ->
                // Не подставлять обратные фразы («до дома», «рывок», «космос») для отслуженных дней
                val lower = label.lowercase()
                if (!lower.contains("до дома") && !lower.contains("финальн") && !lower.contains("космос") && !lower.contains("дмб")) {
                    return label
                }
            }
            if (n == 1L) return "Первый день службы"
            if (n == 10L) return "Первая десятка"
        }

        val exact = when (n) {
            7L -> "Топорик"
            11L -> "Барабанные палочки"
            12L -> "Дюжина"
            13L -> "Чёртова дюжина"
            21L -> "Очко"
            22L -> "Два лебедя"
            30L -> "Ровно месяц"
            33L -> "Две тройки"
            44L -> "Два стульчика"
            50L -> "Полтинник"
            55L -> "Две пятёрки"
            66L -> "Две шестёрки"
            69L -> "Туда-сюда"
            77L -> "Два топора"
            88L -> "Крендельки"
            99L -> "Две девятки"
            100L -> "Соточка!"
            111L -> "Маленький заборчик"
            123L -> "Лесенка 1-2-3"
            150L -> "Полтораста"
            200L -> "Двести!"
            222L -> "Три лебедя"
            234L -> "Лесенка 2-3-4"
            250L -> "Двести пятьдесят"
            300L -> "Триста!"
            321L -> "Обратный отсчёт 3-2-1"
            333L -> "Три тройки"
            345L -> "Лесенка 3-4-5"
            365L -> "Полный год!"
            444L -> "Три стульчика"
            500L -> "Пятьсот!"
            555L -> "Три пятёрки"
            666L -> "Три шестёрки"
            777L -> "Три топора"
            1000L -> "Тысяча!"
            1111L -> "Большой забор!"
            else -> null
        }
        if (exact != null) return exact

        val s = n.toString()
        if (s.length >= 3 && s.all { it == s[0] }) {
            return "Забор ${s[0].digitToInt()}×${s.length}"
        }
        if (s.length >= 3 && s == s.reversed()) {
            return "Зеркальное число $s"
        }
        if (n >= 100 && n % 50L == 0L) {
            return "Круглая дата"
        }
        return null
    }

    fun badgesForDay(
        dayMillis: Long,
        startMillis: Long,
        endMillis: Long,
        todayMillis: Long,
    ): List<ArmyNumberBadge> {
        val day = DateUtils.startOfLocalDay(dayMillis)
        val start = DateUtils.startOfLocalDay(startMillis)
        val end = DateUtils.startOfLocalDay(endMillis)
        if (day < start || day > end) return emptyList()

        val passed = DateUtils.daysBetween(start, day)
        val left = DateUtils.daysBetween(day, end)
        val diffFromToday = DateUtils.daysBetween(todayMillis, day)
        val total = DateUtils.daysBetween(start, end).coerceAtLeast(1L)

        val list = mutableListOf<ArmyNumberBadge>()

        // Check equator first!
        if (total >= 20 && passed == total / 2) {
            list.add(
                ArmyNumberBadge(
                    number = passed,
                    label = "Экватор — ровно 50%",
                    isPassedMetric = true,
                    dateMillis = day,
                    daysFromToday = diffFromToday,
                )
            )
        }

        nicknameFor(passed, isPassedMetric = true)?.let { nick ->
            if (passed > 0) {
                list.add(
                    ArmyNumberBadge(
                        number = passed,
                        label = nick,
                        isPassedMetric = true,
                        dateMillis = day,
                        daysFromToday = diffFromToday,
                    )
                )
            }
        }

        nicknameFor(left, isPassedMetric = false)?.let { nick ->
            if (left >= 0) {
                list.add(
                    ArmyNumberBadge(
                        number = left,
                        label = nick,
                        isPassedMetric = false,
                        dateMillis = day,
                        daysFromToday = diffFromToday,
                    )
                )
            }
        }

        return list
    }

    fun findTodayAndNextSpecial(
        startMillis: Long,
        endMillis: Long,
        todayMillis: Long,
    ): Pair<List<ArmyNumberBadge>, ArmyNumberBadge?> {
        val today = DateUtils.startOfLocalDay(todayMillis)
        val start = DateUtils.startOfLocalDay(startMillis)
        val end = DateUtils.startOfLocalDay(endMillis)
        val todayBadges = badgesForDay(today, start, end, today)

        if (end < start) return todayBadges to null

        val total = DateUtils.daysBetween(start, end).coerceAtLeast(1L)
        val firstCursor = maxOf(DateUtils.addDaysLocal(today, 1), start)
        if (firstCursor > end) return todayBadges to null

        var passed = DateUtils.daysBetween(start, firstCursor)
        var left = DateUtils.daysBetween(firstCursor, end)
        var diffFromToday = DateUtils.daysBetween(today, firstCursor)
        var nextBadge: ArmyNumberBadge? = null

        var checked = 0
        while (left >= 0L && checked < 400) {
            if (total >= 20L && passed == total / 2L) {
                nextBadge = ArmyNumberBadge(
                    number = passed,
                    label = "Экватор — ровно 50%",
                    isPassedMetric = true,
                    dateMillis = DateUtils.addDaysLocal(firstCursor, checked),
                    daysFromToday = diffFromToday,
                )
                break
            }
            if (passed > 0L) {
                nicknameFor(passed, isPassedMetric = true)?.let { nick ->
                    nextBadge = ArmyNumberBadge(
                        number = passed,
                        label = nick,
                        isPassedMetric = true,
                        dateMillis = DateUtils.addDaysLocal(firstCursor, checked),
                        daysFromToday = diffFromToday,
                    )
                }
                if (nextBadge != null) break
            }
            nicknameFor(left, isPassedMetric = false)?.let { nick ->
                nextBadge = ArmyNumberBadge(
                    number = left,
                    label = nick,
                    isPassedMetric = false,
                    dateMillis = DateUtils.addDaysLocal(firstCursor, checked),
                    daysFromToday = diffFromToday,
                )
            }
            if (nextBadge != null) break

            passed++
            left--
            diffFromToday++
            checked++
        }
        return todayBadges to nextBadge
    }
}
