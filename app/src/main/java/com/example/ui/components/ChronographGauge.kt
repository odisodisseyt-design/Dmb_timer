package com.example.ui.components

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.DialStyle
import com.example.domain.ServiceStatus
import com.example.ui.theme.JetBrainsMonoFontFamily
import com.example.ui.theme.LocalDmbExtendedColors
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.sin

private enum class CenterReadoutMode {
    PERCENT,
    DAYS_LEFT,
    WEEKS_LEFT,
    HOURS_LEFT,
}

@Composable
fun ChronographGauge(
    progress: Float,
    orderFraction: Float,
    percentText: String,
    passedDays: Long,
    remainingDays: Long,
    remainingWeeks: Long,
    remainingHoursTotal: Long,
    totalDays: Long,
    clockSecond: Int,
    status: ServiceStatus,
    dialStyle: DialStyle,
    saluteBurstTrigger: Int,
    onGaugeTap: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val haptic = LocalHapticFeedback.current
    var centerModeIndex by remember { mutableIntStateOf(0) }
    val centerMode = CenterReadoutMode.entries[centerModeIndex % CenterReadoutMode.entries.size]

    val animatedProgress by animateFloatAsState(
        targetValue = progress.coerceIn(0f, 1f),
        animationSpec = spring(
            dampingRatio = Spring.DampingRatioNoBouncy,
            stiffness = Spring.StiffnessLow,
        ),
        label = "dmb_progress_arc",
    )

    val shouldPulse = status != ServiceStatus.COMPLETED
    val shouldSweep = dialStyle == DialStyle.RADAR

    val radarSweepAngle = if (shouldSweep) {
        val sweepTransition = rememberInfiniteTransition(label = "dial_radar_sweep")
        sweepTransition.animateFloat(
            initialValue = 0f,
            targetValue = 360f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 4800, easing = LinearEasing),
                repeatMode = RepeatMode.Restart,
            ),
            label = "radar_sweep",
        ).value
    } else {
        0f
    }

    val pulseScale: Float
    val pulseAlpha: Float
    if (shouldPulse) {
        val pulseTransition = rememberInfiniteTransition(label = "dial_pulse")
        pulseScale = pulseTransition.animateFloat(
            initialValue = 0.85f,
            targetValue = 1.65f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 1600, easing = LinearEasing),
                repeatMode = RepeatMode.Restart,
            ),
            label = "beacon_pulse",
        ).value
        pulseAlpha = pulseTransition.animateFloat(
            initialValue = 0.55f,
            targetValue = 0f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 1600, easing = LinearEasing),
                repeatMode = RepeatMode.Restart,
            ),
            label = "beacon_alpha",
        ).value
    } else {
        pulseScale = 1f
        pulseAlpha = 0f
    }

    val diamondPath = remember { Path() }

    val primaryColor = MaterialTheme.colorScheme.primary
    val secondaryColor = MaterialTheme.colorScheme.secondary
    val tertiaryColor = MaterialTheme.colorScheme.tertiary
    val surfaceHigh = MaterialTheme.colorScheme.surfaceContainerHigh
    val outlineColor = MaterialTheme.colorScheme.outline
    val ext = LocalDmbExtendedColors.current
    val trackColor = ext.ringTrack

    val arcAccent = if (status == ServiceStatus.COMPLETED) ext.success else primaryColor

    val (caption, bigValue, subValue) = when {
        status == ServiceStatus.COMPLETED -> Triple(
            "ДОМА!",
            "100%",
            "ДЕМБЕЛЬ СОСТОЯЛСЯ",
        )
        centerMode == CenterReadoutMode.PERCENT -> Triple(
            if (status == ServiceStatus.BEFORE_SERVICE) "ДО ПРИЗЫВА" else "ПРОЙДЕНО",
            percentText,
            "$passedDays / $totalDays СУТ",
        )
        centerMode == CenterReadoutMode.DAYS_LEFT -> Triple(
            "ОСТАЛОСЬ",
            "$remainingDays",
            "СУТОК ДО ДОМА",
        )
        centerMode == CenterReadoutMode.WEEKS_LEFT -> Triple(
            "В НЕДЕЛЯХ",
            "$remainingWeeks",
            "НЕД. / БАНЬ ОСТАЛОСЬ",
        )
        else -> Triple(
            "В ЧАСАХ",
            remainingHoursTotal.toString(),
            "ЧАСОВ ДО ДМБ",
        )
    }

    val interactionSource = remember { MutableInteractionSource() }

    Box(
        modifier = modifier
            .widthIn(max = 304.dp)
            .aspectRatio(1f)
            .clip(CircleShape)
            .clickable(
                interactionSource = interactionSource,
                indication = null,
            ) {
                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                centerModeIndex = (centerModeIndex + 1) % CenterReadoutMode.entries.size
                onGaugeTap()
            }
            .testTag("chronograph_gauge"),
        contentAlignment = Alignment.Center,
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val canvasMin = minOf(size.width, size.height)
            val center = Offset(size.width / 2f, size.height / 2f)
            val outerRadius = canvasMin * 0.485f
            val dialRadius = canvasMin * 0.405f
            val innerRingRadius = canvasMin * 0.34f
            val arcStroke = canvasMin * 0.048f

            // Ambient radial glow behind dial
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        arcAccent.copy(alpha = if (dialStyle == DialStyle.RADAR) 0.22f else 0.14f),
                        Color.Transparent,
                    ),
                    center = center,
                    radius = outerRadius,
                ),
                radius = outerRadius,
                center = center,
            )

            when (dialStyle) {
                DialStyle.CHRONO -> drawChronoDial(
                    center = center,
                    outerRadius = outerRadius,
                    dialRadius = dialRadius,
                    innerRingRadius = innerRingRadius,
                    arcStroke = arcStroke,
                    progress = animatedProgress,
                    orderFraction = orderFraction,
                    clockSecond = clockSecond,
                    arcAccent = arcAccent,
                    secondaryColor = secondaryColor,
                    tertiaryColor = tertiaryColor,
                    surfaceHigh = surfaceHigh,
                    outlineColor = outlineColor,
                    trackColor = trackColor,
                    pulseScale = pulseScale,
                    pulseAlpha = pulseAlpha,
                    diamondPath = diamondPath,
                )

                DialStyle.RADAR -> drawRadarDial(
                    center = center,
                    outerRadius = outerRadius,
                    dialRadius = dialRadius,
                    progress = animatedProgress,
                    sweepAngle = radarSweepAngle,
                    arcAccent = arcAccent,
                    secondaryColor = secondaryColor,
                    outlineColor = outlineColor,
                    surfaceHigh = surfaceHigh,
                    pulseScale = pulseScale,
                    pulseAlpha = pulseAlpha,
                )

                DialStyle.SEGMENTS -> drawSegmentedDial(
                    center = center,
                    outerRadius = outerRadius,
                    dialRadius = dialRadius,
                    innerRingRadius = innerRingRadius,
                    progress = animatedProgress,
                    arcAccent = arcAccent,
                    secondaryColor = secondaryColor,
                    tertiaryColor = tertiaryColor,
                    trackColor = trackColor,
                    outlineColor = outlineColor,
                    surfaceHigh = surfaceHigh,
                    pulseAlpha = pulseAlpha,
                )
            }
        }

        // Golden Salute Particle Burst on top of dial
        SaluteBurstOverlay(
            triggerId = saluteBurstTrigger,
            primaryColor = primaryColor,
            secondaryColor = ext.success,
            tertiaryColor = tertiaryColor,
        )

        Column(
            modifier = Modifier.padding(horizontal = 36.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Text(
                text = caption,
                style = MaterialTheme.typography.labelSmall,
                color = arcAccent,
                letterSpacing = 1.6.sp,
            )
            Spacer(modifier = Modifier.height(4.dp))
            AnimatedContent(
                targetState = bigValue,
                transitionSpec = {
                    (fadeIn(tween(220)) + scaleIn(initialScale = 0.88f)) togetherWith
                        (fadeOut(tween(150)) + scaleOut(targetScale = 1.08f))
                },
                label = "gauge_center_readout",
            ) { value ->
                Text(
                    text = value,
                    style = MaterialTheme.typography.displaySmall.copy(
                        fontFamily = JetBrainsMonoFontFamily,
                        fontWeight = FontWeight.Bold,
                        fontSize = if (value.length >= 6) 28.sp else 34.sp,
                        letterSpacing = (-1).sp,
                    ),
                    color = MaterialTheme.colorScheme.onSurface,
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                )
            }
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = subValue,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                maxLines = 1,
            )
            if (status != ServiceStatus.COMPLETED) {
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = "нажми на циферблат",
                    style = MaterialTheme.typography.bodySmall.copy(fontSize = 10.sp),
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.58f),
                )
            }
        }
    }
}

private fun DrawScope.drawChronoDial(
    center: Offset,
    outerRadius: Float,
    dialRadius: Float,
    innerRingRadius: Float,
    arcStroke: Float,
    progress: Float,
    orderFraction: Float,
    clockSecond: Int,
    arcAccent: Color,
    secondaryColor: Color,
    tertiaryColor: Color,
    surfaceHigh: Color,
    outlineColor: Color,
    trackColor: Color,
    pulseScale: Float,
    pulseAlpha: Float,
    diamondPath: Path,
) {
    // 60 precision ticks
    for (i in 0 until 60) {
        val isQuarter = i % 15 == 0
        val isMajor = i % 5 == 0
        val isSecondHand = i == clockSecond
        val angleRad = ((i * 6f) - 90f) * (PI / 180.0)
        val tickOuter = outerRadius
        val tickInner = when {
            isQuarter -> outerRadius - size.minDimension * 0.038f
            isMajor -> outerRadius - size.minDimension * 0.025f
            else -> outerRadius - size.minDimension * 0.013f
        }
        val start = Offset(
            x = center.x + (cos(angleRad) * tickInner).toFloat(),
            y = center.y + (sin(angleRad) * tickInner).toFloat(),
        )
        val end = Offset(
            x = center.x + (cos(angleRad) * tickOuter).toFloat(),
            y = center.y + (sin(angleRad) * tickOuter).toFloat(),
        )
        val isPassedTick = (i / 60f) <= progress && progress > 0f
        drawLine(
            color = when {
                isSecondHand -> Color.White
                isPassedTick -> arcAccent.copy(alpha = if (isMajor) 0.95f else 0.55f)
                isQuarter -> outlineColor
                else -> outlineColor.copy(alpha = 0.42f)
            },
            start = start,
            end = end,
            strokeWidth = when {
                isSecondHand -> 3.2.dp.toPx()
                isQuarter -> 3.dp.toPx()
                isMajor -> 2.dp.toPx()
                else -> 1.2.dp.toPx()
            },
            cap = StrokeCap.Round,
        )
    }

    // Inner recessed dial plate
    drawCircle(
        color = surfaceHigh.copy(alpha = 0.35f),
        radius = innerRingRadius,
        center = center,
    )
    drawCircle(
        color = outlineColor.copy(alpha = 0.35f),
        radius = innerRingRadius,
        center = center,
        style = Stroke(width = 1.dp.toPx()),
    )

    // Tiny diamond milestone pips at 50% (Equator) & Order date
    val d = 4.dp.toPx()
    for (idx in 0..1) {
        val mark = if (idx == 0) 0.5f else orderFraction
        val angleRad = (-90f + mark * 360f) * (PI / 180.0)
        val px = center.x + (cos(angleRad) * innerRingRadius).toFloat()
        val py = center.y + (sin(angleRad) * innerRingRadius).toFloat()
        diamondPath.reset()
        diamondPath.moveTo(px, py - d)
        diamondPath.lineTo(px + d, py)
        diamondPath.lineTo(px, py + d)
        diamondPath.lineTo(px - d, py)
        diamondPath.close()
        drawPath(
            path = diamondPath,
            color = if (progress >= mark) arcAccent else outlineColor,
        )
    }

    // Track ring
    val arcTopLeft = Offset(center.x - dialRadius, center.y - dialRadius)
    val arcSize = Size(dialRadius * 2f, dialRadius * 2f)
    drawArc(
        color = trackColor,
        startAngle = -90f,
        sweepAngle = 360f,
        useCenter = false,
        topLeft = arcTopLeft,
        size = arcSize,
        style = Stroke(width = arcStroke, cap = StrokeCap.Round),
    )

    // Active progress arc
    if (progress > 0.001f) {
        val sweep = (progress * 360f).coerceAtLeast(1.5f)
        drawArc(
            brush = Brush.sweepGradient(
                colors = listOf(
                    secondaryColor,
                    arcAccent,
                    tertiaryColor.copy(alpha = 0.9f),
                    secondaryColor,
                ),
                center = center,
            ),
            startAngle = -90f,
            sweepAngle = sweep,
            useCenter = false,
            topLeft = arcTopLeft,
            size = arcSize,
            style = Stroke(width = arcStroke, cap = StrokeCap.Round),
        )

        val endAngleRad = (-90f + sweep) * (PI / 180.0)
        val tip = Offset(
            x = center.x + (cos(endAngleRad) * dialRadius).toFloat(),
            y = center.y + (sin(endAngleRad) * dialRadius).toFloat(),
        )
        // Breathing sonar pulse ring
        drawCircle(
            color = arcAccent.copy(alpha = pulseAlpha),
            radius = arcStroke * pulseScale,
            center = tip,
            style = Stroke(width = 2.dp.toPx()),
        )
        drawCircle(
            color = arcAccent.copy(alpha = 0.28f),
            radius = arcStroke * 1.1f,
            center = tip,
        )
        drawCircle(
            color = Color.White,
            radius = arcStroke * 0.34f,
            center = tip,
        )
    }
}

private fun DrawScope.drawRadarDial(
    center: Offset,
    outerRadius: Float,
    dialRadius: Float,
    progress: Float,
    sweepAngle: Float,
    arcAccent: Color,
    secondaryColor: Color,
    outlineColor: Color,
    surfaceHigh: Color,
    pulseScale: Float,
    pulseAlpha: Float,
) {
    // Dark sonar plate
    drawCircle(
        color = surfaceHigh.copy(alpha = 0.3f),
        radius = outerRadius,
        center = center,
    )

    // Concentric range rings
    for (idx in 0..3) {
        val factor = when (idx) {
            0 -> 0.32f
            1 -> 0.54f
            2 -> 0.76f
            else -> 0.96f
        }
        drawCircle(
            color = if (idx == 3) arcAccent.copy(alpha = 0.45f) else outlineColor.copy(alpha = 0.42f),
            radius = outerRadius * factor,
            center = center,
            style = Stroke(width = if (idx == 3) 1.8.dp.toPx() else 1.dp.toPx()),
        )
    }

    // Crosshairs
    drawLine(
        color = outlineColor.copy(alpha = 0.35f),
        start = Offset(center.x - outerRadius * 0.96f, center.y),
        end = Offset(center.x + outerRadius * 0.96f, center.y),
        strokeWidth = 1.dp.toPx(),
    )
    drawLine(
        color = outlineColor.copy(alpha = 0.35f),
        start = Offset(center.x, center.y - outerRadius * 0.96f),
        end = Offset(center.x, center.y + outerRadius * 0.96f),
        strokeWidth = 1.dp.toPx(),
    )

    // Rotating sonar sweep sector
    rotate(degrees = sweepAngle - 90f, pivot = center) {
        drawArc(
            brush = Brush.sweepGradient(
                0.0f to Color.Transparent,
                0.80f to Color.Transparent,
                0.98f to arcAccent.copy(alpha = 0.28f),
                1.0f to arcAccent.copy(alpha = 0.55f),
                center = center,
            ),
            startAngle = 0f,
            sweepAngle = 360f,
            useCenter = true,
            topLeft = Offset(center.x - outerRadius * 0.96f, center.y - outerRadius * 0.96f),
            size = Size(outerRadius * 1.92f, outerRadius * 1.92f),
        )
        drawLine(
            color = arcAccent.copy(alpha = 0.9f),
            start = center,
            end = Offset(center.x + outerRadius * 0.96f, center.y),
            strokeWidth = 2.dp.toPx(),
            cap = StrokeCap.Round,
        )
    }

    // Subtle progress arc around outer ring
    if (progress > 0.001f) {
        drawArc(
            color = arcAccent.copy(alpha = 0.85f),
            startAngle = -90f,
            sweepAngle = (progress * 360f).coerceAtLeast(2f),
            useCenter = false,
            topLeft = Offset(center.x - dialRadius, center.y - dialRadius),
            size = Size(dialRadius * 2f, dialRadius * 2f),
            style = Stroke(width = 4.dp.toPx(), cap = StrokeCap.Round),
        )
    }

    // Target blip dot representing DMB progress angle
    val targetAngleRad = (-90f + progress * 360f) * (PI / 180.0)
    val blip = Offset(
        x = center.x + (cos(targetAngleRad) * dialRadius).toFloat(),
        y = center.y + (sin(targetAngleRad) * dialRadius).toFloat(),
    )
    drawCircle(
        color = secondaryColor.copy(alpha = pulseAlpha),
        radius = 12.dp.toPx() * pulseScale,
        center = blip,
        style = Stroke(width = 1.6.dp.toPx()),
    )
    drawCircle(
        color = arcAccent,
        radius = 5.5.dp.toPx(),
        center = blip,
    )
    drawCircle(
        color = Color.White,
        radius = 2.2.dp.toPx(),
        center = blip,
    )
}

private fun DrawScope.drawSegmentedDial(
    center: Offset,
    outerRadius: Float,
    dialRadius: Float,
    innerRingRadius: Float,
    progress: Float,
    arcAccent: Color,
    secondaryColor: Color,
    tertiaryColor: Color,
    trackColor: Color,
    outlineColor: Color,
    surfaceHigh: Color,
    pulseAlpha: Float,
) {
    // Inner tactical plate
    drawCircle(
        color = surfaceHigh.copy(alpha = 0.36f),
        radius = innerRingRadius,
        center = center,
    )
    drawCircle(
        color = outlineColor.copy(alpha = 0.35f),
        radius = innerRingRadius,
        center = center,
        style = Stroke(width = 1.dp.toPx()),
    )

    val totalSegments = 36
    val litCount = floor(progress * totalSegments).toInt().coerceIn(0, totalSegments)
    val innerSeg = dialRadius - 9.dp.toPx()
    val outerSeg = outerRadius - 3.dp.toPx()

    for (i in 0 until totalSegments) {
        val angleRad = ((i * (360f / totalSegments)) - 90f) * (PI / 180.0)
        val start = Offset(
            x = center.x + (cos(angleRad) * innerSeg).toFloat(),
            y = center.y + (sin(angleRad) * innerSeg).toFloat(),
        )
        val end = Offset(
            x = center.x + (cos(angleRad) * outerSeg).toFloat(),
            y = center.y + (sin(angleRad) * outerSeg).toFloat(),
        )
        val isLit = i < litCount
        val isActiveEdge = i == litCount && progress < 1f
        val segColor = when {
            isLit && i.toFloat() / totalSegments < 0.33f -> secondaryColor
            isLit && i.toFloat() / totalSegments < 0.75f -> arcAccent
            isLit -> tertiaryColor
            isActiveEdge -> arcAccent.copy(alpha = 0.35f + pulseAlpha)
            else -> trackColor
        }
        drawLine(
            color = segColor,
            start = start,
            end = end,
            strokeWidth = 6.5.dp.toPx(),
            cap = StrokeCap.Round,
        )
    }
}
