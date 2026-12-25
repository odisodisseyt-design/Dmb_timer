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
                0L -> return "Дембель!"
                1L -> return "Светофор зелёный"
                2L -> return "Светофор жёлтый"
                3L -> return "Светофор красный"
                10L -> return "Космос"
                20L -> return "Армейская пачка"
                44L -> return "Стульчики"
                50L -> return "Полтинник до дембеля"
                77L -> return "Топорики"
                88L -> return "Матрёшки"
                100L -> return "100 дней до дембеля"
                111L -> return "Большой заборчик"
                200L -> return "200 дней до дембеля"
                220L -> return "Маленькая розетка"
                222L -> return "Лебеди"
                300L -> return "300 дней до дембеля"
            }
        } else {
            remoteNicknames[n]?.takeIf { it.isNotBlank() }?.let { label ->
                // Не подставлять обратные фразы («до дома», «до дембеля», «светофор», «космос») для отслуженных дней
                val lower = label.lowercase()
                if (!lower.contains("до дома") &&
                    !lower.contains("до дембеля") &&
                    !lower.contains("светофор") &&
                    !lower.contains("финальн") &&
                    !lower.contains("космос") &&
                    !lower.contains("дмб") &&
                    !lower.contains("дембель")
                ) {
                    return label
                }
            }
            when (n) {
                1L -> return "Первый день службы"
                10L -> return "Первая десятка"
                44L -> return "Маленькие стульчики"
                77L -> return "Малые топорики"
                88L -> return "Малые матрёшки"
                100L -> return "100 дней после призыва"
                111L -> return "Малый заборчик"
                200L -> return "200 дней после призыва"
                220L -> return "Большая розетка"
                222L -> return "Гуси-лебеди"
                300L -> return "300 дней после призыва"
            }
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

        // Check key service fractions first (quarter, third, equator)
        if (total >= 40 && passed == total / 4) {
            list.add(
                ArmyNumberBadge(
                    number = passed,
                    label = "Прошла четверть службы",
                    isPassedMetric = true,
                    dateMillis = day,
                    daysFromToday = diffFromToday,
                )
            )
        }
        if (total >= 30 && passed == total / 3) {
            list.add(
                ArmyNumberBadge(
                    number = passed,
                    label = "Прошла треть службы",
                    isPassedMetric = true,
                    dateMillis = day,
                    daysFromToday = diffFromToday,
                )
            )
        }
        if (total >= 20 && passed == total / 2) {
            list.add(
                ArmyNumberBadge(
                    number = passed,
                    label = "Экватор — половина службы",
                    isPassedMetric = true,
                    dateMillis = day,
                    daysFromToday = diffFromToday,
                )
            )
        }
        if (total >= 30 && left == total / 3) {
            list.add(
                ArmyNumberBadge(
                    number = left,
                    label = "Осталась треть службы",
                    isPassedMetric = false,
                    dateMillis = day,
                    daysFromToday = diffFromToday,
                )
            )
        }
        if (total >= 40 && left == total / 4) {
            list.add(
                ArmyNumberBadge(
                    number = left,
                    label = "Осталась четверть службы",
                    isPassedMetric = false,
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
            val fractionBadge = when {
                total >= 40L && passed == total / 4L ->
                    Triple(passed, "Прошла четверть службы", true)
                total >= 30L && passed == total / 3L ->
                    Triple(passed, "Прошла треть службы", true)
                total >= 20L && passed == total / 2L ->
                    Triple(passed, "Экватор — половина службы", true)
                total >= 30L && left == total / 3L ->
                    Triple(left, "Осталась треть службы", false)
                total >= 40L && left == total / 4L ->
                    Triple(left, "Осталась четверть службы", false)
                else -> null
            }
            if (fractionBadge != null) {
                nextBadge = ArmyNumberBadge(
                    number = fractionBadge.first,
                    label = fractionBadge.second,
                    isPassedMetric = fractionBadge.third,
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
