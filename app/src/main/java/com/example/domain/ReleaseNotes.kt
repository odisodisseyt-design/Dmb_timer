package com.example.domain

enum class ReleaseChangeKind(val label: String) {
    STABILITY("Стабильность"),
    GAME("Мини-игры"),
    THEME("Темы"),
    FEATURE("Обновление"),
}

data class ReleaseHighlight(
    val kind: ReleaseChangeKind,
    val text: String,
)

data class ReleaseNoteEntry(
    val versionCode: Int,
    val versionName: String,
    val highlights: List<ReleaseHighlight>,
)

object ReleaseNotes {

    private val entries: List<ReleaseNoteEntry> = listOf(
        ReleaseNoteEntry(
            versionCode = 1,
            versionName = "1.0",
            highlights = listOf(
                ReleaseHighlight(
                    kind = ReleaseChangeKind.GAME,
                    text = "Добавлена новая мини-игра «КПП подрыв»: проверка пропусков с лупой, досмотр машин и управление шлагбаумом.",
                ),
                ReleaseHighlight(
                    kind = ReleaseChangeKind.GAME,
                    text = "Обновлена игра «Пост ВВН»: новая моделька наблюдателя с ружьём, вспышка выстрела, отдача и звук дробовика.",
                ),
                ReleaseHighlight(
                    kind = ReleaseChangeKind.FEATURE,
                    text = "Раздел переименован в «Мини-игры» с автоматическим счётчиком — скоро добавим новые игры.",
                ),
                ReleaseHighlight(
                    kind = ReleaseChangeKind.STABILITY,
                    text = "Улучшена стабильность бесшумных обновлений: защита от двойной загрузки, проверка размера APK и экономия трафика.",
                ),
                ReleaseHighlight(
                    kind = ReleaseChangeKind.THEME,
                    text = "Добавлена тема и пиксельные иконки «Пиксель 16-бит», очищены лишние ресурсы для меньшего размера приложения.",
                ),
            ),
        ),
    )

    fun shouldShowWhatsNew(
        onboardingCompleted: Boolean,
        lastSeenVersionCode: Int,
        currentVersionCode: Int,
    ): Boolean {
        if (!onboardingCompleted) return false
        return lastSeenVersionCode < currentVersionCode
    }

    fun resolveForCurrentVersion(
        versionCode: Int,
        versionName: String,
        githubChangelog: String? = null,
    ): ReleaseNoteEntry {
        val parsedRemote = parseGithubChangelog(githubChangelog)
        if (parsedRemote.isNotEmpty()) {
            return ReleaseNoteEntry(
                versionCode = versionCode,
                versionName = versionName,
                highlights = parsedRemote,
            )
        }
        val builtIn = entries.find { it.versionCode == versionCode }
            ?: entries.find { it.versionName == versionName }
        if (builtIn != null) {
            return builtIn
        }
        return ReleaseNoteEntry(
            versionCode = versionCode,
            versionName = versionName,
            highlights = listOf(
                ReleaseHighlight(
                    kind = ReleaseChangeKind.STABILITY,
                    text = "Улучшена стабильность и общая производительность приложения.",
                ),
            ),
        )
    }

    private fun parseGithubChangelog(raw: String?): List<ReleaseHighlight> {
        if (raw.isNullOrBlank()) return emptyList()
        return raw.lineSequence()
            .map { it.trim().trimStart('-', '*', '•', '·').trim() }
            .filter { it.isNotEmpty() && !it.startsWith("#") }
            .take(8)
            .map { line ->
                ReleaseHighlight(
                    kind = classifyChangeLine(line),
                    text = line.take(240),
                )
            }
            .toList()
    }

    private fun classifyChangeLine(line: String): ReleaseChangeKind {
        val lower = line.lowercase()
        return when {
            "мини-игр" in lower || "игр" in lower || "бпла" in lower || "ввн" in lower || "аркад" in lower || "кпп" in lower || "шлагбаум" in lower ->
                ReleaseChangeKind.GAME
            "тем" in lower || "палитр" in lower || "иконк" in lower || "пиксел" in lower || "спрайт" in lower || "дизайн" in lower ->
                ReleaseChangeKind.THEME
            "стабиль" in lower || "исправ" in lower || "баг" in lower || "ошибк" in lower || "краш" in lower || "оптимиз" in lower || "безопас" in lower ->
                ReleaseChangeKind.STABILITY
            else -> ReleaseChangeKind.FEATURE
        }
    }
}
