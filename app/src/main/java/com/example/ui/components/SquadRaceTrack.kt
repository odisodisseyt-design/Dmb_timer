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
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.imageResource
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.R
import com.example.data.ComradeEntity
import com.example.ui.theme.JetBrainsMonoFontFamily
import com.example.ui.theme.LocalDmbExtendedColors
import com.example.ui.theme.PixelBezelOuter
import com.example.ui.theme.PixelLime
import com.example.ui.theme.PixelSunsetAmber
import com.example.ui.theme.PressStart2PFontFamily
import com.example.ui.theme.WarriorEra
import com.example.viewmodel.ComradeStatus

private data class RunnerEntry(
    val id: String,
    val name: String,
    val progress: Float,
    val remainingDays: Long,
    val isCompleted: Boolean,
    val isSelf: Boolean,
    val accentColor: Color,
    val comradeEntity: ComradeEntity? = null,
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SquadRaceCard(
    selfName: String,
    selfProgress: Float,
    selfRemainingDays: Long,
    selfCompleted: Boolean,
    comrades: List<ComradeStatus>,
    onAddComrade: () -> Unit,
    onEditComrade: (ComradeEntity) -> Unit,
    modifier: Modifier = Modifier,
) {
    val ext = LocalDmbExtendedColors.current
    val isPixel = ext.isPixelTheme
    val era = ext.warriorEra
    val selfColor = MaterialTheme.colorScheme.primary

    val runners = remember(selfName, selfProgress, selfRemainingDays, selfCompleted, comrades, selfColor) {
        buildList {
            add(
                RunnerEntry(
                    id = "self",
                    name = selfName.ifBlank { "Вы" },
                    progress = selfProgress.coerceIn(0f, 1f),
                    remainingDays = selfRemainingDays,
                    isCompleted = selfCompleted,
                    isSelf = true,
                    accentColor = selfColor,
                )
            )
            comrades.forEach { c ->
                add(
                    RunnerEntry(
                        id = "c_${c.entity.id}",
                        name = c.entity.name,
                        progress = c.progressFraction.coerceIn(0f, 1f),
                        remainingDays = c.remainingDays,
                        isCompleted = c.isCompleted,
                        isSelf = false,
                        accentColor = Color(c.entity.colorHex),
                        comradeEntity = c.entity,
                    )
                )
            }
        }.sortedByDescending { it.progress }
    }

    val cardShape = if (isPixel) RoundedCornerShape(2.dp) else RoundedCornerShape(20.dp)
    val borderColor = if (isPixel) PixelBezelOuter else ext.cardBorder
    val borderWidth = if (isPixel) 2.dp else 1.dp

    Box(modifier = modifier.fillMaxWidth()) {
        if (isPixel) {
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .padding(start = 4.dp, top = 4.dp)
                    .background(PixelBezelOuter, cardShape),
            )
        }

        Card(
            modifier = Modifier
                .fillMaxWidth()
                .then(if (isPixel) Modifier.padding(end = 4.dp, bottom = 4.dp) else Modifier)
                .testTag("squad_race_card"),
            shape = cardShape,
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(borderWidth, borderColor),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                // Header Row
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Groups,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(20.dp),
                        )
                        val raceTitle = when (era) {
                            WarriorEra.PIXEL -> "ОТРЯД ДО ДМБ"
                            WarriorEra.KNIGHT -> "Рыцари на пути"
                            WarriorEra.FUTURE -> "Отряд будущего"
                            WarriorEra.WWI -> "Строй 1914"
                            WarriorEra.WWII -> "Строй 1945"
                            WarriorEra.VVN -> "Пост ВВН · БПЛА"
                            WarriorEra.DEFAULT -> "Сослуживцы на пути"
                        }
                        Text(
                            text = raceTitle,
                            style = if (isPixel) {
                                MaterialTheme.typography.labelLarge.copy(
                                    fontFamily = PressStart2PFontFamily,
                                    fontSize = 10.sp,
                                )
                            } else {
                                MaterialTheme.typography.titleMedium
                            },
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }

                    TextButton(
                        onClick = onAddComrade,
                        modifier = Modifier.testTag("add_comrade_button"),
                    ) {
                        PixelThemeIcon(
                            slot = PixelAssetSlot.ACT_ADD,
                            fallback = Icons.Rounded.Add,
                            contentDescription = null,
                            size = if (isPixel) 20.dp else 17.dp,
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = "Добавить",
                            style = MaterialTheme.typography.labelLarge,
                        )
                    }
                }

                // Multi-soldier visual race field
                SquadLanesCanvas(
                    runners = runners,
                    era = era,
                )

                // Station labels
                val startStation = when (era) {
                    WarriorEra.KNIGHT -> "ЗАСТАВА / 0%"
                    WarriorEra.FUTURE -> "БАЗА / 0%"
                    WarriorEra.VVN -> "ПОСТ / 0%"
                    else -> "КПП / 0%"
                }
                val endStation = when (era) {
                    WarriorEra.KNIGHT -> "ЗАМОК / 100%"
                    WarriorEra.WWII -> "ПОБЕДА / 100%"
                    WarriorEra.VVN -> "СМЕНА / 100%"
                    else -> "ДМБ / 100%"
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = startStation,
                        style = if (isPixel) {
                            MaterialTheme.typography.labelSmall.copy(
                                fontFamily = PressStart2PFontFamily,
                                fontSize = 7.sp,
                            )
                        } else {
                            MaterialTheme.typography.labelSmall
                        },
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Text(
                        text = "ЭКВАТОР 50%",
                        style = if (isPixel) {
                            MaterialTheme.typography.labelSmall.copy(
                                fontFamily = PressStart2PFontFamily,
                                fontSize = 7.sp,
                            )
                        } else {
                            MaterialTheme.typography.labelSmall
                        },
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Text(
                        text = endStation,
                        style = if (isPixel) {
                            MaterialTheme.typography.labelSmall.copy(
                                fontFamily = PressStart2PFontFamily,
                                fontSize = 7.sp,
                            )
                        } else {
                            MaterialTheme.typography.labelSmall
                        },
                        color = if (isPixel) PixelSunsetAmber else MaterialTheme.colorScheme.primary,
                    )
                }

                if (comrades.isEmpty()) {
                    val emptyHint = when (era) {
                        WarriorEra.KNIGHT -> "Добавьте друзей по службе — их рыцари двинутся к замку на своём расстоянии от ДМБ."
                        WarriorEra.FUTURE -> "Добавьте друзей — их кибер-бойцы полетят рядом на своём расстоянии от ДМБ."
                        WarriorEra.VVN -> "Добавьте сослуживцев по посту — они будут стоять рядом и следить за небом (БПЛА)."
                        else -> "Добавьте друзей по службе — их бойцы будут показаны рядом на своём расстоянии от ДМБ."
                    }
                    Text(
                        text = emptyHint,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    FlowRow(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        runners.forEach { r ->
                            val pct = (r.progress * 100f).toInt().coerceIn(0, 100)
                            val infoText = if (r.isCompleted) {
                                "ДОМА"
                            } else {
                                "${r.remainingDays} дн."
                            }
                            Surface(
                                shape = if (isPixel) RoundedCornerShape(2.dp) else RoundedCornerShape(12.dp),
                                color = if (r.isSelf) {
                                    MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.65f)
                                } else {
                                    MaterialTheme.colorScheme.surfaceContainerHigh
                                },
                                border = BorderStroke(
                                    width = 1.dp,
                                    color = r.accentColor.copy(alpha = if (r.isSelf) 0.7f else 0.45f),
                                ),
                                modifier = Modifier
                                    .minimumInteractiveComponentSize()
                                    .clip(if (isPixel) RoundedCornerShape(2.dp) else RoundedCornerShape(12.dp))
                                    .then(
                                        if (r.comradeEntity != null) {
                                            Modifier.clickable { onEditComrade(r.comradeEntity) }
                                        } else {
                                            Modifier
                                        }
                                    )
                                    .testTag("runner_chip_${r.id}"),
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(9.dp)
                                            .background(r.accentColor, if (isPixel) RoundedCornerShape(1.dp) else CircleShape),
                                    )
                                    Text(
                                        text = if (r.isSelf) "${r.name} (вы)" else r.name,
                                        style = MaterialTheme.typography.labelLarge,
                                        color = MaterialTheme.colorScheme.onSurface,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        text = "$pct% · $infoText",
                                        style = MaterialTheme.typography.labelSmall.copy(
                                            fontFamily = JetBrainsMonoFontFamily,
                                            fontWeight = FontWeight.SemiBold,
                                        ),
                                        color = r.accentColor,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SquadLanesCanvas(
    runners: List<RunnerEntry>,
    era: WarriorEra,
) {
    val isPixel = era == WarriorEra.PIXEL
    val spriteSpec = when (era) {
        WarriorEra.DEFAULT, WarriorEra.PIXEL -> SOLDIER_SPRINT_SPEC
        WarriorEra.KNIGHT -> KNIGHT_RUN_SPEC
        WarriorEra.FUTURE -> FUTURE_SOLDIER_SPEC
        WarriorEra.WWI -> WWI_SOLDIER_SPEC
        WarriorEra.WWII -> WWII_SOLDIER_SPEC
        else -> null
    }
    val spriteSheet = when (era) {
        WarriorEra.DEFAULT, WarriorEra.PIXEL -> ImageBitmap.imageResource(id = R.drawable.soldier_sprinting_sheet)
        WarriorEra.KNIGHT -> ImageBitmap.imageResource(id = R.drawable.knight_running_sheet)
        WarriorEra.FUTURE -> ImageBitmap.imageResource(id = R.drawable.future_soldier_sheet)
        WarriorEra.WWI -> ImageBitmap.imageResource(id = R.drawable.wwi_soldier_sheet)
        WarriorEra.WWII -> ImageBitmap.imageResource(id = R.drawable.wwii_soldier_sheet)
        else -> null
    }
    val anyActive = remember(runners) { runners.any { !it.isCompleted } }
    val cycleMs = spriteSpec?.cycleMs ?: 520
    val animPhase = if (anyActive) {
        val transition = rememberInfiniteTransition(label = "squad_run_anim")
        transition.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = cycleMs, easing = LinearEasing),
                repeatMode = RepeatMode.Restart,
            ),
            label = "stride_phase",
        ).value
    } else {
        0f
    }

    val outline = MaterialTheme.colorScheme.outline
    val surfaceHigh = MaterialTheme.colorScheme.surfaceContainerHigh
    val surfaceBg = MaterialTheme.colorScheme.surface
    val onSurfaceColor = MaterialTheme.colorScheme.onSurface
    val finishAccent = MaterialTheme.colorScheme.primary
    val ext = LocalDmbExtendedColors.current
    val textMeasurer = rememberTextMeasurer()

    val badgeTextStyle = if (isPixel) {
        MaterialTheme.typography.labelSmall.copy(
            fontFamily = PressStart2PFontFamily,
            fontSize = 7.5.sp,
            color = onSurfaceColor,
        )
    } else {
        MaterialTheme.typography.labelSmall.copy(
            fontFamily = JetBrainsMonoFontFamily,
            fontWeight = FontWeight.SemiBold,
            fontSize = 10.sp,
            color = onSurfaceColor,
        )
    }

    val measuredLabels = remember(runners, badgeTextStyle, textMeasurer) {
        runners.map { runner ->
            val pct = (runner.progress * 100f).toInt().coerceIn(0, 100)
            val shortName = if (runner.name.length > 10) runner.name.take(9) + "…" else runner.name
            val labelText = if (runner.isCompleted) "$shortName · ДОМА" else "$shortName · $pct%"
            textMeasurer.measure(text = labelText, style = badgeTextStyle)
        }
    }
    val guideDash = remember { PathEffect.dashPathEffect(floatArrayOf(6f, 6f), 0f) }

    val laneHeightDp = when {
        era == WarriorEra.KNIGHT || era == WarriorEra.FUTURE -> 80.dp
        spriteSpec != null -> 74.dp
        else -> 66.dp
    }
    val totalHeight = laneHeightDp * runners.size.coerceAtLeast(1) + 18.dp

    Canvas(
        modifier = Modifier
            .fillMaxWidth()
            .height(totalHeight),
    ) {
        val laneH = laneHeightDp.toPx()
        val padStart = if (spriteSpec != null) 24.dp.toPx() else 16.dp.toPx()
        val padEnd = 28.dp.toPx()
        val trackWidth = (size.width - padStart - padEnd).coerceAtLeast(1f)

        // Vertical background guide lines at 0%, 50%, 100%
        for (idx in 0..2) {
            val f = idx * 0.5f
            val gx = padStart + f * trackWidth
            drawLine(
                color = if (idx == 2) {
                    (if (isPixel) PixelSunsetAmber else ext.goldAccent).copy(alpha = 0.65f)
                } else {
                    outline.copy(alpha = 0.35f)
                },
                start = Offset(gx, 0f),
                end = Offset(gx, size.height),
                strokeWidth = if (idx == 2) 2.dp.toPx() else 1.dp.toPx(),
                pathEffect = if (idx == 2) null else guideDash,
            )
        }

        // Era finish line marker at 100%
        drawEraFinishMarker(
            era = era,
            finishX = padStart + trackWidth,
            topY = 4.dp.toPx(),
            accentColor = finishAccent,
        )

        val pillPadH = 5.dp.toPx()
        val pillPadV = 2.5.dp.toPx()
        val pillRadiusPx = if (isPixel) 2.dp.toPx() else 6.dp.toPx()
        val cornerRadius = androidx.compose.ui.geometry.CornerRadius(pillRadiusPx, pillRadiusPx)
        val pillBorderStroke = androidx.compose.ui.graphics.drawscope.Stroke(width = 1.dp.toPx())
        val headClearance = when {
            era == WarriorEra.KNIGHT || era == WarriorEra.FUTURE -> 50.dp.toPx()
            spriteSpec != null -> 44.dp.toPx()
            era == WarriorEra.VVN -> 40.dp.toPx()
            else -> 36.dp.toPx()
        }

        runners.forEachIndexed { index, runner ->
            val laneTop = 10.dp.toPx() + index * laneH
            val groundY = laneTop + laneH - 7.dp.toPx()
            val runnerX = padStart + runner.progress * trackWidth
            val localPhase = if (runner.isCompleted) 0f else (animPhase + index * 0.27f) % 1f

            // Lane track surface
            drawLine(
                color = surfaceHigh.copy(alpha = 0.9f),
                start = Offset(padStart, groundY),
                end = Offset(padStart + trackWidth, groundY),
                strokeWidth = if (isPixel) 3.dp.toPx() else 4.dp.toPx(),
                cap = StrokeCap.Round,
            )
            drawLine(
                color = runner.accentColor.copy(alpha = if (runner.isSelf) 0.95f else 0.72f),
                start = Offset(padStart, groundY),
                end = Offset(runnerX, groundY),
                strokeWidth = if (isPixel) 3.dp.toPx() else 4.dp.toPx(),
                cap = StrokeCap.Round,
            )

            // Floating name pill above warrior sprite (cached TextLayoutResult)
            val measured = measuredLabels[index]
            val pillW = measured.size.width + pillPadH * 2f
            val pillH = measured.size.height + pillPadV * 2f
            val pillX = (runnerX - pillW / 2f).coerceIn(2.dp.toPx(), (size.width - pillW - 2.dp.toPx()).coerceAtLeast(2.dp.toPx()))
            val pillY = (groundY - headClearance - pillH).coerceAtLeast(laneTop)

            drawRoundRect(
                color = surfaceBg.copy(alpha = 0.94f),
                topLeft = Offset(pillX, pillY),
                size = Size(pillW, pillH),
                cornerRadius = cornerRadius,
            )
            drawRoundRect(
                color = runner.accentColor.copy(alpha = 0.85f),
                topLeft = Offset(pillX, pillY),
                size = Size(pillW, pillH),
                cornerRadius = cornerRadius,
                style = pillBorderStroke,
            )
            drawText(
                textLayoutResult = measured,
                topLeft = Offset(pillX + pillPadH, pillY + pillPadV),
            )

            if (spriteSheet != null && spriteSpec != null) {
                val shadowW = if (era == WarriorEra.KNIGHT) 22.dp.toPx() else 26.dp.toPx()
                drawOval(
                    color = Color.Black.copy(alpha = 0.28f),
                    topLeft = Offset(runnerX - shadowW / 2f, groundY - 2.dp.toPx()),
                    size = Size(shadowW, 4.dp.toPx()),
                )
                if (!runner.isCompleted) {
                    val dustPhase = (localPhase * 4f) % 1f
                    val dustShift = dustPhase * 9.dp.toPx()
                    drawCircle(
                        color = runner.accentColor.copy(alpha = 0.28f * (1f - dustPhase)),
                        radius = 2.4.dp.toPx(),
                        center = Offset(runnerX - 16.dp.toPx() - dustShift, groundY - 2.5.dp.toPx()),
                    )
                }
                drawSpriteSheetFrame(
                    sheet = spriteSheet,
                    spec = spriteSpec,
                    x = runnerX,
                    groundY = groundY + 1.dp.toPx(),
                    localPhase = localPhase,
                    targetHeightDp = when (era) {
                        WarriorEra.FUTURE -> 48.dp
                        WarriorEra.KNIGHT -> 46.dp
                        WarriorEra.WWI -> 44.dp
                        WarriorEra.WWII -> 44.dp
                        else -> 42.dp
                    },
                )
            } else {
                drawWarriorSprite(
                    era = era,
                    x = runnerX,
                    groundY = groundY,
                    localPhase = localPhase,
                    accentColor = runner.accentColor,
                    isSelf = runner.isSelf,
                )
            }
        }
    }
}
