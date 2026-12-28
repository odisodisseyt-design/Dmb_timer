package com.example

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.EventNote
import androidx.compose.material.icons.automirrored.rounded.EventNote
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.NavigationRailItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.example.data.ApkInstallLaunchResult
import com.example.data.ApkInstaller
import com.example.data.AppUpdateInfo
import com.example.data.DmbDatabase
import com.example.data.DmbEventEntity
import com.example.data.DmbPreferencesStore
import com.example.data.DmbRepository
import com.example.data.GitHubUpdateManager
import com.example.data.SilentUpdateScheduler
import com.example.data.UpdateCheckResult
import com.example.domain.ReleaseNotes
import com.example.ui.components.ASSET_DIR_KPP_PODRYV
import com.example.ui.components.ASSET_DIR_NIGHT_WATCH
import com.example.ui.components.ASSET_DIR_POST_VVN
import com.example.ui.components.MiniGameKind
import com.example.ui.components.MiniGamePickerSheet
import com.example.ui.components.PillowfortWebGameHost
import com.example.ui.components.PixelAssetSlot
import com.example.ui.components.PixelThemeIcon
import com.example.ui.components.UpdateAvailableDialog
import com.example.ui.components.WhatsNewDialog
import com.example.ui.components.hasBundledPillowfortGame
import com.example.ui.screens.CalendarScreen
import com.example.ui.screens.EventsScreen
import com.example.ui.screens.OnboardingSetupScreen
import com.example.ui.screens.ProfileScreen
import com.example.ui.screens.TimerScreen
import com.example.ui.screens.VvnDroneGameScreen
import com.example.ui.theme.DmbTimerTheme
import com.example.ui.theme.ThemeMode
import com.example.viewmodel.DmbViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private enum class DmbTab(
    val label: String,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
    val pixelSlot: PixelAssetSlot,
    val testTag: String,
) {
    TIMER("Таймер", Icons.Rounded.Schedule, Icons.Outlined.Schedule, PixelAssetSlot.NAV_TIMER, "nav_timer"),
    CALENDAR("Календарь", Icons.Rounded.CalendarMonth, Icons.Outlined.CalendarMonth, PixelAssetSlot.NAV_CALENDAR, "nav_calendar"),
    EVENTS("События", Icons.AutoMirrored.Rounded.EventNote, Icons.AutoMirrored.Outlined.EventNote, PixelAssetSlot.NAV_EVENTS, "nav_events"),
    PROFILE("Профиль", Icons.Rounded.Person, Icons.Outlined.Person, PixelAssetSlot.NAV_PROFILE, "nav_profile"),
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val preferencesStore = DmbPreferencesStore(applicationContext)
        val database = DmbDatabase.getInstance(applicationContext)
        val repository = DmbRepository(
            preferencesStore = preferencesStore,
            eventDao = database.eventDao(),
            comradeDao = database.comradeDao(),
            dailyNoteDao = database.dailyNoteDao(),
        )

        setContent {
            val viewModel: DmbViewModel = viewModel(factory = DmbViewModel.Factory(repository))
            val themeConfig by viewModel.themeConfig.collectAsStateWithLifecycle()
            val (themeMode, accentPalette) = themeConfig
            val systemDark = isSystemInDarkTheme()
            val isDark = when (themeMode) {
                ThemeMode.DARK -> true
                ThemeMode.LIGHT -> false
                ThemeMode.SYSTEM -> systemDark
            }
            val view = LocalView.current
            SideEffect {
                val controller = WindowCompat.getInsetsController(window, view)
                controller.isAppearanceLightStatusBars = !isDark
                controller.isAppearanceLightNavigationBars = !isDark
            }

            DmbTimerTheme(
                themeMode = themeMode,
                accentPalette = accentPalette,
            ) {
                DmbAppRoot(viewModel = viewModel)
            }
        }
    }
}

@Composable
private fun DmbAppRoot(viewModel: DmbViewModel) {
    val context = LocalContext.current
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()

    var currentTab by rememberSaveable { mutableStateOf(DmbTab.TIMER) }
    var showEventSheet by remember { mutableStateOf(false) }
    var editingEvent by remember { mutableStateOf<DmbEventEntity?>(null) }
    var availableUpdate by remember { mutableStateOf<AppUpdateInfo?>(null) }
    var showGamePickerSheet by remember { mutableStateOf(false) }
    var showWhatsNewDialog by remember { mutableStateOf(false) }
    var activeMiniGame by rememberSaveable { mutableStateOf<MiniGameKind?>(null) }
    val coroutineScope = rememberCoroutineScope()
    var isCheckingUpdate by remember { mutableStateOf(false) }
    var updateStatusMessage by remember { mutableStateOf<String?>(null) }
    var updateStatusIsError by remember { mutableStateOf(false) }
    val silentUpdateState by GitHubUpdateManager.silentUpdateState.collectAsStateWithLifecycle()

    if (!uiState.isReady) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background),
        )
        return
    }

    if (!uiState.settings.onboardingCompleted) {
        OnboardingSetupScreen(
            todayDayMillis = uiState.todayDayMillis,
            onComplete = viewModel::completeOnboarding,
        )
        return
    }

    LaunchedEffect(uiState.settings.silentUpdatesEnabled) {
        val appContext = context.applicationContext
        withContext(Dispatchers.IO) {
            GitHubUpdateManager.loadCachedContent(appContext)
        }
        SilentUpdateScheduler.syncSchedule(
            context = appContext,
            enabled = uiState.settings.silentUpdatesEnabled,
        )
        if (uiState.settings.silentUpdatesEnabled) {
            val state = withContext(Dispatchers.IO) {
                if (GitHubUpdateManager.shouldRunAutoSync(appContext)) {
                    GitHubUpdateManager.runSilentCycle(appContext)
                } else {
                    GitHubUpdateManager.refreshSilentStateFromPrefs(appContext)
                }
            }
            val readyInfo = state.cachedUpdate
            if (readyInfo != null &&
                state.downloadedApkPath != null &&
                ApkInstaller.canRequestPackageInstalls(appContext) &&
                GitHubUpdateManager.shouldAutoPromptInstall(appContext, readyInfo.versionName)
            ) {
                GitHubUpdateManager.markAutoPromptedInstall(appContext, readyInfo.versionName)
                GitHubUpdateManager.downloadAndInstallUpdate(appContext, readyInfo)
            }
        }
    }

    val launchInAppInstall: (AppUpdateInfo) -> Unit = { info ->
        val appContext = context.applicationContext
        coroutineScope.launch {
            when (val installResult = GitHubUpdateManager.downloadAndInstallUpdate(appContext, info)) {
                ApkInstallLaunchResult.NeedsPermission -> {
                    ApkInstaller.openInstallPermissionSettings(appContext)
                }
                ApkInstallLaunchResult.Started -> Unit
                is ApkInstallLaunchResult.Error -> {
                    updateStatusMessage = installResult.message
                    updateStatusIsError = true
                }
            }
        }
    }

    availableUpdate?.let { info ->
        UpdateAvailableDialog(
            updateInfo = info,
            onUpdateNow = {
                launchInAppInstall(info)
                availableUpdate = null
            },
            onLater = {
                GitHubUpdateManager.dismissVersion(context.applicationContext, info.versionName)
                availableUpdate = null
            },
        )
    }

    val shouldAutoShowWhatsNew = ReleaseNotes.shouldShowWhatsNew(
        onboardingCompleted = uiState.settings.onboardingCompleted,
        lastSeenVersionCode = uiState.settings.lastSeenVersionCode,
        currentVersionCode = BuildConfig.VERSION_CODE,
    )
    if (availableUpdate == null && (showWhatsNewDialog || shouldAutoShowWhatsNew)) {
        val releaseEntry = remember(BuildConfig.VERSION_CODE, BuildConfig.VERSION_NAME, silentUpdateState.lastSyncMillis) {
            val savedChangelog = GitHubUpdateManager.getSavedChangelogForVersion(
                context = context.applicationContext,
                versionName = BuildConfig.VERSION_NAME,
            )
            ReleaseNotes.resolveForCurrentVersion(
                versionCode = BuildConfig.VERSION_CODE,
                versionName = BuildConfig.VERSION_NAME,
                githubChangelog = savedChangelog,
            )
        }
        WhatsNewDialog(
            entry = releaseEntry,
            onDismiss = {
                showWhatsNewDialog = false
                if (shouldAutoShowWhatsNew) {
                    viewModel.markWhatsNewSeen(BuildConfig.VERSION_CODE)
                }
            },
        )
    }

    BackHandler(enabled = currentTab != DmbTab.TIMER) {
        currentTab = DmbTab.TIMER
    }

    val shareText: (String) -> Unit = { text ->
        runCatching {
            val sendIntent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_TEXT, text)
            }
            context.startActivity(Intent.createChooser(sendIntent, "Поделиться прогрессом ДМБ"))
        }
    }

    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val useRail = maxWidth >= 700.dp

        Scaffold(
            modifier = Modifier.fillMaxSize(),
            containerColor = MaterialTheme.colorScheme.background,
            contentWindowInsets = WindowInsets.safeDrawing,
            bottomBar = {
                if (!useRail) {
                    NavigationBar(
                        containerColor = MaterialTheme.colorScheme.surface,
                        tonalElevation = 0.dp,
                    ) {
                        DmbTab.entries.forEach { tab ->
                            val selected = currentTab == tab
                            NavigationBarItem(
                                selected = selected,
                                onClick = { currentTab = tab },
                                icon = {
                                    BadgedBox(
                                        badge = {
                                            if (tab == DmbTab.PROFILE && silentUpdateState.cachedUpdate != null) {
                                                Badge(containerColor = MaterialTheme.colorScheme.primary)
                                            }
                                        },
                                    ) {
                                        PixelThemeIcon(
                                            slot = tab.pixelSlot,
                                            fallback = if (selected) tab.selectedIcon else tab.unselectedIcon,
                                            contentDescription = tab.label,
                                            size = 26.dp,
                                            active = selected,
                                        )
                                    }
                                },
                                label = { Text(tab.label) },
                                colors = NavigationBarItemDefaults.colors(
                                    selectedIconColor = MaterialTheme.colorScheme.primary,
                                    selectedTextColor = MaterialTheme.colorScheme.primary,
                                    indicatorColor = MaterialTheme.colorScheme.primaryContainer,
                                    unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                                    unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
                                ),
                                modifier = Modifier.testTag(tab.testTag),
                            )
                        }
                    }
                }
            },
            floatingActionButton = {
                if (currentTab == DmbTab.EVENTS) {
                    ExtendedFloatingActionButton(
                        onClick = {
                            editingEvent = null
                            showEventSheet = true
                        },
                        icon = {
                            PixelThemeIcon(
                                slot = PixelAssetSlot.ACT_ADD,
                                fallback = Icons.Rounded.Add,
                                contentDescription = null,
                            )
                        },
                        text = { Text("Событие") },
                        containerColor = MaterialTheme.colorScheme.primary,
                        contentColor = MaterialTheme.colorScheme.onPrimary,
                        modifier = Modifier.testTag("fab_add_event"),
                    )
                }
            },
        ) { innerPadding ->
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding),
            ) {
                if (useRail) {
                    NavigationRail(
                        containerColor = MaterialTheme.colorScheme.surface,
                    ) {
                        DmbTab.entries.forEach { tab ->
                            val selected = currentTab == tab
                            NavigationRailItem(
                                selected = selected,
                                onClick = { currentTab = tab },
                                icon = {
                                    BadgedBox(
                                        badge = {
                                            if (tab == DmbTab.PROFILE && silentUpdateState.cachedUpdate != null) {
                                                Badge(containerColor = MaterialTheme.colorScheme.primary)
                                            }
                                        },
                                    ) {
                                        PixelThemeIcon(
                                            slot = tab.pixelSlot,
                                            fallback = if (selected) tab.selectedIcon else tab.unselectedIcon,
                                            contentDescription = tab.label,
                                            size = 26.dp,
                                            active = selected,
                                        )
                                    }
                                },
                                label = { Text(tab.label) },
                                colors = NavigationRailItemDefaults.colors(
                                    selectedIconColor = MaterialTheme.colorScheme.primary,
                                    selectedTextColor = MaterialTheme.colorScheme.primary,
                                    indicatorColor = MaterialTheme.colorScheme.primaryContainer,
                                    unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                                    unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
                                ),
                                modifier = Modifier.testTag("rail_${tab.testTag}"),
                            )
                        }
                    }
                }

                Box(modifier = Modifier.weight(1f)) {
                    when (currentTab) {
                        DmbTab.TIMER -> TimerScreen(
                            uiState = uiState,
                            onSelectUnit = viewModel::selectCounterUnit,
                            onSelectDialStyle = viewModel::updateDialStyle,
                            onToggleAmbientEmbers = viewModel::updateAmbientEmbers,
                            onSelectAccentPalette = viewModel::updateAccentPalette,
                            onSelectThemeMode = viewModel::updateThemeMode,
                            onSaveComrade = viewModel::saveComrade,
                            onDeleteComrade = viewModel::deleteComrade,
                            onShare = shareText,
                            onOpenEvents = { currentTab = DmbTab.EVENTS },
                            onOpenCalendar = { currentTab = DmbTab.CALENDAR },
                            onOpenProfile = { currentTab = DmbTab.PROFILE },
                            onPerformCheckIn = viewModel::performDailyCheckIn,
                            onHideCheckInCard = { viewModel.updateShowCheckInCard(false) },
                            onOpenVvnGame = { showGamePickerSheet = true },
                            onHideVvnGameCard = { viewModel.updateShowVvnGameCard(false) },
                        )

                        DmbTab.CALENDAR -> CalendarScreen(
                            uiState = uiState,
                            onSaveDailyNote = viewModel::saveDailyNote,
                        )

                        DmbTab.EVENTS -> EventsScreen(
                            uiState = uiState,
                            onSelectFilter = viewModel::selectMilestoneFilter,
                            onSaveEvent = viewModel::saveCustomEvent,
                            onDeleteEvent = viewModel::deleteCustomEvent,
                            showEditorSheet = showEventSheet,
                            editingEvent = editingEvent,
                            onOpenAddEvent = {
                                editingEvent = null
                                showEventSheet = true
                            },
                            onOpenEditEvent = { event ->
                                editingEvent = event
                                showEventSheet = true
                            },
                            onDismissSheet = { showEventSheet = false },
                        )

                        DmbTab.PROFILE -> ProfileScreen(
                            uiState = uiState,
                            onUpdateStartDate = viewModel::updateStartDate,
                            onUpdateEndDate = viewModel::updateEndDate,
                            onApplyOneYear = viewModel::applyOneYearFromStart,
                            onUpdateProfile = viewModel::updateProfile,
                            onUpdateThemeMode = viewModel::updateThemeMode,
                            onUpdateAccentPalette = viewModel::updateAccentPalette,
                            onUpdateShowSeconds = viewModel::updateShowSeconds,
                            onUpdateShowFunCounters = viewModel::updateShowFunCounters,
                            onUpdateShowCheckInCard = viewModel::updateShowCheckInCard,
                            onUpdateShowVvnGameCard = viewModel::updateShowVvnGameCard,
                            onUpdateSilentUpdatesEnabled = viewModel::updateSilentUpdatesEnabled,
                            silentUpdateState = silentUpdateState,
                            onOpenSilentUpdate = launchInAppInstall,
                            onDismissSilentUpdate = { info ->
                                GitHubUpdateManager.dismissVersion(context.applicationContext, info.versionName)
                            },
                            onCheckForUpdates = {
                                if (!isCheckingUpdate) {
                                    isCheckingUpdate = true
                                    updateStatusMessage = null
                                    updateStatusIsError = false
                                    val appContext = context.applicationContext
                                    coroutineScope.launch {
                                        GitHubUpdateManager.syncLightweightContent(appContext)
                                        val result = GitHubUpdateManager.checkForAppUpdateDetailed(
                                            context = appContext,
                                            ignoreDismissed = true,
                                        )
                                        isCheckingUpdate = false
                                        when (result) {
                                            is UpdateCheckResult.Available -> {
                                                availableUpdate = result.info
                                                updateStatusMessage = "Доступна версия ${result.info.versionName}"
                                                updateStatusIsError = false
                                            }
                                            UpdateCheckResult.UpToDate -> {
                                                updateStatusMessage = "Установлена последняя версия (${BuildConfig.VERSION_NAME})"
                                                updateStatusIsError = false
                                            }
                                            is UpdateCheckResult.Error -> {
                                                updateStatusMessage = result.message
                                                updateStatusIsError = true
                                            }
                                        }
                                    }
                                }
                            },
                            onOpenWhatsNew = { showWhatsNewDialog = true },
                            isCheckingUpdate = isCheckingUpdate,
                            updateStatusMessage = updateStatusMessage,
                            updateStatusIsError = updateStatusIsError,
                            onShare = shareText,
                            onResetAll = viewModel::resetAll,
                        )
                    }
                }
            }
        }

        if (showGamePickerSheet) {
            MiniGamePickerSheet(
                vvnBestScore = uiState.settings.vvnBestScore,
                onSelectGame = { kind ->
                    showGamePickerSheet = false
                    activeMiniGame = kind
                },
                onDismiss = { showGamePickerSheet = false },
            )
        }

        when (activeMiniGame) {
            MiniGameKind.POST_VVN -> {
                val usePillowfort = remember { hasBundledPillowfortGame(context, ASSET_DIR_POST_VVN) }
                if (usePillowfort) {
                    PillowfortWebGameHost(
                        assetDir = ASSET_DIR_POST_VVN,
                        onRoundComplete = viewModel::recordVvnGameResult,
                        onClose = { activeMiniGame = null },
                        showNativeCloseButton = false,
                    )
                } else {
                    VvnDroneGameScreen(
                        bestScore = uiState.settings.vvnBestScore,
                        onFinishRound = viewModel::recordVvnGameResult,
                        onClose = { activeMiniGame = null },
                    )
                }
            }

            MiniGameKind.NIGHT_WATCH -> {
                PillowfortWebGameHost(
                    assetDir = ASSET_DIR_NIGHT_WATCH,
                    onRoundComplete = { _, _ -> },
                    onClose = { activeMiniGame = null },
                    showNativeCloseButton = true,
                )
            }

            MiniGameKind.KPP_PODRYV -> {
                PillowfortWebGameHost(
                    assetDir = ASSET_DIR_KPP_PODRYV,
                    onRoundComplete = { _, _ -> },
                    onClose = { activeMiniGame = null },
                    showNativeCloseButton = true,
                )
            }

            null -> Unit
        }
    }
}
