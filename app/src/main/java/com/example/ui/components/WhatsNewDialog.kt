package com.example.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.NewReleases
import androidx.compose.material.icons.rounded.Palette
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material.icons.rounded.VideogameAsset
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.domain.ReleaseChangeKind
import com.example.domain.ReleaseHighlight
import com.example.domain.ReleaseNoteEntry
import com.example.ui.theme.JetBrainsMonoFontFamily
import com.example.ui.theme.LocalDmbExtendedColors
import com.example.ui.theme.PixelBezelOuter
import com.example.ui.theme.PressStart2PFontFamily

@Composable
fun WhatsNewDialog(
    entry: ReleaseNoteEntry,
    onDismiss: () -> Unit,
) {
    val ext = LocalDmbExtendedColors.current
    val isPixel = ext.isPixelTheme
    val dialogShape = if (isPixel) RoundedCornerShape(4.dp) else RoundedCornerShape(24.dp)
    val badgeShape = if (isPixel) RoundedCornerShape(2.dp) else RoundedCornerShape(8.dp)

    AlertDialog(
        onDismissRequest = onDismiss,
        shape = dialogShape,
        containerColor = MaterialTheme.colorScheme.surface,
        icon = {
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .background(
                        color = MaterialTheme.colorScheme.primaryContainer,
                        shape = if (isPixel) RoundedCornerShape(4.dp) else CircleShape,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.NewReleases,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(26.dp),
                )
            }
        },
        title = {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = "Что нового",
                    style = if (isPixel) {
                        MaterialTheme.typography.titleMedium.copy(
                            fontFamily = PressStart2PFontFamily,
                            fontSize = 14.sp,
                        )
                    } else {
                        MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold)
                    },
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Surface(
                    color = MaterialTheme.colorScheme.primaryContainer,
                    shape = badgeShape,
                    border = if (isPixel) BorderStroke(1.dp, PixelBezelOuter) else null,
                ) {
                    Text(
                        text = "Версия ${entry.versionName}",
                        style = MaterialTheme.typography.labelMedium.copy(
                            fontFamily = JetBrainsMonoFontFamily,
                            fontWeight = FontWeight.SemiBold,
                        ),
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 300.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                entry.highlights.forEach { item ->
                    ReleaseHighlightRow(
                        item = item,
                        isPixel = isPixel,
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = onDismiss,
                shape = if (isPixel) RoundedCornerShape(2.dp) else RoundedCornerShape(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp)
                    .testTag("whats_new_dismiss_button"),
            ) {
                Text("Понятно")
            }
        },
        modifier = Modifier.testTag("whats_new_dialog"),
    )
}

@Composable
private fun ReleaseHighlightRow(
    item: ReleaseHighlight,
    isPixel: Boolean,
) {
    val ext = LocalDmbExtendedColors.current
    val (icon, tint, container) = kindVisuals(
        kind = item.kind,
        primary = MaterialTheme.colorScheme.primary,
        primaryContainer = MaterialTheme.colorScheme.primaryContainer,
        secondary = MaterialTheme.colorScheme.secondary,
        secondaryContainer = MaterialTheme.colorScheme.secondaryContainer,
        success = ext.success,
        successContainer = ext.successContainer,
        gold = ext.goldAccent,
    )
    val rowShape = if (isPixel) RoundedCornerShape(2.dp) else RoundedCornerShape(14.dp)

    Surface(
        shape = rowShape,
        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
        border = BorderStroke(
            width = 1.dp,
            color = if (isPixel) PixelBezelOuter else ext.cardBorder.copy(alpha = 0.7f),
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Box(
                modifier = Modifier
                    .size(32.dp)
                    .background(
                        color = container,
                        shape = if (isPixel) RoundedCornerShape(2.dp) else CircleShape,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = item.kind.label,
                    tint = tint,
                    modifier = Modifier.size(18.dp),
                )
            }
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = item.kind.label,
                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                    color = tint,
                )
                Text(
                    text = item.text,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }
        }
    }
}

private fun kindVisuals(
    kind: ReleaseChangeKind,
    primary: Color,
    primaryContainer: Color,
    secondary: Color,
    secondaryContainer: Color,
    success: Color,
    successContainer: Color,
    gold: Color,
): Triple<ImageVector, Color, Color> = when (kind) {
    ReleaseChangeKind.STABILITY -> Triple(Icons.Rounded.VerifiedUser, success, successContainer)
    ReleaseChangeKind.GAME -> Triple(Icons.Rounded.VideogameAsset, secondary, secondaryContainer)
    ReleaseChangeKind.THEME -> Triple(Icons.Rounded.Palette, gold, gold.copy(alpha = 0.16f))
    ReleaseChangeKind.FEATURE -> Triple(Icons.Rounded.AutoAwesome, primary, primaryContainer)
}
