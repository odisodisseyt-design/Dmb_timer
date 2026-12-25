package com.example.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.example.R
import com.example.domain.DmbSnapshot
import com.example.domain.ServiceStatus
import com.example.ui.theme.PixelBezelInner
import com.example.ui.theme.PixelBezelOuter
import com.example.ui.theme.PixelLime
import com.example.ui.theme.PixelLimeDark
import com.example.ui.theme.PixelSunsetAmber
import com.example.ui.theme.PressStart2PFontFamily

@Composable
fun PixelHeroSceneCard(
    snapshot: DmbSnapshot,
    profileSubtitle: String,
    onShare: () -> Unit,
    onOpenProfile: () -> Unit,
    onFireSalute: () -> Unit,
    saluteTriggerId: Int,
    modifier: Modifier = Modifier,
) {
    val previewPainter = if (LocalInspectionMode.current) {
        painterResource(R.drawable.img_pixel_theme_scene)
    } else {
        null
    }

    val dots = if (snapshot.status != ServiceStatus.COMPLETED) {
        val transition = rememberInfiniteTransition(label = "pixel_loading_dots")
        val dotPhase by transition.animateFloat(
            initialValue = 0f,
            targetValue = 3f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 1500, easing = LinearEasing),
                repeatMode = RepeatMode.Restart,
            ),
            label = "dots_phase",
        )
        when (dotPhase.toInt()) {
            0 -> "."
            1 -> ".."
            else -> "..."
        }
    } else {
        ""
    }

    val percentInt = (snapshot.progressFraction * 100f).toInt().coerceIn(0, 100)
    val statusWord = when (snapshot.status) {
        ServiceStatus.BEFORE_SERVICE -> "ОЖИДАНИЕ$dots"
        ServiceStatus.IN_SERVICE -> "СЛУЖБА$dots"
        ServiceStatus.COMPLETED -> "ДОМА! 100%"
    }

    Box(modifier = modifier.fillMaxWidth()) {
        // Hard 16-bit offset drop shadow
        Box(
            modifier = Modifier
                .matchParentSize()
                .padding(start = 4.dp, top = 4.dp)
                .background(PixelBezelOuter, RoundedCornerShape(2.dp)),
        )

        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(end = 4.dp, bottom = 4.dp)
                .clip(RoundedCornerShape(2.dp))
                .clickable(onClick = onFireSalute)
                .testTag("pixel_hero_scene_card"),
            shape = RoundedCornerShape(2.dp),
            color = Color(0xFF1F1B26),
            border = BorderStroke(2.dp, PixelBezelOuter),
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .aspectRatio(1672f / 696f),
                ) {
                    AsyncImage(
                        model = R.drawable.img_pixel_theme_scene,
                        contentDescription = "Пиксельная сцена: солдат бежит к знаку ДМБ Таймер на закате",
                        placeholder = previewPainter,
                        error = previewPainter,
                        contentScale = ContentScale.Crop,
                        filterQuality = FilterQuality.None,
                        modifier = Modifier.fillMaxSize(),
                    )

                    // Top subtle vignette for crisp utility icons
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(54.dp)
                            .background(
                                Brush.verticalGradient(
                                    colors = listOf(Color(0xA614111B), Color.Transparent),
                                )
                            ),
                    )

                    // Top action bar
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 6.dp, vertical = 2.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Surface(
                            color = Color(0xD9191622),
                            border = BorderStroke(1.5.dp, PixelSunsetAmber.copy(alpha = 0.85f)),
                            shape = RoundedCornerShape(2.dp),
                            modifier = Modifier.padding(start = 4.dp),
                        ) {
                            Text(
                                text = snapshot.draftSeasonLabel,
                                style = MaterialTheme.typography.labelSmall.copy(
                                    fontFamily = PressStart2PFontFamily,
                                    fontSize = 8.sp,
                                ),
                                color = PixelSunsetAmber,
                                modifier = Modifier.padding(horizontal = 7.dp, vertical = 5.dp),
                            )
                        }

                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(
                                onClick = onOpenProfile,
                                modifier = Modifier.testTag("pixel_settings_button"),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Tune,
                                    contentDescription = "Настроить даты и профиль",
                                    tint = Color(0xFFF6F1E6),
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                            IconButton(
                                onClick = onShare,
                                modifier = Modifier.testTag("pixel_share_button"),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Share,
                                    contentDescription = "Поделиться прогрессом",
                                    tint = Color(0xFFF6F1E6),
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                        }
                    }

                    // Salute particles explode across the sunset sky on tap!
                    SaluteBurstOverlay(
                        triggerId = saluteTriggerId,
                        primaryColor = PixelLime,
                        secondaryColor = PixelSunsetAmber,
                        tertiaryColor = Color(0xFFE85A4F),
                    )
                }

                // Chunky 16-bit live loading bar footer (replaces static baked-in bar)
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(
                            Brush.verticalGradient(
                                colors = listOf(Color(0xFF2B2B24), Color(0xFF1A1918)),
                            )
                        )
                        .border(width = 1.dp, color = Color(0xFF3E3D34))
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = statusWord,
                            style = MaterialTheme.typography.labelLarge.copy(
                                fontFamily = PressStart2PFontFamily,
                                fontSize = 11.sp,
                            ),
                            color = Color(0xFFF4F2EA),
                            maxLines = 1,
                        )
                        Text(
                            text = "$percentInt%",
                            style = MaterialTheme.typography.labelLarge.copy(
                                fontFamily = PressStart2PFontFamily,
                                fontSize = 12.sp,
                            ),
                            color = PixelLime,
                            maxLines = 1,
                        )
                    }

                    PixelRetroBar(
                        progress = snapshot.progressFraction,
                        height = 24.dp,
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = profileSubtitle,
                            style = MaterialTheme.typography.bodySmall,
                            color = Color(0xFFC4BFA9),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        Text(
                            text = "${snapshot.passedDays}/${snapshot.totalDays} СУТ",
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontFamily = PressStart2PFontFamily,
                                fontSize = 8.sp,
                            ),
                            color = PixelSunsetAmber,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun PixelRetroBar(
    progress: Float,
    modifier: Modifier = Modifier,
    height: Dp = 20.dp,
    fillColor: Color = PixelLime,
    fillShadowColor: Color = PixelLimeDark,
) {
    val clamped = progress.coerceIn(0f, 1f)
    val stripeShift = if (clamped in 0.001f..0.999f) {
        val transition = rememberInfiniteTransition(label = "pixel_bar_stripes")
        transition.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 1200, easing = LinearEasing),
                repeatMode = RepeatMode.Restart,
            ),
            label = "stripe_shift",
        ).value
    } else {
        0f
    }
    val stripePath = remember { Path() }

    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .background(PixelBezelOuter, RoundedCornerShape(2.dp))
            .padding(2.dp)
            .background(PixelBezelInner, RoundedCornerShape(1.dp))
            .padding(2.dp)
            .background(PixelBezelOuter, RoundedCornerShape(1.dp))
            .padding(1.5.dp),
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            drawRect(color = Color(0xFF0A0C09), size = size)

            val fillW = w * clamped
            if (fillW > 2f) {
                // Base lime fill
                drawRect(color = fillColor, size = Size(fillW, h))
                // Top bright pixel gloss line
                drawRect(
                    color = Color(0xFFC8FF7A),
                    topLeft = Offset.Zero,
                    size = Size(fillW, h * 0.24f),
                )
                // Bottom shadow strip
                drawRect(
                    color = fillShadowColor,
                    topLeft = Offset(0f, h * 0.72f),
                    size = Size(fillW, h * 0.28f),
                )

                // Animated diagonal retro gleam stripes clipped to filled width
                val stripeW = 14.dp.toPx()
                val period = stripeW * 2f
                val offsetX = stripeShift * period
                var x = -period + offsetX
                while (x < fillW + period) {
                    val sx = x.coerceIn(0f, fillW)
                    val ex = (x + stripeW * 0.55f).coerceIn(0f, fillW)
                    val slant = h * 0.45f
                    val bx = (x - slant).coerceIn(0f, fillW)
                    val bex = (x + stripeW * 0.55f - slant).coerceIn(0f, fillW)
                    stripePath.reset()
                    stripePath.moveTo(sx, 0f)
                    stripePath.lineTo(ex, 0f)
                    stripePath.lineTo(bex, h)
                    stripePath.lineTo(bx, h)
                    stripePath.close()
                    drawPath(path = stripePath, color = Color.White.copy(alpha = 0.16f))
                    x += period
                }

                // Crisp chunky block separators every ~10%
                for (i in 1..9) {
                    val dx = w * (i / 10f)
                    if (dx < fillW) {
                        drawLine(
                            color = Color(0x550C0F0A),
                            start = Offset(dx, 0f),
                            end = Offset(dx, h),
                            strokeWidth = 1.5.dp.toPx(),
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun PixelRunnerTrack(
    progress: Float,
    passedDays: Long,
    totalDays: Long,
    modifier: Modifier = Modifier,
) {
    val clamped = progress.coerceIn(0f, 1f)
    val isRunning = clamped < 1f
    val animPhase = if (isRunning) {
        val transition = rememberInfiniteTransition(label = "pixel_runner")
        transition.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 460, easing = LinearEasing),
                repeatMode = RepeatMode.Restart,
            ),
            label = "runner_frame",
        ).value
    } else {
        0f
    }
    val frameA = animPhase < 0.5f

    Column(modifier = modifier.fillMaxWidth()) {
        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp),
        ) {
            val px = 2.6.dp.toPx()
            val groundY = size.height - px * 4f
            val startX = 16.dp.toPx()
            val endX = size.width - 24.dp.toPx()
            val runnerX = startX + clamped * (endX - startX).coerceAtLeast(1f)

            // Pixel ground road & grass strip
            drawRect(
                color = Color(0xFF3E3B35),
                topLeft = Offset(0f, groundY),
                size = Size(size.width, px * 4f),
            )
            // Traveled lime strip along ground
            drawRect(
                color = PixelLime,
                topLeft = Offset(0f, groundY),
                size = Size(runnerX, px * 1.4f),
            )
            // Unreached sunset dash strip
            drawRect(
                color = PixelSunsetAmber.copy(alpha = 0.45f),
                topLeft = Offset(runnerX, groundY),
                size = Size((size.width - runnerX).coerceAtLeast(0f), px * 1.2f),
            )

            // Pixel goal sign post on right ("ДМБ")
            drawRect(
                color = Color(0xFF7B7366),
                topLeft = Offset(endX + px * 2f, groundY - px * 11f),
                size = Size(px * 1.5f, px * 11f),
            )
            drawRect(
                color = Color(0xFF3B4D2B),
                topLeft = Offset(endX - px * 3f, groundY - px * 14f),
                size = Size(px * 11f, px * 6f),
            )
            drawRect(
                color = PixelBezelOuter,
                topLeft = Offset(endX - px * 3f, groundY - px * 14f),
                size = Size(px * 11f, px),
            )
            drawRect(
                color = PixelLime,
                topLeft = Offset(endX + px * 1f, groundY - px * 12f),
                size = Size(px * 3f, px * 2f),
            )

            // Dust puffs behind soldier boots
            val dustShift = animPhase * 12.dp.toPx()
            drawRect(
                color = Color(0xFFD9C7A7).copy(alpha = 0.65f * (1f - animPhase)),
                topLeft = Offset(runnerX - px * 5f - dustShift, groundY - px * 2.5f),
                size = Size(px * 2.5f, px * 2f),
            )
            drawRect(
                color = Color(0xFFD9C7A7).copy(alpha = 0.45f * (1f - animPhase)),
                topLeft = Offset(runnerX - px * 8f - dustShift, groundY - px * 4f),
                size = Size(px * 2f, px * 2f),
            )

            // Draw blocky 16-bit running soldier silhouette
            val bob = if (frameA) -px * 1f else 0f
            val baseY = groundY + bob
            fun p(ox: Float, oy: Float, w: Float, h: Float, c: Color) {
                drawRect(
                    color = c,
                    topLeft = Offset(runnerX + ox * px, baseY + oy * px),
                    size = Size(w * px, h * px),
                )
            }

            val olive = Color(0xFF5D7A32)
            val oliveDark = Color(0xFF3E5220)
            val skin = Color(0xFFE0A986)
            val boot = Color(0xFF1A191A)
            val pack = Color(0xFF47572A)

            // Backpack
            p(-4f, -10f, 3f, 5f, pack)
            // Torso
            p(-1f, -10f, 4f, 5f, olive)
            // Russian flag tiny arm patch
            p(0f, -9f, 1.5f, 0.7f, Color.White)
            p(0f, -8.3f, 1.5f, 0.7f, Color(0xFF1F54C7))
            p(0f, -7.6f, 1.5f, 0.7f, Color(0xFFD6302B))
            // Head & cap
            p(0f, -13f, 3f, 3f, skin)
            p(-0.5f, -14.5f, 4.5f, 1.5f, oliveDark)
            p(2.5f, -13.5f, 2f, 0.8f, oliveDark) // visor
            // Arms
            if (frameA) {
                p(3f, -9.5f, 2.5f, 1.5f, olive)
                p(4.5f, -10.5f, 1.5f, 1.5f, skin)
            } else {
                p(2.5f, -8.5f, 2.5f, 1.5f, olive)
                p(-2f, -7.5f, 2f, 1.5f, oliveDark)
            }
            // Legs animated 2-frame stride
            if (frameA) {
                p(-2.5f, -5f, 2f, 3.5f, oliveDark)
                p(-4f, -2f, 2.5f, 2f, boot)
                p(1.5f, -5f, 2f, 3.5f, olive)
                p(2.5f, -2f, 2.5f, 2f, boot)
            } else {
                p(-0.5f, -5f, 2f, 3.5f, oliveDark)
                p(-1f, -2f, 2.5f, 2f, boot)
                p(0.5f, -5f, 2f, 3.5f, olive)
                p(1.5f, -2f, 2.5f, 2f, boot)
            }
        }

        Spacer(modifier = Modifier.height(6.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = "КПП",
                style = MaterialTheme.typography.labelSmall.copy(
                    fontFamily = PressStart2PFontFamily,
                    fontSize = 8.sp,
                ),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                text = "$passedDays/$totalDays КМ",
                style = MaterialTheme.typography.labelSmall.copy(
                    fontFamily = PressStart2PFontFamily,
                    fontSize = 8.sp,
                ),
                color = PixelLime,
            )
            Text(
                text = "ДМБ",
                style = MaterialTheme.typography.labelSmall.copy(
                    fontFamily = PressStart2PFontFamily,
                    fontSize = 8.sp,
                ),
                color = PixelSunsetAmber,
            )
        }
    }
}
