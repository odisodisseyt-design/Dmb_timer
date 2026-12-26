package com.example.ui.components

import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import com.example.ui.theme.PixelBezelOuter
import com.example.ui.theme.PixelLime
import com.example.ui.theme.WarriorEra
import kotlin.math.PI
import kotlin.math.roundToInt
import kotlin.math.sin

data class SpriteSheetSpec(
    val frameCount: Int,
    val frameWidth: Int,
    val frameHeight: Int,
    val anchorXFraction: Float,
    val cycleMs: Int,
)

const val SOLDIER_SPRINT_FRAME_COUNT = 8
const val SOLDIER_SPRINT_FRAME_WIDTH = 52
const val SOLDIER_SPRINT_FRAME_HEIGHT = 46
const val SOLDIER_SPRINT_CYCLE_MS = 1600 // Matches original GIF: 8 frames * 200ms

val SOLDIER_SPRINT_SPEC = SpriteSheetSpec(
    frameCount = SOLDIER_SPRINT_FRAME_COUNT,
    frameWidth = SOLDIER_SPRINT_FRAME_WIDTH,
    frameHeight = SOLDIER_SPRINT_FRAME_HEIGHT,
    anchorXFraction = 24f / SOLDIER_SPRINT_FRAME_WIDTH,
    cycleMs = SOLDIER_SPRINT_CYCLE_MS,
)

val KNIGHT_RUN_SPEC = SpriteSheetSpec(
    frameCount = 8,
    frameWidth = 43,
    frameHeight = 57,
    anchorXFraction = 20f / 43f, // Original 84x84 canvas center x=42; crop starts at x=22
    cycleMs = 960, // 8 frames * 120ms for crisp running armor stride
)

val FUTURE_SOLDIER_SPEC = SpriteSheetSpec(
    frameCount = 8,
    frameWidth = 50,
    frameHeight = 60,
    anchorXFraction = 26f / 50f, // Original 88x88 canvas center x=44; crop starts at x=18
    cycleMs = 1600, // Matches original GIF: 8 frames * 200ms
)

val WWI_SOLDIER_SPEC = SpriteSheetSpec(
    frameCount = 8,
    frameWidth = 36,
    frameHeight = 45,
    anchorXFraction = 19f / 36f, // Original 68x68 canvas center x=34; crop starts at x=15
    cycleMs = 1600, // Matches original GIF: 8 frames * 200ms
)

val WWII_SOLDIER_SPEC = SpriteSheetSpec(
    frameCount = 8,
    frameWidth = 44,
    frameHeight = 44,
    anchorXFraction = 16f / 44f, // Original 68x68 canvas center x=34; crop starts at x=18
    cycleMs = 1600, // Matches original GIF: 8 frames * 200ms
)

val STEAM_LOCOMOTIVE_SPEC = SpriteSheetSpec(
    frameCount = 15,
    frameWidth = 122,
    frameHeight = 96,
    anchorXFraction = 0.55f,
    cycleMs = 1500, // 15 frames * 100ms smooth wheel & smoke cycle
)

fun DrawScope.drawSpriteSheetFrame(
    sheet: ImageBitmap,
    spec: SpriteSheetSpec,
    x: Float,
    groundY: Float,
    localPhase: Float,
    targetHeightDp: Dp = 44.dp,
    alpha: Float = 1f,
    filterQuality: FilterQuality = FilterQuality.None,
) {
    val wrappedPhase = ((localPhase % 1f) + 1f) % 1f
    val frameIndex = (wrappedPhase * spec.frameCount)
        .toInt()
        .coerceIn(0, spec.frameCount - 1)
    val dstH = targetHeightDp.toPx().roundToInt().coerceAtLeast(1)
    val dstW = (dstH * spec.frameWidth / spec.frameHeight.toFloat())
        .roundToInt()
        .coerceAtLeast(1)
    val dstLeft = (x - dstW * spec.anchorXFraction).roundToInt()
    val dstTop = (groundY - dstH).roundToInt()

    drawImage(
        image = sheet,
        srcOffset = IntOffset(frameIndex * spec.frameWidth, 0),
        srcSize = IntSize(spec.frameWidth, spec.frameHeight),
        dstOffset = IntOffset(dstLeft, dstTop),
        dstSize = IntSize(dstW, dstH),
        alpha = alpha,
        filterQuality = filterQuality,
    )
}

fun DrawScope.drawSprintingSoldierFrame(
    sheet: ImageBitmap,
    x: Float,
    groundY: Float,
    localPhase: Float,
    targetHeightDp: Dp = 44.dp,
    alpha: Float = 1f,
) = drawSpriteSheetFrame(
    sheet = sheet,
    spec = SOLDIER_SPRINT_SPEC,
    x = x,
    groundY = groundY,
    localPhase = localPhase,
    targetHeightDp = targetHeightDp,
    alpha = alpha,
)

fun DrawScope.drawKppBarrier(
    barrier: ImageBitmap,
    anchorLeftX: Float,
    groundY: Float,
    isOpen: Boolean,
    targetHeightDp: Dp = 22.dp,
) {
    val dstH = targetHeightDp.toPx().roundToInt().coerceAtLeast(1)
    val scale = dstH / 27f
    val postDstW = (16f * scale).roundToInt().coerceAtLeast(1)
    val postLeft = anchorLeftX.roundToInt()
    val postTop = (groundY - dstH).roundToInt()

    // Olive checkpoint post flush on groundY
    drawImage(
        image = barrier,
        srcOffset = IntOffset(0, 0),
        srcSize = IntSize(16, 27),
        dstOffset = IntOffset(postLeft, postTop),
        dstSize = IntSize(postDstW, dstH),
        filterQuality = FilterQuality.None,
    )

    // Striped red-and-cream barrier arm hinged at post bracket
    val armLeft = (postLeft + 15f * scale).roundToInt()
    val armTop = (postTop + 10f * scale).roundToInt()
    val armDstW = (94f * scale).roundToInt().coerceAtLeast(1)
    val armDstH = (7f * scale).roundToInt().coerceAtLeast(1)
    val pivot = Offset(postLeft + 15.5f * scale, postTop + 13.5f * scale)
    val armAngle = if (isOpen) -26f else 0f

    rotate(degrees = armAngle, pivot = pivot) {
        drawImage(
            image = barrier,
            srcOffset = IntOffset(15, 10),
            srcSize = IntSize(94, 7),
            dstOffset = IntOffset(armLeft, armTop),
            dstSize = IntSize(armDstW, armDstH),
            filterQuality = FilterQuality.None,
        )
    }
}

fun DrawScope.drawWarriorSprite(
    era: WarriorEra,
    x: Float,
    groundY: Float,
    localPhase: Float,
    accentColor: Color,
    isSelf: Boolean,
) {
    val frameA = localPhase < 0.5f
    val px = 2.0.dp.toPx()

    fun DrawScope.rect(ox: Float, oy: Float, w: Float, h: Float, c: Color, baseY: Float) {
        drawRect(color = c, topLeft = Offset(x + ox * px, baseY + oy * px), size = Size(w * px, h * px))
    }

    when (era) {
        WarriorEra.KNIGHT -> {
            // Medieval Knight with steel armor, plumed greathelm, shield, raised sword!
            val bob = if (frameA) -px else 0f
            val by = groundY + bob
            val steel = Color(0xFFB8C4D4)
            val steelDark = Color(0xFF6B7787)
            val cape = accentColor
            // Flowing cape
            rect(-5.5f, -10.5f, 3.5f, 6.5f, cape, by)
            if (frameA) rect(-7f, -9f, 2f, 4f, cape, by)
            // Legs / greaves
            if (frameA) {
                rect(-2f, -4.5f, 2f, 4.5f, steelDark, by)
                rect(1.2f, -4.5f, 2f, 4.5f, steel, by)
            } else {
                rect(-0.5f, -4.5f, 2f, 4.5f, steelDark, by)
                rect(0.5f, -4.5f, 2f, 4.5f, steel, by)
            }
            // Armored cuirass + tabard cross
            rect(-2f, -10f, 4.5f, 5.5f, steel, by)
            rect(-0.5f, -9f, 1.5f, 3.5f, cape, by)
            // Plumed greathelm
            rect(-1.5f, -13.5f, 4f, 3.6f, steel, by)
            rect(0.5f, -12.2f, 2f, 0.8f, Color(0xFF15141A), by) // visor slit
            rect(-1.5f, -15.5f, 2.5f, 2f, cape, by) // plume
            // Raised sword ahead
            drawLine(
                color = Color(0xFFE8EEF5),
                start = Offset(x + 3.5f * px, by - 7.5f * px),
                end = Offset(x + 6.5f * px, by - 14.5f * px),
                strokeWidth = 2.dp.toPx(),
                cap = StrokeCap.Round,
            )
            // Crossguard
            rect(2.5f, -8.5f, 2.5f, 1f, Color(0xFFE8C468), by)
            // Small heraldic shield
            rect(-0.5f, -8.5f, 3f, 3.8f, accentColor, by)
            rect(0.5f, -7.8f, 1f, 2.4f, Color(0xFFE8C468), by)
        }

        WarriorEra.FUTURE -> {
            // Sci-Fi / Cyberpunk exo-soldier with glowing neon visor & plasma jetpack!
            val hover = sin(localPhase * 2f * PI.toFloat()) * 1.8.dp.toPx()
            val by = groundY - 1.5.dp.toPx() + hover
            val armor = Color(0xFF1F2F45)
            val armorLight = Color(0xFF3E5B80)
            // Jetpack flame burst
            drawCircle(
                color = accentColor.copy(alpha = 0.45f),
                radius = 4.dp.toPx(),
                center = Offset(x - 4.5f * px, by - 3.5f * px),
            )
            rect(-5.5f, -5.5f, 2.5f, 2.2f, Color.White.copy(alpha = 0.8f), by)
            // Jetpack shell
            rect(-4.5f, -10.5f, 2.8f, 5.2f, armorLight, by)
            // Torso exo-armor
            rect(-1.8f, -10.5f, 4.4f, 5.4f, armor, by)
            rect(0f, -9.2f, 2f, 1.5f, accentColor, by) // glowing core strip
            // Futuristic helmet & glowing neon visor
            rect(-1.2f, -14f, 3.8f, 3.5f, armorLight, by)
            rect(0.6f, -12.8f, 2.6f, 1.2f, accentColor, by)
            // Legs
            if (frameA) {
                rect(-2.2f, -5f, 1.8f, 4f, armor, by)
                rect(1.2f, -5f, 1.8f, 4f, armorLight, by)
            } else {
                rect(-0.5f, -5f, 1.8f, 4f, armor, by)
                rect(0.8f, -5f, 1.8f, 4f, armorLight, by)
            }
            // Neon energy rifle
            rect(2f, -8.5f, 5.2f, 1.4f, armorLight, by)
            rect(6.2f, -8.5f, 1.5f, 1.2f, accentColor, by)
        }

        WarriorEra.WWI -> {
            // WWI trench soldier in warm greatcoat (шинель) & Brodie/Adrian steel helmet
            val bob = if (frameA) -px * 0.8f else 0f
            val by = groundY + bob
            val coat = Color(0xFF8C7A5B)
            val coatDark = Color(0xFF5E513B)
            val helmet = Color(0xFF6B624F)
            val skin = Color(0xFFE0B391)
            val boot = Color(0xFF261E16)
            // Backpack / rolled blanket
            rect(-4.2f, -10f, 2.5f, 4.8f, accentColor, by)
            // Long trench greatcoat
            rect(-2f, -10f, 4.5f, 6.8f, coat, by)
            rect(-1.8f, -4.8f, 4.2f, 1.8f, coatDark, by)
            // Cross belt
            rect(-0.5f, -9.8f, 1.2f, 5f, boot, by)
            // Head & wide-brimmed Brodie helmet
            rect(-0.8f, -12.8f, 3f, 2.8f, skin, by)
            rect(-2.4f, -14f, 6.2f, 1.2f, helmet, by)
            rect(-1.2f, -15.3f, 3.8f, 1.4f, helmet, by)
            // Boots striding
            if (frameA) {
                rect(-1.8f, -3f, 2f, 3f, boot, by)
                rect(1f, -3f, 2f, 3f, boot, by)
            } else {
                rect(-0.6f, -3f, 2f, 3f, boot, by)
                rect(0.8f, -3f, 2f, 3f, boot, by)
            }
            // Trench rifle + bayonet
            drawLine(
                color = Color(0xFF473726),
                start = Offset(x + 1.5f * px, by - 7.5f * px),
                end = Offset(x + 6.5f * px, by - 12.5f * px),
                strokeWidth = 2.dp.toPx(),
            )
            drawLine(
                color = Color(0xFFD9DEE3),
                start = Offset(x + 6.5f * px, by - 12.5f * px),
                end = Offset(x + 8.5f * px, by - 14.5f * px),
                strokeWidth = 1.4.dp.toPx(),
            )
        }

        WarriorEra.WWII -> {
            // WWII Red Army soldier with iconic pilotka (пилотка) + tiny red star, olive gimnasterka!
            val bob = if (frameA) -px else 0f
            val by = groundY + bob
            val olive = Color(0xFF6B7348)
            val oliveDark = Color(0xFF474E2F)
            val skin = Color(0xFFE0B08E)
            val boot = Color(0xFF1A1916)
            val redStar = Color(0xFFE34234)
            // Rolled greatcoat over shoulder / pack
            rect(-4.2f, -9.8f, 2.8f, 4.6f, accentColor, by)
            // Gimnasterka tunic + belt
            rect(-1.8f, -9.8f, 4.2f, 5f, olive, by)
            rect(-1.8f, -6.3f, 4.2f, 1.1f, boot, by)
            rect(0.3f, -6.3f, 1.2f, 1.1f, Color(0xFFE6C05C), by) // brass buckle
            // Head
            rect(-0.8f, -12.6f, 3f, 2.8f, skin, by)
            // Iconic wedge-shaped pilotka cap with tiny red star
            rect(-1.8f, -14.2f, 4.6f, 1.7f, oliveDark, by)
            rect(1.3f, -13.9f, 1.2f, 1.1f, redStar, by)
            // Striding legs & tall dark boots
            if (frameA) {
                rect(-2f, -4.8f, 1.8f, 2.5f, oliveDark, by)
                rect(-2.8f, -2.5f, 2.4f, 2.5f, boot, by)
                rect(1.2f, -4.8f, 1.8f, 2.5f, olive, by)
                rect(1.6f, -2.5f, 2.4f, 2.5f, boot, by)
            } else {
                rect(-0.5f, -4.8f, 1.8f, 2.5f, oliveDark, by)
                rect(-0.8f, -2.5f, 2.4f, 2.5f, boot, by)
                rect(0.6f, -4.8f, 1.8f, 2.5f, olive, by)
                rect(1f, -2.5f, 2.4f, 2.5f, boot, by)
            }
            // PPSh / rifle silhouette
            rect(2.2f, -8.5f, 4.2f, 1.3f, Color(0xFF33271D), by)
            rect(5.5f, -8.2f, 1.6f, 0.9f, Color(0xFF7D8287), by)
        }

        WarriorEra.PIXEL -> {
            val bob = if (frameA) -px else 0f
            val by = groundY + bob
            val dustShift = localPhase * 8.dp.toPx()
            drawRect(
                color = Color(0xFFD9C7A7).copy(alpha = 0.55f * (1f - localPhase)),
                topLeft = Offset(x - px * 5f - dustShift, groundY - px * 2f),
                size = Size(px * 2f, px * 1.8f),
            )
            val uniform = if (isSelf) Color(0xFF638A2E) else Color(0xFF4D633A)
            val darkUniform = Color(0xFF2E3B1E)
            val skin = Color(0xFFE0A986)
            val boot = Color(0xFF141317)
            rect(-4f, -9.5f, 3f, 4.5f, accentColor, by)
            rect(-1f, -9.5f, 3.8f, 4.5f, uniform, by)
            rect(0.2f, -8.5f, 1.5f, 1.4f, accentColor, by)
            rect(0f, -12.3f, 2.8f, 2.8f, skin, by)
            rect(-0.5f, -13.7f, 4f, 1.5f, accentColor, by)
            rect(2.3f, -12.8f, 1.8f, 0.8f, darkUniform, by)
            if (frameA) {
                rect(2.8f, -9f, 2f, 1.3f, uniform, by)
                rect(-2f, -5f, 1.8f, 3.2f, darkUniform, by)
                rect(-3.2f, -2f, 2.2f, 2f, boot, by)
                rect(1.2f, -5f, 1.8f, 3.2f, uniform, by)
                rect(2f, -2f, 2.2f, 2f, boot, by)
            } else {
                rect(2f, -8f, 2f, 1.3f, uniform, by)
                rect(-0.5f, -5f, 1.8f, 3.2f, darkUniform, by)
                rect(-1f, -2f, 2.2f, 2f, boot, by)
                rect(0.5f, -5f, 1.8f, 3.2f, uniform, by)
                rect(1.3f, -2f, 2.2f, 2f, boot, by)
            }
        }

        WarriorEra.VVN -> {
            // VVN rooftop sky observer with binoculars, radio antenna pack & helmet!
            val bob = sin(localPhase * 2f * PI.toFloat()) * 0.7.dp.toPx()
            val by = groundY + bob
            val uniform = Color(0xFF3B5142)
            val darkUniform = Color(0xFF233229)
            val skin = Color(0xFFE0B08E)
            val boot = Color(0xFF14181F)
            // Radio backpack + vertical antenna whip
            rect(-4.2f, -9.8f, 2.8f, 5f, Color(0xFF475769), by)
            drawLine(
                color = accentColor,
                start = Offset(x - 3f * px, by - 9.8f * px),
                end = Offset(x - 3f * px, by - 17f * px),
                strokeWidth = 1.4.dp.toPx(),
            )
            // Tiny blinking signal tip on antenna
            drawCircle(
                color = if (frameA) Color(0xFFE05A4F) else Color(0xFFE8B054),
                radius = 1.8.dp.toPx(),
                center = Offset(x - 3f * px, by - 17.2f * px),
            )
            // Torso & legs (standing steady on watch)
            rect(-1.8f, -9.8f, 4.2f, 5.2f, uniform, by)
            rect(-1.8f, -4.6f, 1.8f, 4.6f, darkUniform, by)
            rect(0.8f, -4.6f, 1.8f, 4.6f, uniform, by)
            rect(-2f, -1.6f, 2.2f, 1.6f, boot, by)
            rect(0.8f, -1.6f, 2.2f, 1.6f, boot, by)
            // Head & helmet
            rect(-0.8f, -12.6f, 3f, 2.8f, skin, by)
            rect(-1.5f, -14.2f, 4.5f, 1.8f, darkUniform, by)
            // Arms lifting binoculars toward sky!
            rect(2f, -10.5f, 2.6f, 1.5f, uniform, by)
            rect(2.2f, -12.4f, 3.2f, 1.8f, Color(0xFF1D242E), by)
            // Subtle pale skyward scan cone from binoculars toward distant БПЛА
            val scanAlpha = if (frameA) 0.16f else 0.08f
            val scanCone = Path().apply {
                moveTo(x + 5.4f * px, by - 11.5f * px)
                lineTo(x + 15f * px, by - 17f * px)
                lineTo(x + 15f * px, by - 7f * px)
                close()
            }
            drawPath(path = scanCone, color = accentColor.copy(alpha = scanAlpha))
            // Tiny hovering quadcopter (БПЛА) silhouette tracked by the observer
            val droneX = x + 12.6f * px
            val droneY = by - 13.8f * px + sin(localPhase * 2f * PI.toFloat()) * 1.1f * px
            drawLine(
                color = Color(0xFFCFDCE8).copy(alpha = 0.9f),
                start = Offset(droneX - 2.3f * px, droneY),
                end = Offset(droneX + 2.3f * px, droneY),
                strokeWidth = 1.1.dp.toPx(),
            )
            drawRect(
                color = Color(0xFF1A222D),
                topLeft = Offset(droneX - 0.9f * px, droneY - 0.5f * px),
                size = Size(1.8f * px, 1.2f * px),
            )
            drawCircle(
                color = if (frameA) Color(0xFFE05A4F) else accentColor,
                radius = 0.9.dp.toPx(),
                center = Offset(droneX, droneY + 0.3f * px),
            )
        }

        WarriorEra.DEFAULT -> {
            // Sleek modern tactical soldier dot badge with bobbing motion
            val bob = sin(localPhase * 2f * PI.toFloat()) * 1.4.dp.toPx()
            val cy = groundY - 12.dp.toPx() + bob
            drawCircle(
                color = accentColor.copy(alpha = 0.25f),
                radius = 11.dp.toPx(),
                center = Offset(x, cy),
            )
            drawCircle(
                color = accentColor,
                radius = 7.dp.toPx(),
                center = Offset(x, cy),
            )
            drawCircle(
                color = Color.White,
                radius = if (isSelf) 2.8.dp.toPx() else 1.8.dp.toPx(),
                center = Offset(x, cy),
            )
            drawLine(
                color = accentColor,
                start = Offset(x, cy + 7.dp.toPx()),
                end = Offset(x, groundY),
                strokeWidth = 2.dp.toPx(),
            )
        }
    }
}

fun DrawScope.drawEraFinishMarker(
    era: WarriorEra,
    finishX: Float,
    topY: Float,
    accentColor: Color,
) {
    when (era) {
        WarriorEra.KNIGHT -> {
            // Castle turret silhouette
            drawRect(color = Color(0xFF7B8594), topLeft = Offset(finishX - 6.dp.toPx(), topY + 2.dp.toPx()), size = Size(12.dp.toPx(), 16.dp.toPx()))
            drawRect(color = Color(0xFF565E6B), topLeft = Offset(finishX - 8.dp.toPx(), topY), size = Size(4.dp.toPx(), 4.dp.toPx()))
            drawRect(color = Color(0xFF565E6B), topLeft = Offset(finishX - 2.dp.toPx(), topY), size = Size(4.dp.toPx(), 4.dp.toPx()))
            drawRect(color = Color(0xFF565E6B), topLeft = Offset(finishX + 4.dp.toPx(), topY), size = Size(4.dp.toPx(), 4.dp.toPx()))
            drawRect(color = Color(0xFFD94A4A), topLeft = Offset(finishX - 1.dp.toPx(), topY - 8.dp.toPx()), size = Size(8.dp.toPx(), 5.dp.toPx()))
        }
        WarriorEra.FUTURE -> {
            // Neon holo-gate ring
            drawRoundRect(
                color = accentColor.copy(alpha = 0.85f),
                topLeft = Offset(finishX - 5.dp.toPx(), topY),
                size = Size(10.dp.toPx(), 18.dp.toPx()),
                cornerRadius = CornerRadius(5.dp.toPx(), 5.dp.toPx()),
                style = androidx.compose.ui.graphics.drawscope.Stroke(width = 2.dp.toPx()),
            )
        }
        WarriorEra.WWII -> {
            // Victory red banner flag
            drawLine(color = Color(0xFFE6C05C), start = Offset(finishX, topY), end = Offset(finishX, topY + 18.dp.toPx()), strokeWidth = 2.dp.toPx())
            val flag = Path().apply {
                moveTo(finishX, topY)
                lineTo(finishX + 12.dp.toPx(), topY + 4.dp.toPx())
                lineTo(finishX, topY + 9.dp.toPx())
                close()
            }
            drawPath(path = flag, color = Color(0xFFE34234))
        }
        WarriorEra.WWI -> {
            // Camp tent triangle
            val tent = Path().apply {
                moveTo(finishX, topY + 2.dp.toPx())
                lineTo(finishX + 9.dp.toPx(), topY + 16.dp.toPx())
                lineTo(finishX - 9.dp.toPx(), topY + 16.dp.toPx())
                close()
            }
            drawPath(path = tent, color = Color(0xFFA39878))
        }
        WarriorEra.VVN -> {
            // Mini barracks rooftop + radio mast + red aviation beacon
            drawRect(color = Color(0xFF3A4B63), topLeft = Offset(finishX - 8.dp.toPx(), topY + 8.dp.toPx()), size = Size(16.dp.toPx(), 10.dp.toPx()))
            drawRect(color = Color(0xFFE8B054), topLeft = Offset(finishX - 4.dp.toPx(), topY + 11.dp.toPx()), size = Size(3.dp.toPx(), 3.dp.toPx()))
            drawRect(color = Color(0xFFE8B054), topLeft = Offset(finishX + 1.dp.toPx(), topY + 11.dp.toPx()), size = Size(3.dp.toPx(), 3.dp.toPx()))
            drawLine(color = accentColor, start = Offset(finishX, topY - 4.dp.toPx()), end = Offset(finishX, topY + 8.dp.toPx()), strokeWidth = 1.6.dp.toPx())
            drawCircle(color = Color(0xFFE05A4F), radius = 2.4.dp.toPx(), center = Offset(finishX, topY - 4.dp.toPx()))
        }
        WarriorEra.PIXEL -> {
            drawRect(color = Color(0xFF42592B), topLeft = Offset(finishX - 7.dp.toPx(), topY + 2.dp.toPx()), size = Size(16.dp.toPx(), 10.dp.toPx()))
            drawRect(color = PixelBezelOuter, topLeft = Offset(finishX - 7.dp.toPx(), topY + 2.dp.toPx()), size = Size(16.dp.toPx(), 1.5.dp.toPx()))
            drawRect(color = PixelLime, topLeft = Offset(finishX - 2.dp.toPx(), topY + 5.dp.toPx()), size = Size(6.dp.toPx(), 4.dp.toPx()))
        }
        WarriorEra.DEFAULT -> Unit
    }
}
