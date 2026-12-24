package com.example.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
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
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.random.Random

private data class EmberSeed(
    val xFraction: Float,
    val startYOffset: Float,
    val speed: Float,
    val radiusDp: Float,
    val driftAmp: Float,
    val driftPhase: Float,
    val baseAlpha: Float,
)

@Composable
fun AmbientEmbersLayer(
    color: Color,
    secondaryColor: Color,
    modifier: Modifier = Modifier,
) {
    val seeds = remember {
        val rng = Random(42)
        List(18) {
            EmberSeed(
                xFraction = rng.nextFloat(),
                startYOffset = rng.nextFloat(),
                speed = 0.55f + rng.nextFloat() * 0.9f,
                radiusDp = 1.4f + rng.nextFloat() * 2.2f,
                driftAmp = 0.015f + rng.nextFloat() * 0.03f,
                driftPhase = rng.nextFloat() * (2f * PI.toFloat()),
                baseAlpha = 0.16f + rng.nextFloat() * 0.28f,
            )
        }
    }

    val transition = rememberInfiniteTransition(label = "ambient_embers")
    val phase by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 12000, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "ember_phase",
    )

    Canvas(modifier = modifier.fillMaxSize()) {
        val w = size.width
        val h = size.height
        if (w <= 0f || h <= 0f) return@Canvas

        seeds.forEachIndexed { index, seed ->
            val progress = (seed.startYOffset + phase * seed.speed) % 1f
            val y = h * (1.05f - progress * 1.1f)
            val sway = sin(progress * 2f * PI.toFloat() * 1.5f + seed.driftPhase) * seed.driftAmp * w
            val x = (seed.xFraction * w + sway).coerceIn(0f, w)
            val edgeFade = when {
                progress < 0.15f -> progress / 0.15f
                progress > 0.85f -> (1f - progress) / 0.15f
                else -> 1f
            }
            val particleColor = if (index % 3 == 0) secondaryColor else color
            val r = seed.radiusDp.dp.toPx()
            drawCircle(
                color = particleColor.copy(alpha = seed.baseAlpha * edgeFade),
                radius = r * 2.1f,
                center = Offset(x, y),
            )
            drawCircle(
                color = particleColor.copy(alpha = (seed.baseAlpha * 1.8f * edgeFade).coerceAtMost(0.9f)),
                radius = r * 0.7f,
                center = Offset(x, y),
            )
        }
    }
}

private data class BurstParticle(
    val angle: Float,
    val speed: Float,
    val sizeDp: Float,
    val colorIndex: Int,
    val gravityFactor: Float,
    val spinOffset: Float,
)

@Composable
fun SaluteBurstOverlay(
    triggerId: Int,
    primaryColor: Color,
    secondaryColor: Color,
    tertiaryColor: Color,
    modifier: Modifier = Modifier,
) {
    val particles = remember(triggerId) {
        if (triggerId == 0) {
            emptyList()
        } else {
            val rng = Random(triggerId * 997 + 13)
            List(42) { i ->
                val baseAngle = (i.toFloat() / 42f) * (2f * PI.toFloat())
                BurstParticle(
                    angle = baseAngle + (rng.nextFloat() - 0.5f) * 0.28f,
                    speed = 0.28f + rng.nextFloat() * 0.72f,
                    sizeDp = 2.0f + rng.nextFloat() * 3.4f,
                    colorIndex = rng.nextInt(4),
                    gravityFactor = 0.18f + rng.nextFloat() * 0.26f,
                    spinOffset = rng.nextFloat() * 6.28f,
                )
            }
        }
    }

    var startNanos by remember(triggerId) { mutableLongStateOf(0L) }
    var elapsedSec by remember(triggerId) { mutableLongStateOf(0L) }
    val durationMs = 1350L

    LaunchedEffect(triggerId) {
        if (triggerId == 0) return@LaunchedEffect
        startNanos = 0L
        elapsedSec = 0L
        while (true) {
            val finished = withFrameNanos { frameNanos ->
                if (startNanos == 0L) startNanos = frameNanos
                val ms = (frameNanos - startNanos) / 1_000_000L
                elapsedSec = ms
                ms >= durationMs
            }
            if (finished) break
        }
    }

    if (triggerId == 0 || elapsedSec >= durationMs) return

    val t = (elapsedSec.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f)
    val palette = listOf(primaryColor, secondaryColor, tertiaryColor, Color.White)

    Canvas(modifier = modifier.fillMaxSize()) {
        val center = Offset(size.width / 2f, size.height / 2f)
        val maxRadius = minOf(size.width, size.height) * 0.56f

        // Crisp expanding flash shockwave
        if (t < 0.65f) {
            val waveT = t / 0.65f
            val waveRadius = maxRadius * (0.12f + waveT * 0.85f)
            drawCircle(
                color = primaryColor.copy(alpha = (1f - waveT) * 0.4f),
                radius = waveRadius,
                center = center,
                style = androidx.compose.ui.graphics.drawscope.Stroke(width = ((1f - waveT) * 5f).dp.toPx()),
            )
        }

        particles.forEach { p ->
            val easedDist = maxRadius * p.speed * (1f - (1f - t) * (1f - t) * (1f - t))
            val gravity = maxRadius * p.gravityFactor * t * t
            val x = center.x + cos(p.angle) * easedDist
            val y = center.y + sin(p.angle) * easedDist + gravity
            val twinkle = 0.72f + 0.28f * sin(t * 22f + p.spinOffset)
            val alpha = ((1f - t) * (1f - t * 0.4f) * twinkle).coerceIn(0f, 1f)
            val color = palette[p.colorIndex].copy(alpha = alpha)
            val r = p.sizeDp.dp.toPx() * (1f - t * 0.45f)

            // Halo
            drawCircle(
                color = color.copy(alpha = alpha * 0.35f),
                radius = r * 2.2f,
                center = Offset(x, y),
            )
            // Core spark
            drawCircle(
                color = color,
                radius = r,
                center = Offset(x, y),
            )
        }
    }
}
