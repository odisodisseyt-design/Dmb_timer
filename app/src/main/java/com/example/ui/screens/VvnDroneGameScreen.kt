package com.example.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Radar
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material.icons.rounded.SignalCellularAlt
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.R
import com.example.ui.theme.JetBrainsMonoFontFamily
import kotlin.math.hypot
import kotlin.math.sin

private enum class GamePhase {
    READY,
    PLAYING,
    RESULT,
}

private enum class DroneKind(val points: Int, val speedFactor: Float, val lightColor: Color, val spanDp: Float) {
    STANDARD(1, 0.22f, Color(0xFFE05A4F), 30f),
    FAST_RECON(2, 0.34f, Color(0xFFE8B054), 26f),
    STEALTH(3, 0.41f, Color(0xFF7EC8E3), 24f),
}

private data class SpawnSpec(
    val kind: DroneKind,
    val fromLeft: Boolean,
    val yNorm: Float,
    val delaySec: Float,
)

// Заранее продуманный сценарий волн БПЛА вместо процедурной генерации Random
private val SPAWN_PATTERN = listOf(
    SpawnSpec(DroneKind.STANDARD, fromLeft = true, yNorm = 0.24f, delaySec = 0.95f),
    SpawnSpec(DroneKind.FAST_RECON, fromLeft = false, yNorm = 0.34f, delaySec = 1.05f),
    SpawnSpec(DroneKind.STANDARD, fromLeft = true, yNorm = 0.42f, delaySec = 0.85f),
    SpawnSpec(DroneKind.STEALTH, fromLeft = false, yNorm = 0.20f, delaySec = 0.90f),
    SpawnSpec(DroneKind.FAST_RECON, fromLeft = true, yNorm = 0.30f, delaySec = 0.78f),
    SpawnSpec(DroneKind.STANDARD, fromLeft = false, yNorm = 0.45f, delaySec = 0.82f),
    SpawnSpec(DroneKind.STEALTH, fromLeft = true, yNorm = 0.26f, delaySec = 0.72f),
    SpawnSpec(DroneKind.FAST_RECON, fromLeft = false, yNorm = 0.38f, delaySec = 0.74f),
    SpawnSpec(DroneKind.STANDARD, fromLeft = true, yNorm = 0.19f, delaySec = 0.68f),
    SpawnSpec(DroneKind.STEALTH, fromLeft = false, yNorm = 0.31f, delaySec = 0.66f),
)

private data class ActiveDrone(
    val id: Int,
    val kind: DroneKind,
    val fromLeft: Boolean,
    val xNorm: Float,
    val baseYNorm: Float,
    val bobPhase: Float,
)

private data class InterceptFx(
    val id: Int,
    val xNorm: Float,
    val yNorm: Float,
    val points: Int,
    val color: Color,
    val ageSec: Float,
)

private const val ROUND_DURATION_SEC = 30f
private const val MAX_MISSES = 3

@Composable
fun VvnDroneGameScreen(
    bestScore: Int,
    onFinishRound: (score: Int, intercepted: Int) -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    BackHandler(onBack = onClose)

    val haptic = LocalHapticFeedback.current
    val textMeasurer = rememberTextMeasurer()

    var phase by remember { mutableStateOf(GamePhase.READY) }
    var score by remember { mutableIntStateOf(0) }
    var interceptedCount by remember { mutableIntStateOf(0) }
    var misses by remember { mutableIntStateOf(0) }
    var timeLeft by remember { mutableFloatStateOf(ROUND_DURATION_SEC) }
    var isNewRecord by remember { mutableStateOf(false) }
    var roundId by remember { mutableIntStateOf(0) }
    var elapsedClock by remember { mutableFloatStateOf(0f) }

    val drones = remember { mutableStateListOf<ActiveDrone>() }
    val effects = remember { mutableStateListOf<InterceptFx>() }

    val startRound: () -> Unit = {
        drones.clear()
        effects.clear()
        score = 0
        interceptedCount = 0
        misses = 0
        timeLeft = ROUND_DURATION_SEC
        isNewRecord = false
        roundId += 1
        phase = GamePhase.PLAYING
    }

    LaunchedEffect(phase, roundId) {
        if (phase != GamePhase.PLAYING) return@LaunchedEffect

        var lastNanos = 0L
        var spawnTimer = 0.25f
        var patternIndex = roundId % SPAWN_PATTERN.size
        var nextId = 1

        while (phase == GamePhase.PLAYING) {
            withFrameNanos { frameNanos ->
                if (lastNanos == 0L) {
                    lastNanos = frameNanos
                    return@withFrameNanos
                }
                val dt = ((frameNanos - lastNanos) / 1_000_000_000f).coerceIn(0f, 0.05f)
                lastNanos = frameNanos
                elapsedClock += dt
                timeLeft = (timeLeft - dt).coerceAtLeast(0f)

                spawnTimer -= dt
                if (spawnTimer <= 0f && drones.size < 5) {
                    val spec = SPAWN_PATTERN[patternIndex % SPAWN_PATTERN.size]
                    patternIndex += 1
                    spawnTimer = spec.delaySec
                    drones.add(
                        ActiveDrone(
                            id = nextId++,
                            kind = spec.kind,
                            fromLeft = spec.fromLeft,
                            xNorm = if (spec.fromLeft) -0.08f else 1.08f,
                            baseYNorm = spec.yNorm,
                            bobPhase = nextId * 1.1f,
                        )
                    )
                }

                val updatedDrones = mutableListOf<ActiveDrone>()
                var newMisses = 0
                for (d in drones) {
                    val dir = if (d.fromLeft) 1f else -1f
                    val nextX = d.xNorm + dir * d.kind.speedFactor * dt
                    val escaped = (d.fromLeft && nextX > 1.10f) || (!d.fromLeft && nextX < -0.10f)
                    if (escaped) {
                        newMisses += 1
                    } else {
                        updatedDrones.add(d.copy(xNorm = nextX))
                    }
                }
                drones.clear()
                drones.addAll(updatedDrones)
                if (newMisses > 0) {
                    misses = (misses + newMisses).coerceAtMost(MAX_MISSES)
                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                }

                val updatedFx = effects.mapNotNull { fx ->
                    val nextAge = fx.ageSec + dt
                    if (nextAge >= 0.65f) null else fx.copy(ageSec = nextAge)
                }
                effects.clear()
                effects.addAll(updatedFx)

                if (timeLeft <= 0f || misses >= MAX_MISSES) {
                    isNewRecord = score > bestScore
                    onFinishRound(score, interceptedCount)
                    phase = GamePhase.RESULT
                }
            }
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .testTag("vvn_drone_game_root"),
    ) {
        // Реальная иллюстрация поста ВВН на крыше казармы вместо процедурного фона
        Image(
            painter = painterResource(R.drawable.img_vvn_rooftop),
            contentDescription = "Пост ВВН на крыше казармы",
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize(),
        )

        // Subtle vignette for crisp HUD and drone contrast
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Brush.verticalGradient(
                        colors = listOf(
                            Color(0x88060D17),
                            Color(0x22060D17),
                            Color(0x66060D17),
                        ),
                    )
                ),
        )

        // Interactive UAV flight layer
        Canvas(
            modifier = Modifier
                .fillMaxSize()
                .pointerInput(phase) {
                    if (phase != GamePhase.PLAYING) return@pointerInput
                    detectTapGestures { tapOffset ->
                        val w = size.width.toFloat()
                        val h = size.height.toFloat()
                        val hitRadiusPx = 46.dp.toPx()

                        var hitIndex = -1
                        var bestDist = Float.MAX_VALUE
                        drones.forEachIndexed { idx, drone ->
                            val dx = drone.xNorm * w
                            val dy = drone.baseYNorm * h + sin(elapsedClock * 3.0f + drone.bobPhase) * 8.dp.toPx()
                            val dist = hypot(tapOffset.x - dx, tapOffset.y - dy)
                            if (dist <= hitRadiusPx && dist < bestDist) {
                                bestDist = dist
                                hitIndex = idx
                            }
                        }
                        if (hitIndex >= 0) {
                            val target = drones.removeAt(hitIndex)
                            score += target.kind.points
                            interceptedCount += 1
                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                            val yNorm = (target.baseYNorm * h + sin(elapsedClock * 3.0f + target.bobPhase) * 8.dp.toPx()) / h
                            effects.add(
                                InterceptFx(
                                    id = target.id * 100,
                                    xNorm = target.xNorm,
                                    yNorm = yNorm,
                                    points = target.kind.points,
                                    color = target.kind.lightColor,
                                    ageSec = 0f,
                                )
                            )
                        }
                    }
                },
        ) {
            val w = size.width
            val h = size.height

            drones.forEach { d ->
                val dx = d.xNorm * w
                val dy = d.baseYNorm * h + sin(elapsedClock * 3.0f + d.bobPhase) * 8.dp.toPx()
                val span = d.kind.spanDp.dp.toPx()
                val bodyW = span * 0.36f
                val bodyH = 6.dp.toPx()

                drawLine(
                    color = Color(0xFFF0F6FC),
                    start = Offset(dx - span * 0.55f, dy),
                    end = Offset(dx + span * 0.55f, dy),
                    strokeWidth = 2.8.dp.toPx(),
                    cap = StrokeCap.Round,
                )
                drawRoundRect(
                    color = Color(0xFF141C27),
                    topLeft = Offset(dx - bodyW / 2f, dy - bodyH / 2f),
                    size = Size(bodyW, bodyH),
                    cornerRadius = CornerRadius(3.dp.toPx(), 3.dp.toPx()),
                )
                drawCircle(
                    color = d.kind.lightColor,
                    radius = 3.5.dp.toPx(),
                    center = Offset(dx, dy + 2.dp.toPx()),
                )
            }

            effects.forEach { fx ->
                val t = (fx.ageSec / 0.65f).coerceIn(0f, 1f)
                val cx = fx.xNorm * w
                val cy = fx.yNorm * h
                drawCircle(
                    color = fx.color.copy(alpha = (1f - t) * 0.85f),
                    radius = (12f + t * 34f).dp.toPx(),
                    center = Offset(cx, cy),
                    style = Stroke(width = ((1f - t) * 3f).dp.toPx()),
                )
                val measured = textMeasurer.measure(
                    text = "+${fx.points}",
                    style = TextStyle(
                        fontFamily = JetBrainsMonoFontFamily,
                        fontWeight = FontWeight.Bold,
                        fontSize = 18.sp,
                        color = fx.color.copy(alpha = 1f - t),
                    ),
                )
                drawText(
                    textLayoutResult = measured,
                    topLeft = Offset(cx - measured.size.width / 2f, cy - 18.dp.toPx() - t * 24.dp.toPx()),
                )
            }
        }

        // Top HUD Bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .windowInsetsPadding(WindowInsets.safeDrawing)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Surface(
                    color = Color(0xCC0D1826),
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Text(
                        text = "Счёт: $score",
                        style = MaterialTheme.typography.titleSmall.copy(
                            fontFamily = JetBrainsMonoFontFamily,
                            fontWeight = FontWeight.Bold,
                        ),
                        color = Color(0xFFF2F7FC),
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                    )
                }

                if (phase == GamePhase.PLAYING) {
                    Surface(
                        color = Color(0xCC0D1826),
                        shape = RoundedCornerShape(10.dp),
                    ) {
                        Text(
                            text = "${timeLeft.toInt()} с",
                            style = MaterialTheme.typography.titleSmall.copy(
                                fontFamily = JetBrainsMonoFontFamily,
                                fontWeight = FontWeight.Bold,
                            ),
                            color = if (timeLeft <= 7f) Color(0xFFFF7A70) else Color(0xFFE8B054),
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                        )
                    }
                }
            }

            Row(verticalAlignment = Alignment.CenterVertically) {
                if (phase == GamePhase.PLAYING) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                        modifier = Modifier.padding(end = 6.dp),
                    ) {
                        repeat(MAX_MISSES) { i ->
                            val alive = i < (MAX_MISSES - misses)
                            Icon(
                                imageVector = Icons.Rounded.SignalCellularAlt,
                                contentDescription = if (alive) "Сигнал активен" else "Пропуск",
                                tint = if (alive) Color(0xFF7EC8E3) else Color(0xFF475769).copy(alpha = 0.5f),
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                }

                IconButton(
                    onClick = onClose,
                    modifier = Modifier.testTag("vvn_game_close_button"),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = "Выйти из игры",
                        tint = Color(0xFFEAF3FF),
                    )
                }
            }
        }

        AnimatedContent(
            targetState = phase,
            transitionSpec = { fadeIn() togetherWith fadeOut() },
            label = "vvn_game_phase",
            modifier = Modifier.align(Alignment.Center),
        ) { currentPhase ->
            when (currentPhase) {
                GamePhase.READY -> {
                    Surface(
                        color = Color(0xE60B1624),
                        shape = RoundedCornerShape(22.dp),
                        border = BorderStroke(1.dp, Color(0xFF7EC8E3).copy(alpha = 0.45f)),
                        modifier = Modifier
                            .padding(horizontal = 28.dp)
                            .testTag("vvn_game_ready_card"),
                    ) {
                        Column(
                            modifier = Modifier.padding(horizontal = 24.dp, vertical = 22.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(52.dp)
                                    .background(Color(0xFF7EC8E3).copy(alpha = 0.16f), CircleShape),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Radar,
                                    contentDescription = null,
                                    tint = Color(0xFF7EC8E3),
                                    modifier = Modifier.size(28.dp),
                                )
                            }
                            Text(
                                text = "Пост ВВН · Перехват БПЛА",
                                style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
                                color = Color(0xFFF5FAFF),
                                textAlign = TextAlign.Center,
                            )
                            Text(
                                text = "Смена 30 секунд: нажимайте на дроны, пока не пропущено 3 цели.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = Color(0xFFBDD0E3),
                                textAlign = TextAlign.Center,
                            )
                            if (bestScore > 0) {
                                Text(
                                    text = "Рекорд: $bestScore",
                                    style = MaterialTheme.typography.labelLarge.copy(fontFamily = JetBrainsMonoFontFamily),
                                    color = Color(0xFFE8B054),
                                )
                            }
                            Spacer(modifier = Modifier.height(2.dp))
                            Button(
                                onClick = startRound,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = Color(0xFFE8B054),
                                    contentColor = Color(0xFF1A1405),
                                ),
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(48.dp)
                                    .testTag("vvn_game_start_button"),
                            ) {
                                Icon(Icons.Rounded.PlayArrow, contentDescription = null)
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Начать смену", fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }

                GamePhase.RESULT -> {
                    Surface(
                        color = Color(0xEB0B1624),
                        shape = RoundedCornerShape(22.dp),
                        border = BorderStroke(
                            1.5.dp,
                            if (isNewRecord) Color(0xFFE8B054) else Color(0xFF7EC8E3).copy(alpha = 0.45f),
                        ),
                        modifier = Modifier
                            .padding(horizontal = 28.dp)
                            .testTag("vvn_game_result_card"),
                    ) {
                        Column(
                            modifier = Modifier.padding(horizontal = 24.dp, vertical = 22.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.EmojiEvents,
                                contentDescription = null,
                                tint = if (isNewRecord) Color(0xFFE8B054) else Color(0xFF7EC8E3),
                                modifier = Modifier.size(38.dp),
                            )
                            Text(
                                text = if (isNewRecord) "Новый рекорд!" else "Смена окончена",
                                style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold),
                                color = if (isNewRecord) Color(0xFFE8B054) else Color(0xFFF5FAFF),
                            )
                            Text(
                                text = "$score",
                                style = MaterialTheme.typography.displayMedium.copy(
                                    fontFamily = JetBrainsMonoFontFamily,
                                    fontWeight = FontWeight.Bold,
                                ),
                                color = Color(0xFF7EC8E3),
                            )
                            Text(
                                text = "Перехвачено: $interceptedCount · Рекорд: ${maxOf(bestScore, score)}",
                                style = MaterialTheme.typography.bodySmall.copy(fontFamily = JetBrainsMonoFontFamily),
                                color = Color(0xFFBDD0E3),
                                textAlign = TextAlign.Center,
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Button(
                                onClick = startRound,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = Color(0xFFE8B054),
                                    contentColor = Color(0xFF1A1405),
                                ),
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(48.dp)
                                    .testTag("vvn_game_replay_button"),
                            ) {
                                Icon(Icons.Rounded.Replay, contentDescription = null)
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Ещё смена", fontWeight = FontWeight.Bold)
                            }
                            OutlinedButton(
                                onClick = onClose,
                                border = BorderStroke(1.dp, Color(0xFF7EC8E3).copy(alpha = 0.5f)),
                                colors = ButtonDefaults.outlinedButtonColors(contentColor = Color(0xFFEAF3FF)),
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(48.dp)
                                    .testTag("vvn_game_exit_button"),
                            ) {
                                Text("На главную")
                            }
                        }
                    }
                }

                GamePhase.PLAYING -> Unit
            }
        }
    }
}
