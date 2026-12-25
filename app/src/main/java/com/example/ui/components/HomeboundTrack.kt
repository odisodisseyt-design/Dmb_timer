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
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.ui.theme.JetBrainsMonoFontFamily
import com.example.ui.theme.LocalDmbExtendedColors
import kotlin.math.PI
import kotlin.math.sin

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
    val puffPhase = if (isMoving) {
        val transition = rememberInfiniteTransition(label = "train_chug")
        transition.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 1900, easing = LinearEasing),
                repeatMode = RepeatMode.Restart,
            ),
            label = "smoke_puff",
        ).value
    } else {
        0f
    }

    val primary = MaterialTheme.colorScheme.primary
    val secondary = MaterialTheme.colorScheme.secondary
    val outline = MaterialTheme.colorScheme.outline
    val surfaceColor = MaterialTheme.colorScheme.onSurface
    val ext = LocalDmbExtendedColors.current

    Column(modifier = modifier.fillMaxWidth()) {
        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp),
        ) {
            val padX = 18.dp.toPx()
            val trackStart = padX
            val trackEnd = size.width - padX
            val trackWidth = (trackEnd - trackStart).coerceAtLeast(1f)
            val railY = size.height * 0.72f

            // Railroad sleepers (ties)
            val tieCount = 26
            for (i in 0..tieCount) {
                val tx = trackStart + (i.toFloat() / tieCount) * trackWidth
                val passedTie = (i.toFloat() / tieCount) <= clamped
                drawLine(
                    color = if (passedTie) primary.copy(alpha = 0.55f) else outline.copy(alpha = 0.45f),
                    start = Offset(tx, railY - 3.dp.toPx()),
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
            val trainX = trackStart + clamped * trackWidth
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

            // Animated steam puffs trailing behind the train chimney
            val bob = if (isMoving) sin(puffPhase * 2f * PI.toFloat() * 2f) * 1.1.dp.toPx() else 0f
            val locoCenterX = trainX
            val locoBaseY = railY - 3.dp.toPx() + bob

            if (isMoving) {
                for (i in 0 until 3) {
                    val p = (puffPhase + i * 0.33f) % 1f
                    val px = locoCenterX + 4.dp.toPx() - p * 26.dp.toPx()
                    val py = locoBaseY - 19.dp.toPx() - p * 12.dp.toPx()
                    val pr = (2.4f + p * 4.5f).dp.toPx()
                    drawCircle(
                        color = surfaceColor.copy(alpha = ((1f - p) * 0.32f).coerceAtLeast(0f)),
                        radius = pr,
                        center = Offset(px, py),
                    )
                }
            }

            // Locomotive body (minimalist tactical silhouette)
            drawRoundRect(
                color = primary,
                topLeft = Offset(locoCenterX - 10.dp.toPx(), locoBaseY - 11.dp.toPx()),
                size = Size(20.dp.toPx(), 10.dp.toPx()),
                cornerRadius = CornerRadius(3.dp.toPx(), 3.dp.toPx()),
            )
            // Cab roof
            drawRoundRect(
                color = primary,
                topLeft = Offset(locoCenterX - 9.dp.toPx(), locoBaseY - 17.dp.toPx()),
                size = Size(9.dp.toPx(), 7.dp.toPx()),
                cornerRadius = CornerRadius(2.dp.toPx(), 2.dp.toPx()),
            )
            // Chimney
            drawRoundRect(
                color = primary,
                topLeft = Offset(locoCenterX + 3.dp.toPx(), locoBaseY - 16.dp.toPx()),
                size = Size(4.dp.toPx(), 6.dp.toPx()),
                cornerRadius = CornerRadius(1.dp.toPx(), 1.dp.toPx()),
            )
            // Cab window glow
            drawRoundRect(
                color = Color(0xFF1A211B),
                topLeft = Offset(locoCenterX - 7.dp.toPx(), locoBaseY - 14.5.dp.toPx()),
                size = Size(5.dp.toPx(), 3.5.dp.toPx()),
                cornerRadius = CornerRadius(1.dp.toPx(), 1.dp.toPx()),
            )
            // Headlight beam
            drawCircle(
                color = Color(0xFFFFF3C4).copy(alpha = 0.35f),
                radius = 5.5.dp.toPx(),
                center = Offset(locoCenterX + 11.dp.toPx(), locoBaseY - 6.dp.toPx()),
            )
            drawCircle(
                color = Color(0xFFFFF8DC),
                radius = 1.8.dp.toPx(),
                center = Offset(locoCenterX + 10.dp.toPx(), locoBaseY - 6.dp.toPx()),
            )
            // Wheels
            drawCircle(color = Color(0xFF1A211B), radius = 2.4.dp.toPx(), center = Offset(locoCenterX - 5.5.dp.toPx(), locoBaseY))
            drawCircle(color = Color(0xFF1A211B), radius = 2.4.dp.toPx(), center = Offset(locoCenterX + 5.5.dp.toPx(), locoBaseY))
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
