package com.example.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

enum class ThemeMode(val label: String) {
    DARK("Тёмная"),
    LIGHT("Светлая"),
    SYSTEM("Системная"),
}

enum class WarriorEra {
    DEFAULT,
    PIXEL,
    KNIGHT,
    FUTURE,
    WWI,
    WWII,
    VVN,
}

enum class AccentPalette(
    val label: String,
    val subtitle: String,
    val swatchHex: Long,
    val secondarySwatchHex: Long,
    val era: WarriorEra = WarriorEra.DEFAULT,
    val isReady: Boolean = false,
) {
    PIXEL_RETRO("Пиксель 16-бит", "Закат и ретро-шкала", 0xFF7FD832, 0xFFF4A246, WarriorEra.PIXEL, isReady = true),
    KNIGHT_MEDIEVAL("Рыцари", "Латы, меч и замок", 0xFFE8C468, 0xFFD94A4A, WarriorEra.KNIGHT, isReady = true),
    FUTURE_CYBER("Солдат будущего", "Кибер-броня и неон", 0xFF2CF5E7, 0xFFFF5CA8, WarriorEra.FUTURE, isReady = true),
    WWI_TRENCH("Первая мировая", "Шинель, каска, сепия", 0xFFD4A76A, 0xFFA39878, WarriorEra.WWI, isReady = true),
    WWII_VICTORY("Вторая мировая", "Пилотка, звезда, хаки", 0xFFE34234, 0xFFE6C05C, WarriorEra.WWII, isReady = true),
    OLIVE_BRASS("Олива и латунь", "Классический полевой", 0xFFE2B455, 0xFF93AD8D, WarriorEra.DEFAULT),
    VVN_POST("Пост ВВН", "Крыша казармы · БПЛА", 0xFF7EC8E3, 0xFFE8B054, WarriorEra.VVN),
    AIRBORNE_SKY("ВДВ · Небо", "Лазурь и золото", 0xFF4FC3F7, 0xFFE8C158, WarriorEra.DEFAULT),
    NIGHT_VISION("Ночной ПНВ", "Зелёный фосфор", 0xFF4CFF70, 0xFF2B9C43, WarriorEra.DEFAULT),
    AMBER_CRT("Янтарный бункер", "Тёплый неон и лампа", 0xFFFFA726, 0xFFC98B42, WarriorEra.DEFAULT),
    GUARD_CRIMSON("Гвардия", "Бордо и золото", 0xFFE66161, 0xFFE6B84C, WarriorEra.DEFAULT),
    NAVY_STEEL("Флот и сталь", "Морской глубокий", 0xFF6CA6E8, 0xFF8FA7C4, WarriorEra.DEFAULT),
    DESERT_SAND("Пустыня", "Песок и охра", 0xFFE6A960, 0xFFC2AE91, WarriorEra.DEFAULT),
    ARCTIC_TEAL("Арктика", "Северный лёд", 0xFF69C6B8, 0xFF93B3B0, WarriorEra.DEFAULT),
    ;

    companion object {
        val readyEntries: List<AccentPalette> = entries.filter { it.isReady }
        val defaultPalette: AccentPalette = PIXEL_RETRO
    }
}

data class DmbExtendedColors(
    val success: Color,
    val successContainer: Color,
    val goldAccent: Color,
    val cardBorder: Color,
    val ringTrack: Color,
    val isPixelTheme: Boolean = false,
    val warriorEra: WarriorEra = WarriorEra.DEFAULT,
)

val LocalDmbExtendedColors = staticCompositionLocalOf {
    DmbExtendedColors(
        success = SuccessGreen,
        successContainer = SuccessGreenContainer,
        goldAccent = BrassGold,
        cardBorder = OliveOutlineDark,
        ringTrack = OliveSurfaceHighestDark,
        isPixelTheme = false,
        warriorEra = WarriorEra.DEFAULT,
    )
}

private fun darkSchemeFor(accent: AccentPalette): ColorScheme = when (accent) {
    AccentPalette.OLIVE_BRASS -> darkColorScheme(
        primary = BrassGold, onPrimary = OnBrassGold,
        primaryContainer = BrassGoldContainer, onPrimaryContainer = BrassGold,
        secondary = SageOlive, onSecondary = OliveCanvasDark,
        secondaryContainer = SageContainer, onSecondaryContainer = TextPrimaryDark,
        tertiary = SignalAmber, onTertiary = Color.White,
        tertiaryContainer = SignalAmberContainer, onTertiaryContainer = SignalAmber,
        background = OliveCanvasDark, onBackground = TextPrimaryDark,
        surface = OliveSurfaceDark, onSurface = TextPrimaryDark,
        surfaceVariant = OliveSurfaceHighDark, onSurfaceVariant = TextSecondaryDark,
        surfaceContainerLowest = OliveCanvasDark, surfaceContainerLow = OliveSurfaceDark,
        surfaceContainer = OliveSurfaceHighDark, surfaceContainerHigh = OliveSurfaceHighestDark,
        surfaceContainerHighest = OliveSurfaceHighestDark,
        outline = OliveOutlineDark, outlineVariant = Color(0xFF253026),
    )
    AccentPalette.PIXEL_RETRO -> darkColorScheme(
        primary = PixelLime, onPrimary = Color(0xFF102200),
        primaryContainer = PixelLimeContainer, onPrimaryContainer = PixelLime,
        secondary = PixelSunsetAmber, onSecondary = Color(0xFF2A1600),
        secondaryContainer = PixelSunsetContainer, onSecondaryContainer = PixelSunsetAmber,
        tertiary = PixelCoral, onTertiary = Color.White,
        tertiaryContainer = Color(0xFF421C19), onTertiaryContainer = PixelCoral,
        background = PixelCanvasDark, onBackground = PixelTextPrimaryDark,
        surface = PixelSurfaceDark, onSurface = PixelTextPrimaryDark,
        surfaceVariant = PixelSurfaceHighDark, onSurfaceVariant = PixelTextSecondaryDark,
        surfaceContainerLowest = PixelBezelOuter, surfaceContainerLow = PixelSurfaceDark,
        surfaceContainer = PixelSurfaceHighDark, surfaceContainerHigh = PixelSurfaceHighestDark,
        surfaceContainerHighest = PixelSurfaceHighestDark,
        outline = PixelOutlineDark, outlineVariant = Color(0xFF3E3850),
    )
    AccentPalette.KNIGHT_MEDIEVAL -> darkColorScheme(
        primary = KnightSteelGold, onPrimary = Color(0xFF241B00),
        primaryContainer = KnightGoldContainer, onPrimaryContainer = KnightSteelGold,
        secondary = KnightSilver, onSecondary = KnightCanvasDark,
        secondaryContainer = Color(0xFF2D3340), onSecondaryContainer = Color(0xFFE6ECF2),
        tertiary = KnightRoyalRed, onTertiary = Color.White,
        tertiaryContainer = Color(0xFF421919), onTertiaryContainer = KnightRoyalRed,
        background = KnightCanvasDark, onBackground = Color(0xFFF2EFEA),
        surface = KnightSurfaceDark, onSurface = Color(0xFFF2EFEA),
        surfaceVariant = KnightSurfaceHighDark, onSurfaceVariant = Color(0xFFB5B0BF),
        surfaceContainerLowest = KnightCanvasDark, surfaceContainerLow = KnightSurfaceDark,
        surfaceContainer = KnightSurfaceHighDark, surfaceContainerHigh = Color(0xFF363345),
        surfaceContainerHighest = Color(0xFF403D52),
        outline = KnightOutlineDark, outlineVariant = Color(0xFF353245),
    )
    AccentPalette.FUTURE_CYBER -> darkColorScheme(
        primary = FutureCyan, onPrimary = Color(0xFF002421),
        primaryContainer = FutureCyanContainer, onPrimaryContainer = FutureCyan,
        secondary = FutureMagenta, onSecondary = Color(0xFF2E0018),
        secondaryContainer = Color(0xFF3B122A), onSecondaryContainer = FutureMagenta,
        tertiary = FutureBlue, onTertiary = Color.White,
        tertiaryContainer = Color(0xFF14294A), onTertiaryContainer = FutureBlue,
        background = FutureCanvasDark, onBackground = Color(0xFFE6FAFF),
        surface = FutureSurfaceDark, onSurface = Color(0xFFE6FAFF),
        surfaceVariant = FutureSurfaceHighDark, onSurfaceVariant = Color(0xFF8FB4CC),
        surfaceContainerLowest = FutureCanvasDark, surfaceContainerLow = FutureSurfaceDark,
        surfaceContainer = FutureSurfaceHighDark, surfaceContainerHigh = Color(0xFF1D304D),
        surfaceContainerHighest = Color(0xFF243B5E),
        outline = FutureOutlineDark, outlineVariant = Color(0xFF1B304D),
    )
    AccentPalette.WWI_TRENCH -> darkColorScheme(
        primary = WwiBrass, onPrimary = Color(0xFF241600),
        primaryContainer = WwiBrassContainer, onPrimaryContainer = WwiBrass,
        secondary = WwiKhaki, onSecondary = WwiCanvasDark,
        secondaryContainer = Color(0xFF332E23), onSecondaryContainer = Color(0xFFEBE4D4),
        tertiary = WwiRust, onTertiary = Color.White,
        tertiaryContainer = Color(0xFF402116), onTertiaryContainer = WwiRust,
        background = WwiCanvasDark, onBackground = Color(0xFFF0E9DD),
        surface = WwiSurfaceDark, onSurface = Color(0xFFF0E9DD),
        surfaceVariant = WwiSurfaceHighDark, onSurfaceVariant = Color(0xFFB5A894),
        surfaceContainerLowest = WwiCanvasDark, surfaceContainerLow = WwiSurfaceDark,
        surfaceContainer = WwiSurfaceHighDark, surfaceContainerHigh = Color(0xFF3B3225),
        surfaceContainerHighest = Color(0xFF473D2D),
        outline = WwiOutlineDark, outlineVariant = Color(0xFF362E22),
    )
    AccentPalette.WWII_VICTORY -> darkColorScheme(
        primary = WwiiGold, onPrimary = Color(0xFF241B00),
        primaryContainer = Color(0xFF3B3116), onPrimaryContainer = WwiiGold,
        secondary = WwiiOlive, onSecondary = WwiiCanvasDark,
        secondaryContainer = Color(0xFF2A331F), onSecondaryContainer = Color(0xFFEBF0E2),
        tertiary = WwiiStarRed, onTertiary = Color.White,
        tertiaryContainer = WwiiRedContainer, onTertiaryContainer = WwiiStarRed,
        background = WwiiCanvasDark, onBackground = Color(0xFFEEECE4),
        surface = WwiiSurfaceDark, onSurface = Color(0xFFEEECE4),
        surfaceVariant = WwiiSurfaceHighDark, onSurfaceVariant = Color(0xFFAFAEA0),
        surfaceContainerLowest = WwiiCanvasDark, surfaceContainerLow = WwiiSurfaceDark,
        surfaceContainer = WwiiSurfaceHighDark, surfaceContainerHigh = Color(0xFF323927),
        surfaceContainerHighest = Color(0xFF3D4630),
        outline = WwiiOutlineDark, outlineVariant = Color(0xFF2D3324),
    )
    AccentPalette.VVN_POST -> darkColorScheme(
        primary = VvnSkyBlue, onPrimary = Color(0xFF001F2B),
        primaryContainer = VvnSkyContainer, onPrimaryContainer = VvnSkyBlue,
        secondary = VvnWindowAmber, onSecondary = Color(0xFF2A1900),
        secondaryContainer = Color(0xFF382914), onSecondaryContainer = VvnWindowAmber,
        tertiary = VvnBeaconRed, onTertiary = Color.White,
        tertiaryContainer = Color(0xFF3E1C1A), onTertiaryContainer = VvnBeaconRed,
        background = VvnCanvasDark, onBackground = Color(0xFFE8F2FA),
        surface = VvnSurfaceDark, onSurface = Color(0xFFE8F2FA),
        surfaceVariant = VvnSurfaceHighDark, onSurfaceVariant = Color(0xFF9AB2C9),
        surfaceContainerLowest = VvnCanvasDark, surfaceContainerLow = VvnSurfaceDark,
        surfaceContainer = VvnSurfaceHighDark, surfaceContainerHigh = Color(0xFF23344D),
        surfaceContainerHighest = Color(0xFF2B3F5E),
        outline = VvnOutlineDark, outlineVariant = Color(0xFF23354F),
    )
    AccentPalette.AIRBORNE_SKY -> darkColorScheme(
        primary = AirborneSky, onPrimary = Color(0xFF002133),
        primaryContainer = AirborneSkyContainer, onPrimaryContainer = AirborneSky,
        secondary = AirborneGold, onSecondary = Color(0xFF291D00),
        secondaryContainer = Color(0xFF332914), onSecondaryContainer = AirborneGold,
        tertiary = SignalAmber, onTertiary = Color.White,
        background = AirborneCanvasDark, onBackground = Color(0xFFEAF3FA),
        surface = AirborneSurfaceDark, onSurface = Color(0xFFEAF3FA),
        surfaceVariant = AirborneSurfaceHighDark, onSurfaceVariant = Color(0xFF9EB5CC),
        surfaceContainerLowest = AirborneCanvasDark, surfaceContainerLow = AirborneSurfaceDark,
        surfaceContainer = AirborneSurfaceHighDark, surfaceContainerHigh = Color(0xFF233954),
        surfaceContainerHighest = Color(0xFF2A4362),
        outline = AirborneOutlineDark, outlineVariant = Color(0xFF1F324B),
    )
    AccentPalette.NIGHT_VISION -> darkColorScheme(
        primary = NvgGreen, onPrimary = Color(0xFF002909),
        primaryContainer = NvgGreenContainer, onPrimaryContainer = NvgGreen,
        secondary = NvgDimGreen, onSecondary = Color.White,
        secondaryContainer = Color(0xFF142B18), onSecondaryContainer = Color(0xFFB7F5C2),
        tertiary = Color(0xFFD6FF5C), onTertiary = Color(0xFF141F00),
        background = NvgCanvasDark, onBackground = Color(0xFFDDFCE3),
        surface = NvgSurfaceDark, onSurface = Color(0xFFDDFCE3),
        surfaceVariant = NvgSurfaceHighDark, onSurfaceVariant = Color(0xFF7FA886),
        surfaceContainerLowest = NvgCanvasDark, surfaceContainerLow = NvgSurfaceDark,
        surfaceContainer = NvgSurfaceHighDark, surfaceContainerHigh = Color(0xFF1A2E1A),
        surfaceContainerHighest = Color(0xFF223B22),
        outline = NvgOutlineDark, outlineVariant = Color(0xFF193019),
    )
    AccentPalette.AMBER_CRT -> darkColorScheme(
        primary = AmberGlow, onPrimary = Color(0xFF2B1700),
        primaryContainer = AmberGlowContainer, onPrimaryContainer = AmberGlow,
        secondary = AmberMuted, onSecondary = Color(0xFF231606),
        secondaryContainer = Color(0xFF2E2112), onSecondaryContainer = Color(0xFFF7E0BE),
        tertiary = Color(0xFFFF7043), onTertiary = Color.White,
        background = AmberCanvasDark, onBackground = Color(0xFFF7EBDC),
        surface = AmberSurfaceDark, onSurface = Color(0xFFF7EBDC),
        surfaceVariant = AmberSurfaceHighDark, onSurfaceVariant = Color(0xFFC2A686),
        surfaceContainerLowest = AmberCanvasDark, surfaceContainerLow = AmberSurfaceDark,
        surfaceContainer = AmberSurfaceHighDark, surfaceContainerHigh = Color(0xFF332517),
        surfaceContainerHighest = Color(0xFF3F2E1D),
        outline = AmberOutlineDark, outlineVariant = Color(0xFF332415),
    )
    AccentPalette.GUARD_CRIMSON -> darkColorScheme(
        primary = GuardCrimson, onPrimary = Color(0xFF33060A),
        primaryContainer = GuardCrimsonContainer, onPrimaryContainer = GuardCrimson,
        secondary = GuardHonorGold, onSecondary = Color(0xFF261C00),
        secondaryContainer = Color(0xFF382C13), onSecondaryContainer = GuardHonorGold,
        tertiary = GuardHonorGold, onTertiary = Color(0xFF261C00),
        background = GuardCanvasDark, onBackground = Color(0xFFF6ECEE),
        surface = GuardSurfaceDark, onSurface = Color(0xFFF6ECEE),
        surfaceVariant = GuardSurfaceHighDark, onSurfaceVariant = Color(0xFFC7A8AE),
        surfaceContainerLowest = GuardCanvasDark, surfaceContainerLow = GuardSurfaceDark,
        surfaceContainer = GuardSurfaceHighDark, surfaceContainerHigh = Color(0xFF3D262B),
        surfaceContainerHighest = Color(0xFF4A2E34),
        outline = GuardOutlineDark, outlineVariant = Color(0xFF3B2429),
    )
    AccentPalette.NAVY_STEEL -> darkColorScheme(
        primary = MidnightNavy, onPrimary = Color(0xFF061B33),
        primaryContainer = MidnightNavyContainer, onPrimaryContainer = MidnightNavy,
        secondary = Color(0xFF8FA7C4), onSecondary = MidnightCanvas,
        secondaryContainer = Color(0xFF1F2D3D), onSecondaryContainer = Color(0xFFE7EEF7),
        tertiary = SignalAmber, onTertiary = Color.White,
        background = MidnightCanvas, onBackground = Color(0xFFE8EEF5),
        surface = MidnightSurface, onSurface = Color(0xFFE8EEF5),
        surfaceVariant = MidnightSurfaceHigh, onSurfaceVariant = Color(0xFF9FB0C4),
        surfaceContainerLowest = MidnightCanvas, surfaceContainerLow = MidnightSurface,
        surfaceContainer = MidnightSurfaceHigh, surfaceContainerHigh = Color(0xFF253243),
        surfaceContainerHighest = Color(0xFF2D3B4E),
        outline = MidnightOutline, outlineVariant = Color(0xFF222F40),
    )
    AccentPalette.DESERT_SAND -> darkColorScheme(
        primary = SandGold, onPrimary = Color(0xFF2B1900),
        primaryContainer = SandGoldContainer, onPrimaryContainer = SandGold,
        secondary = Color(0xFFC2AE91), onSecondary = SandCanvas,
        secondaryContainer = Color(0xFF33291D), onSecondaryContainer = Color(0xFFF3ECE2),
        tertiary = SignalAmber, onTertiary = Color.White,
        background = SandCanvas, onBackground = Color(0xFFF2ECE2),
        surface = SandSurface, onSurface = Color(0xFFF2ECE2),
        surfaceVariant = SandSurfaceHigh, onSurfaceVariant = Color(0xFFB8AA95),
        surfaceContainerLowest = SandCanvas, surfaceContainerLow = SandSurface,
        surfaceContainer = SandSurfaceHigh, surfaceContainerHigh = Color(0xFF362C21),
        surfaceContainerHighest = Color(0xFF423628),
        outline = SandOutline, outlineVariant = Color(0xFF31281E),
    )
    AccentPalette.ARCTIC_TEAL -> darkColorScheme(
        primary = ArcticTeal, onPrimary = Color(0xFF00241F),
        primaryContainer = ArcticTealContainer, onPrimaryContainer = ArcticTeal,
        secondary = Color(0xFF93B3B0), onSecondary = ArcticCanvas,
        secondaryContainer = Color(0xFF1E2F2E), onSecondaryContainer = Color(0xFFE5F0EE),
        tertiary = SignalAmber, onTertiary = Color.White,
        background = ArcticCanvas, onBackground = Color(0xFFE5EFEF),
        surface = ArcticSurface, onSurface = Color(0xFFE5EFEF),
        surfaceVariant = ArcticSurfaceHigh, onSurfaceVariant = Color(0xFF98B0AF),
        surfaceContainerLowest = ArcticCanvas, surfaceContainerLow = ArcticSurface,
        surfaceContainer = ArcticSurfaceHigh, surfaceContainerHigh = Color(0xFF283838),
        surfaceContainerHighest = Color(0xFF324646),
        outline = ArcticOutline, outlineVariant = Color(0xFF223131),
    )
}

private fun lightSchemeFor(accent: AccentPalette): ColorScheme = when (accent) {
    AccentPalette.PIXEL_RETRO -> lightColorScheme(
        primary = PixelLimeLight, onPrimary = Color.White,
        primaryContainer = PixelLimeLightContainer, onPrimaryContainer = Color(0xFF173600),
        secondary = PixelSunsetLight, onSecondary = Color.White,
        secondaryContainer = Color(0xFFFBE1C2), onSecondaryContainer = Color(0xFF3A1E00),
        tertiary = PixelCoral, onTertiary = Color.White,
        background = PixelCanvasLight, onBackground = Color(0xFF241D1A),
        surface = PixelSurfaceLight, onSurface = Color(0xFF241D1A),
        surfaceVariant = PixelSurfaceHighLight, onSurfaceVariant = Color(0xFF635348),
        outline = PixelOutlineLight, outlineVariant = Color(0xFFCBBBA4),
    )
    AccentPalette.KNIGHT_MEDIEVAL -> lightColorScheme(
        primary = Color(0xFF7D5A0D), onPrimary = Color.White,
        primaryContainer = Color(0xFFF5E6BF), onPrimaryContainer = Color(0xFF2C1D00),
        secondary = Color(0xFF4F5D70), onSecondary = Color.White,
        tertiary = Color(0xFF9E2626), onTertiary = Color.White,
        background = Color(0xFFF4F1EC), onBackground = Color(0xFF1F1D24),
        surface = Color.White, onSurface = Color(0xFF1F1D24),
        surfaceVariant = Color(0xFFE6E1D8), onSurfaceVariant = Color(0xFF5A5563),
        outline = Color(0xFFC4BDB2), outlineVariant = Color(0xFFDAD4CA),
    )
    AccentPalette.FUTURE_CYBER -> lightColorScheme(
        primary = Color(0xFF007875), onPrimary = Color.White,
        primaryContainer = Color(0xFFC5F5F2), onPrimaryContainer = Color(0xFF002624),
        secondary = Color(0xFFB5246B), onSecondary = Color.White,
        tertiary = Color(0xFF1E56B5), onTertiary = Color.White,
        background = Color(0xFFEDF4F8), onBackground = Color(0xFF0D1B2A),
        surface = Color.White, onSurface = Color(0xFF0D1B2A),
        surfaceVariant = Color(0xFFDDE8F0), onSurfaceVariant = Color(0xFF465C70),
        outline = Color(0xFFB5C7D6), outlineVariant = Color(0xFFD0DCE6),
    )
    AccentPalette.WWI_TRENCH -> lightColorScheme(
        primary = Color(0xFF7A5524), onPrimary = Color.White,
        primaryContainer = Color(0xFFF2DFC4), onPrimaryContainer = Color(0xFF2B1A05),
        secondary = Color(0xFF635A42), onSecondary = Color.White,
        tertiary = Color(0xFF8C4227), onTertiary = Color.White,
        background = Color(0xFFF5EFE3), onBackground = Color(0xFF241D14),
        surface = Color(0xFFFFFBF2), onSurface = Color(0xFF241D14),
        surfaceVariant = Color(0xFFE8DEC9), onSurfaceVariant = Color(0xFF5E5242),
        outline = Color(0xFFC7B9A0), outlineVariant = Color(0xFFDED2BC),
    )
    AccentPalette.WWII_VICTORY -> lightColorScheme(
        primary = Color(0xFF9E2018), onPrimary = Color.White,
        primaryContainer = Color(0xFFFAD7D4), onPrimaryContainer = Color(0xFF3B0805),
        secondary = Color(0xFF55633A), onSecondary = Color.White,
        tertiary = Color(0xFF8C6B14), onTertiary = Color.White,
        background = Color(0xFFF3F1E6), onBackground = Color(0xFF1E2118),
        surface = Color.White, onSurface = Color(0xFF1E2118),
        surfaceVariant = Color(0xFFE6E3D3), onSurfaceVariant = Color(0xFF545848),
        outline = Color(0xFFC4C0AC), outlineVariant = Color(0xFFDCD8C7),
    )
    AccentPalette.VVN_POST -> lightColorScheme(
        primary = Color(0xFF146482), onPrimary = Color.White,
        primaryContainer = Color(0xFFCCEBF7), onPrimaryContainer = Color(0xFF002433),
        secondary = Color(0xFF966418), onSecondary = Color.White,
        tertiary = Color(0xFFB53B31), onTertiary = Color.White,
        background = Color(0xFFEEF3F7), onBackground = Color(0xFF111B26),
        surface = Color.White, onSurface = Color(0xFF111B26),
        surfaceVariant = Color(0xFFDCE6F0), onSurfaceVariant = Color(0xFF475C70),
        outline = Color(0xFFB5C7D9), outlineVariant = Color(0xFFCEDCE8),
    )
    AccentPalette.AIRBORNE_SKY -> lightColorScheme(
        primary = AirborneSkyLight, onPrimary = Color.White,
        primaryContainer = AirborneSkyLightContainer, onPrimaryContainer = Color(0xFF002F4C),
        secondary = Color(0xFF8E6D18), onSecondary = Color.White,
        tertiary = TerracottaLight, onTertiary = Color.White,
        background = Color(0xFFEEF5FA), onBackground = Color(0xFF101D29),
        surface = Color.White, onSurface = Color(0xFF101D29),
        surfaceVariant = Color(0xFFDCE8F2), onSurfaceVariant = Color(0xFF475C70),
        outline = Color(0xFFB3C7D9), outlineVariant = Color(0xFFCDDCE8),
    )
    AccentPalette.NIGHT_VISION -> lightColorScheme(
        primary = NvgGreenLight, onPrimary = Color.White,
        primaryContainer = NvgGreenLightContainer, onPrimaryContainer = Color(0xFF052E0E),
        secondary = Color(0xFF3E6947), onSecondary = Color.White,
        tertiary = Color(0xFF537500), onTertiary = Color.White,
        background = Color(0xFFEDF4EE), onBackground = Color(0xFF101E12),
        surface = Color.White, onSurface = Color(0xFF101E12),
        surfaceVariant = Color(0xFFDCE8DE), onSurfaceVariant = Color(0xFF455D49),
        outline = Color(0xFFB4C9B8), outlineVariant = Color(0xFFCCDDCF),
    )
    AccentPalette.AMBER_CRT -> lightColorScheme(
        primary = AmberLight, onPrimary = Color.White,
        primaryContainer = AmberLightContainer, onPrimaryContainer = Color(0xFF381F00),
        secondary = Color(0xFF7D5830), onSecondary = Color.White,
        tertiary = TerracottaLight, onTertiary = Color.White,
        background = Color(0xFFF7F1E8), onBackground = Color(0xFF241A10),
        surface = Color.White, onSurface = Color(0xFF241A10),
        surfaceVariant = Color(0xFFEDE2D3), onSurfaceVariant = Color(0xFF665340),
        outline = Color(0xFFCBBBA4), outlineVariant = Color(0xFFE0D2BF),
    )
    AccentPalette.GUARD_CRIMSON -> lightColorScheme(
        primary = GuardCrimsonLight, onPrimary = Color.White,
        primaryContainer = GuardCrimsonLightContainer, onPrimaryContainer = Color(0xFF3F060A),
        secondary = Color(0xFF8C6B19), onSecondary = Color.White,
        tertiary = Color(0xFF8C6B19), onTertiary = Color.White,
        background = Color(0xFFF7EFF0), onBackground = Color(0xFF261618),
        surface = Color.White, onSurface = Color(0xFF261618),
        surfaceVariant = Color(0xFFEDDEE0), onSurfaceVariant = Color(0xFF664A4E),
        outline = Color(0xFFCDB4B7), outlineVariant = Color(0xFFE2D0D3),
    )
    AccentPalette.NAVY_STEEL -> lightColorScheme(
        primary = MidnightNavyLight, onPrimary = Color.White,
        primaryContainer = MidnightNavyLightContainer, onPrimaryContainer = Color(0xFF0A2447),
        secondary = Color(0xFF4A6482), onSecondary = Color.White,
        tertiary = TerracottaLight, onTertiary = Color.White,
        background = Color(0xFFF1F4F8), onBackground = Color(0xFF141C26),
        surface = Color.White, onSurface = Color(0xFF141C26),
        surfaceVariant = Color(0xFFE3E9F0), onSurfaceVariant = Color(0xFF4E5E70),
        outline = Color(0xFFBFCBD9), outlineVariant = Color(0xFFD6E0EA),
    )
    AccentPalette.DESERT_SAND -> lightColorScheme(
        primary = SandGoldLight, onPrimary = Color.White,
        primaryContainer = SandGoldLightContainer, onPrimaryContainer = Color(0xFF331D00),
        secondary = Color(0xFF6B5842), onSecondary = Color.White,
        tertiary = TerracottaLight, onTertiary = Color.White,
        background = Color(0xFFF6F2EB), onBackground = Color(0xFF211B13),
        surface = Color.White, onSurface = Color(0xFF211B13),
        surfaceVariant = Color(0xFFECE4D8), onSurfaceVariant = Color(0xFF615547),
        outline = Color(0xFFCFC3B0), outlineVariant = Color(0xFFE3D9C9),
    )
    AccentPalette.ARCTIC_TEAL -> lightColorScheme(
        primary = ArcticTealLight, onPrimary = Color.White,
        primaryContainer = ArcticTealLightContainer, onPrimaryContainer = Color(0xFF042B26),
        secondary = Color(0xFF456764), onSecondary = Color.White,
        tertiary = TerracottaLight, onTertiary = Color.White,
        background = Color(0xFFF0F5F4), onBackground = Color(0xFF141F1F),
        surface = Color.White, onSurface = Color(0xFF141F1F),
        surfaceVariant = Color(0xFFE1ECEA), onSurfaceVariant = Color(0xFF4A605E),
        outline = Color(0xFFBCCBC9), outlineVariant = Color(0xFFD4E2E0),
    )
    AccentPalette.OLIVE_BRASS -> lightColorScheme(
        primary = FieldOlive, onPrimary = Color.White,
        primaryContainer = FieldOliveContainer, onPrimaryContainer = Color(0xFF142412),
        secondary = BurnishedBrass, onSecondary = Color.White,
        secondaryContainer = BurnishedBrassContainer, onSecondaryContainer = Color(0xFF302000),
        tertiary = TerracottaLight, onTertiary = Color.White,
        background = KhakiCanvasLight, onBackground = TextPrimaryLight,
        surface = KhakiSurfaceLight, onSurface = TextPrimaryLight,
        surfaceVariant = KhakiSurfaceHighLight, onSurfaceVariant = TextSecondaryLight,
        outline = KhakiOutlineLight, outlineVariant = Color(0xFFDFDACA),
    )
}

val DmbShapes = Shapes(
    extraSmall = RoundedCornerShape(6.dp),
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(22.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

val DmbPixelShapes = Shapes(
    extraSmall = RoundedCornerShape(0.dp),
    small = RoundedCornerShape(2.dp),
    medium = RoundedCornerShape(2.dp),
    large = RoundedCornerShape(3.dp),
    extraLarge = RoundedCornerShape(4.dp),
)

@Composable
fun DmbTimerTheme(
    themeMode: ThemeMode = ThemeMode.DARK,
    accentPalette: AccentPalette = AccentPalette.defaultPalette,
    content: @Composable () -> Unit,
) {
    val isDark = when (themeMode) {
        ThemeMode.DARK -> true
        ThemeMode.LIGHT -> false
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }
    val isPixel = accentPalette == AccentPalette.PIXEL_RETRO

    val colorScheme = remember(isDark, accentPalette) {
        if (isDark) darkSchemeFor(accentPalette) else lightSchemeFor(accentPalette)
    }
    val extendedColors = remember(isDark, accentPalette, colorScheme) {
        if (isDark) {
            DmbExtendedColors(
                success = when {
                    isPixel -> PixelLime
                    accentPalette == AccentPalette.NIGHT_VISION -> NvgGreen
                    accentPalette == AccentPalette.FUTURE_CYBER -> FutureCyan
                    else -> SuccessGreen
                },
                successContainer = when {
                    isPixel -> PixelLimeContainer
                    accentPalette == AccentPalette.NIGHT_VISION -> NvgGreenContainer
                    accentPalette == AccentPalette.FUTURE_CYBER -> FutureCyanContainer
                    else -> SuccessGreenContainer
                },
                goldAccent = when {
                    isPixel -> PixelSunsetAmber
                    accentPalette == AccentPalette.AIRBORNE_SKY -> AirborneGold
                    accentPalette == AccentPalette.GUARD_CRIMSON -> GuardHonorGold
                    accentPalette == AccentPalette.AMBER_CRT -> AmberGlow
                    accentPalette == AccentPalette.WWII_VICTORY -> WwiiGold
                    accentPalette == AccentPalette.KNIGHT_MEDIEVAL -> KnightSteelGold
                    else -> colorScheme.primary
                },
                cardBorder = if (isPixel) PixelOutlineDark else colorScheme.outlineVariant,
                ringTrack = if (isPixel) PixelBezelOuter else colorScheme.surfaceContainerHighest,
                isPixelTheme = isPixel,
                warriorEra = accentPalette.era,
            )
        } else {
            DmbExtendedColors(
                success = when {
                    isPixel -> PixelLimeLight
                    accentPalette == AccentPalette.NIGHT_VISION -> NvgGreenLight
                    else -> SuccessGreenLight
                },
                successContainer = when {
                    isPixel -> PixelLimeLightContainer
                    accentPalette == AccentPalette.NIGHT_VISION -> NvgGreenLightContainer
                    else -> SuccessGreenLightContainer
                },
                goldAccent = when {
                    isPixel -> PixelSunsetLight
                    accentPalette == AccentPalette.AIRBORNE_SKY -> Color(0xFF8E6D18)
                    accentPalette == AccentPalette.GUARD_CRIMSON -> Color(0xFF8C6B19)
                    else -> BurnishedBrass
                },
                cardBorder = if (isPixel) PixelOutlineLight else colorScheme.outlineVariant,
                ringTrack = colorScheme.surfaceContainerHighest,
                isPixelTheme = isPixel,
                warriorEra = accentPalette.era,
            )
        }
    }

    CompositionLocalProvider(LocalDmbExtendedColors provides extendedColors) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = DmbTypography,
            shapes = if (isPixel) DmbPixelShapes else DmbShapes,
            content = content,
        )
    }
}
