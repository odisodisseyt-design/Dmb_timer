package com.example.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.res.imageResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.ui.theme.JetBrainsMonoFontFamily
import com.example.ui.theme.LocalDmbExtendedColors

@Composable
fun HomeboundTrack(
    progress: Float,
    orderFraction: Float,
    passedDays: Long,
    totalDays: Long,
    modifier: Modifier = Modifier,
) {
    val clamped = progress.coerceIn(0f, 1f)
    val isMoving = clamped < 1f
    val animPhase = if (isMoving) {
        val transition = rememberInfiniteTransition(label = "train_chug")
        transition.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = STEAM_LOCOMOTIVE_SPEC.cycleMs, easing = LinearEasing),
                repeatMode = RepeatMode.Restart,
            ),
            label = "loco_frame",
        ).value
    } else {
        0f
    }
    val locoSheet = ImageBitmap.imageResource(id = R.drawable.steam_locomotive_sheet)

    val primary = MaterialTheme.colorScheme.primary
    val secondary = MaterialTheme.colorScheme.secondary
    val outline = MaterialTheme.colorScheme.outline
    val ext = LocalDmbExtendedColors.current

    Column(modifier = modifier.fillMaxWidth()) {
        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(76.dp),
        ) {
            val padX = 16.dp.toPx()
            val trackStart = padX
            val trackEnd = size.width - padX
            val trackWidth = (trackEnd - trackStart).coerceAtLeast(1f)
            val railY = size.height * 0.84f

            val locoHeightDp = 54.dp
            val locoWidthPx = locoHeightDp.toPx() * (STEAM_LOCOMOTIVE_SPEC.frameWidth / STEAM_LOCOMOTIVE_SPEC.frameHeight.toFloat())
            val locoMinX = (locoWidthPx * STEAM_LOCOMOTIVE_SPEC.anchorXFraction).coerceAtLeast(trackStart)
            val locoMaxX = (size.width - locoWidthPx * (1f - STEAM_LOCOMOTIVE_SPEC.anchorXFraction)).coerceAtMost(trackEnd).coerceAtLeast(locoMinX)
            val trainX = locoMinX + clamped * (locoMaxX - locoMinX)

            // Railroad sleepers (ties)
            val tieCount = 28
            for (i in 0..tieCount) {
                val tx = trackStart + (i.toFloat() / tieCount) * trackWidth
                val passedTie = tx <= trainX
                drawLine(
                    color = if (passedTie) primary.copy(alpha = 0.55f) else outline.copy(alpha = 0.45f),
                    start = Offset(tx, railY - 2.5.dp.toPx()),
                    end = Offset(tx, railY + 5.dp.toPx()),
                    strokeWidth = 2.dp.toPx(),
                    cap = StrokeCap.Round,
                )
            }

            // Base rail
            drawLine(
                color = outline.copy(alpha = 0.55f),
                start = Offset(trackStart, railY),
                end = Offset(trackEnd, railY),
                strokeWidth = 3.dp.toPx(),
                cap = StrokeCap.Round,
            )

            // Active traveled rail
            drawLine(
                color = primary,
                start = Offset(trackStart, railY),
                end = Offset(trainX, railY),
                strokeWidth = 3.5.dp.toPx(),
                cap = StrokeCap.Round,
            )

            // Station markers: Equator (50%) and Order
            val eqX = trackStart + 0.5f * trackWidth
            drawCircle(
                color = if (clamped >= 0.5f) ext.success else secondary.copy(alpha = 0.85f),
                radius = 4.dp.toPx(),
                center = Offset(eqX, railY),
            )
            val orderX = trackStart + orderFraction.coerceIn(0.05f, 0.95f) * trackWidth
            drawCircle(
                color = if (clamped >= orderFraction) ext.success else ext.goldAccent.copy(alpha = 0.85f),
                radius = 4.dp.toPx(),
                center = Offset(orderX, railY),
            )

            // Start & Home station nodes
            drawCircle(
                color = secondary,
                radius = 4.5.dp.toPx(),
                center = Offset(trackStart, railY),
            )
            drawCircle(
                color = if (clamped >= 1f) ext.success else primary,
                radius = 5.5.dp.toPx(),
                center = Offset(trackEnd, railY),
            )
            drawCircle(
                color = Color.White,
                radius = 2.dp.toPx(),
                center = Offset(trackEnd, railY),
            )

            // Subtle contact shadow & warm headlamp glow ahead of locomotive
            drawOval(
                color = Color.Black.copy(alpha = 0.30f),
                topLeft = Offset(trainX - locoWidthPx * 0.44f, railY - 2.dp.toPx()),
                size = Size(locoWidthPx * 0.84f, 4.dp.toPx()),
            )
            drawCircle(
                color = Color(0xFFFFF3C4).copy(alpha = 0.28f),
                radius = 8.dp.toPx(),
                center = Offset(trainX + locoWidthPx * 0.30f, railY - locoHeightDp.toPx() * 0.34f),
            )

            // Animated 15-frame steam locomotive sprite
            drawSpriteSheetFrame(
                sheet = locoSheet,
                spec = STEAM_LOCOMOTIVE_SPEC,
                x = trainX,
                groundY = railY,
                localPhase = animPhase,
                targetHeightDp = locoHeightDp,
                filterQuality = FilterQuality.Low,
            )
        }

        Spacer(modifier = Modifier.height(2.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = "ПРИЗЫВ",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
            )
            Text(
                text = "МАРШРУТ $passedDays/$totalDays КМ",
                style = MaterialTheme.typography.labelSmall.copy(
                    fontFamily = JetBrainsMonoFontFamily,
                    fontWeight = FontWeight.SemiBold,
                ),
                color = MaterialTheme.colorScheme.primary,
                maxLines = 1,
            )
            Text(
                text = "ДОМ",
                style = MaterialTheme.typography.labelSmall,
                color = if (clamped >= 1f) ext.success else MaterialTheme.colorScheme.primary,
                maxLines = 1,
            )
        }
    }
}
