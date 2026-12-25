package com.example.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/**
 * Спокойный не-процедурный оверлей обратной связи (без случайных искр).
 * Оставлен пустым, чтобы не нагружать экран и не использовать генерацию частиц.
 */
@Suppress("UNUSED_PARAMETER")
@Composable
fun AmbientEmbersLayer(
    color: Color,
    secondaryColor: Color,
    modifier: Modifier = Modifier,
) = Unit

/**
 * Чёткий симметричный радиальный импульс для подтверждения действий (чек-ин / салют)
 * без процедурной генерации случайных частиц.
 */
@Composable
fun SaluteBurstOverlay(
    triggerId: Int,
    primaryColor: Color,
    secondaryColor: Color,
    tertiaryColor: Color,
    modifier: Modifier = Modifier,
) {
    var startNanos by remember(triggerId) { mutableLongStateOf(0L) }
    var elapsedMs by remember(triggerId) { mutableLongStateOf(0L) }
    val durationMs = 760L

    LaunchedEffect(triggerId) {
        if (triggerId == 0) return@LaunchedEffect
        startNanos = 0L
        elapsedMs = 0L
        while (true) {
            val finished = withFrameNanos { frameNanos ->
                if (startNanos == 0L) startNanos = frameNanos
                val ms = (frameNanos - startNanos) / 1_000_000L
                elapsedMs = ms
                ms >= durationMs
            }
            if (finished) break
        }
    }

    if (triggerId == 0 || elapsedMs >= durationMs) return

    val t = (elapsedMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f)
    val easeOut = 1f - (1f - t) * (1f - t) * (1f - t)
    val palette = remember(primaryColor, secondaryColor, tertiaryColor) {
        listOf(primaryColor, secondaryColor, tertiaryColor)
    }
    val rayCount = 12

    Canvas(modifier = modifier.fillMaxSize()) {
        val center = Offset(size.width / 2f, size.height / 2f)
        val maxRadius = minOf(size.width, size.height) * 0.48f

        // Single clean expanding ring
        drawCircle(
            color = primaryColor.copy(alpha = (1f - t) * 0.55f),
            radius = maxRadius * (0.15f + easeOut * 0.85f),
            center = center,
            style = Stroke(width = ((1f - t) * 4f).dp.toPx()),
        )

        // 12 deterministic symmetric rays
        for (i in 0 until rayCount) {
            val angle = (i.toFloat() / rayCount) * (2f * PI.toFloat())
            val inner = maxRadius * (0.18f + easeOut * 0.52f)
            val outer = maxRadius * (0.30f + easeOut * 0.65f)
            val rayColor = palette[i % palette.size].copy(alpha = (1f - t) * 0.85f)
            drawLine(
                color = rayColor,
                start = Offset(center.x + cos(angle) * inner, center.y + sin(angle) * inner),
                end = Offset(center.x + cos(angle) * outer, center.y + sin(angle) * outer),
                strokeWidth = 2.5.dp.toPx(),
                cap = StrokeCap.Round,
            )
        }
    }
}
