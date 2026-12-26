package com.example.ui.components

import androidx.annotation.DrawableRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.imageResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.ui.theme.LocalDmbExtendedColors

/**
 * Реестр слотов кастомных 16-битных пиксельных иконок (pixelle.io).
 * Пока drawableRes == null, отображается стандартная иконка Material 3 без потери функциональности.
 * При добавлении PNG в res/drawable-nodpi/ достаточно указать R.drawable.<имя>.
 */
enum class PixelAssetSlot(
    @param:DrawableRes val drawableRes: Int? = null,
) {
    // Навигация
    NAV_TIMER(R.drawable.px_nav_timer),
    NAV_CALENDAR(R.drawable.px_nav_calendar),
    NAV_EVENTS(R.drawable.px_nav_events),
    NAV_PROFILE(R.drawable.px_nav_profile),

    // Карточки и действия
    ACT_CHECKIN_FIRE(R.drawable.px_act_checkin_fire),
    ACT_CHECKIN_DONE,
    ACT_GAMES_RADAR,
    ACT_SQUAD,
    ACT_SHARE(R.drawable.px_act_share),
    ACT_PALETTE,
    ACT_SETTINGS,
    ACT_ADD(R.drawable.px_act_add),

    // Счётчики до гражданки
    COUNTER_BATH,
    COUNTER_SLEEP,
    COUNTER_MEAL,

    // Статусы событий
    EVENT_CALL_UP,
    EVENT_FRACTION,
    EVENT_TRADITION,
    EVENT_EQUATOR,
    EVENT_FIFTY_LEFT,
    EVENT_SPACE_TEN,
    EVENT_TRAFFIC_RED,
    EVENT_TRAFFIC_YELLOW,
    EVENT_TRAFFIC_GREEN,
    EVENT_DMB_HOME,
    EVENT_CUSTOM,
}

/**
 * Отображает чёткую пиксельную иконку (FilterQuality.None) в теме «Пиксель 16-бит»,
 * если ресурс подключён в PixelAssetSlot, иначе — стандартный вектор Material 3.
 */
@Composable
fun PixelThemeIcon(
    slot: PixelAssetSlot,
    fallback: ImageVector,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    size: Dp = 24.dp,
    tint: Color = LocalContentColor.current,
    active: Boolean = true,
) {
    val isPixel = LocalDmbExtendedColors.current.isPixelTheme
    val resId = slot.drawableRes
    if (isPixel && resId != null) {
        val bitmap = ImageBitmap.imageResource(id = resId)
        val inactiveFilter = remember(active) {
            if (active) {
                null
            } else {
                ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(0.35f) })
            }
        }
        Image(
            bitmap = bitmap,
            contentDescription = contentDescription,
            contentScale = ContentScale.Fit,
            filterQuality = FilterQuality.None,
            alpha = if (active) 1f else 0.62f,
            colorFilter = inactiveFilter,
            modifier = modifier.size(size),
        )
    } else {
        Icon(
            imageVector = fallback,
            contentDescription = contentDescription,
            tint = tint,
            modifier = modifier.size(size),
        )
    }
}
