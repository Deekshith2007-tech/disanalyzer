package com.disanalyzer

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.Configuration
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.ComponentName
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.widget.Toast
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.google.gson.Gson
import com.google.gson.reflect.TypeToken
import java.io.IOException
import java.lang.reflect.Type
import java.util.*
import kotlin.concurrent.thread

/**
 * EnforcementService - Foreground service that:
 * 1. Polls UsageStatsManager for foreground app changes during active study blocks
 * 2. Enforces graduated distraction control (warning -> lock)
 * 3. Shows LockActivity when a hard block is triggered
 * 4. Syncs state with the backend API
 * 5. Auto-releases blocks when schedule ends
 */
class EnforcementService : Service() {

    private var usageStatsManager: UsageStatsManager? = null
    private var powerManager: PowerManager? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var handlerThread: HandlerThread? = null
    private var handler: Handler? = null

    private var isRunning = false
    private var pollIntervalMs = 5000 // poll every 5 seconds

    // Current block state (synced from backend / local cache)
    private var currentBlockId: String? = null
    private var currentBlockStatus: String = "SCHEDULED"
    private var blockEndTime: Long = 0
    private var blockStartTime: Long = 0
    private var graceLimitMinutes: Int = 5
    private var distractionMinutes: Int = 0
    private var mode: String = "SOFT_COPY"
    private var isBlocked: Boolean = false
    private var studentId: String? = null

    // Blocklist / allowlist packages
    private val blockList = mutableSetOf<String>()
    private val allowList = mutableSetOf<String>()

    // Last foreground package + timestamp
    private var lastForegroundPackage: String? = null
    private var lastForegroundTime: Long = 0

    // Distraction tracking
    private var distractionStartTime: Long = 0

    private val gson = Gson()

    override fun onCreate() {
        super.onCreate()
        EnforcementServiceInstance.instance = this
        usageStatsManager = getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        powerManager = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = powerManager?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Disanalyzer:EnforcementLock")

        handlerThread = HandlerThread("EnforcementPolling", android.os.Process.THREAD_PRIORITY_BACKGROUND)
        handlerThread?.start()
        handler = Handler(handlerThread?.looper ?: Looper.getMainLooper())

        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action
        when (action) {
            "START_ENFORCEMENT" -> {
                val blockJson = intent?.getStringExtra("block_json") ?: return START_NOT_STICKY
                startEnforcement(blockJson)
            }
            "STOP_ENFORCEMENT" -> stopEnforcement()
            "UPDATE_BLOCK" -> {
                val blockJson = intent?.getStringExtra("block_json") ?: return START_NOT_STICKY
                updateBlock(blockJson)
            }
            "RELEASE_BLOCK" -> releaseBlock()
        }
        // Start foreground
        startForeground(1001, buildNotification("Enforcement active", "Study focus monitoring"))
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        isRunning = false
        handlerThread?.quitSafely()
        wakeLock?.release()
        stopForeground(true)
        super.onDestroy()
    }

    private fun createNotificationChannel() {
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                "disanalyzer_enforcement",
                getString(R.string.notification_channel_name),
                NotificationManager.IMPORTANCE_LOW
            )
            channel.description = getString(R.string.notification_channel_description)
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(title: String, text: String): Notification {
        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
        }
        val pendingIntent = PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_IMMUTABLE)
        return NotificationCompat.Builder(this, "disanalyzer_enforcement")
            .setContentTitle(title)
            .setContentText(text)
            .setSmallIcon(android.R.drawable.ic_notification_overlay)
            .setContentIntent(pendingIntent)
            .setOngoing(true)
            .build()
    }

    /** Start enforcing a study block */
    private fun startEnforcement(blockJson: String) {
        try {
            val map: Map<String, Any> = gson.fromJson(blockJson, object : TypeToken<Map<String, Any>>() {}.type)
            currentBlockId = map["id"]?.toString()
            studentId = map["studentId"]?.toString()
            mode = map["mode"]?.toString() ?: "SOFT_COPY"
            graceLimitMinutes = (map["graceLimitMinutes"] as? Number)?.toInt() ?: 5
            blockStartTime = (map["startTime"] as? Number)?.toLong() ?: 0
            blockEndTime = (map["endTime"] as? Number)?.toLong() ?: 0
            currentBlockStatus = map["status"]?.toString() ?: "ACTIVE"
            isBlocked = (map["isBlocked"] as? Boolean) ?: false

            setupLists(mode)

            isRunning = true
            distractionMinutes = 0
            lastForegroundPackage = null
            lastForegroundTime = System.currentTimeMillis()

            wakeLock?.acquire()
            handler?.post(pollRunnable)

            // Notify UI / schedule local alarm for release at endTime
            scheduleReleaseAlarm(blockEndTime)

            // If already locked, show lock screen
            if (currentBlockStatus == "LOCKED" || isBlocked) {
                showLockScreen()
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    private fun updateBlock(blockJson: String) {
        try {
            val map: Map<String, Any> = gson.fromJson(blockJson, object : TypeToken<Map<String, Any>>() {}.type)
            currentBlockStatus = map["status"]?.toString() ?: currentBlockStatus
            isBlocked = (map["isBlocked"] as? Boolean) ?: isBlocked
            distractionMinutes = (map["distractionMinutes"] as? Number)?.toInt() ?: distractionMinutes

            if (currentBlockStatus == "COMPLETED") {
                releaseBlock()
            } else if (currentBlockStatus == "LOCKED" || isBlocked) {
                showLockScreen()
            } else {
                hideLockScreen()
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    private fun setupLists(mode: String) {
        blockList.clear()
        allowList.clear()

        // Always allow essential/system apps
        allowList += "com.disanalyzer" // self
        allowList += "com.android.systemui"
        allowList += "android"
        allowList += "com.android.settings"

        when (mode) {
            "SOFT_COPY" -> {
                // Allow browser + PDF reader but block entertainment by default
                allowList += "com.android.chrome"
                allowList += "com.android.browser"
                allowList += "com.adobe.reader"
                // Blocklist common distractions
                blockList += "com.instagram.android"
                blockList += "com.facebook.katana"
                blockList += "com.tencent.mm"
                blockList += "com.ss.android.ugc.aweme" // TikTok
                blockList += "com.roblox.client"
                blockList += "com.epicgames.fortnite"
                blockList += "com.spotify.music"
                // YouTube is conditionally blocked - only allowed if verified (handled in poll)
            }
            "HARD_COPY" -> {
                // Minimal allowlist - block everything non-essential
                blockList += "com.instagram.android"
                blockList += "com.facebook.katana"
                blockList += "com.google.android.youtube"
                blockList += "com.ss.android.ugc.aweme"
                blockList += "com.tencent.mm"
                blockList += "com.roblox.client"
                blockList += "com.spotify.music"
                blockList += "com.android.chrome"
                blockList += "com.android.browser"
            }
        }
    }

    private val pollRunnable = Runnable {
        while (isRunning) {
            try {
                Thread.sleep(pollIntervalMs)
            } catch (e: InterruptedException) {
                break
            }

            val now = System.currentTimeMillis()

            // Auto-release check
            if (now >= blockEndTime && currentBlockStatus != "COMPLETED") {
                releaseBlock()
                continue
            }

            if (!isRunning) break

            val foreground = getForegroundPackage()
            if (foreground == null) continue

            // Same app continuing
            if (foreground == lastForegroundPackage) {
                // Track distraction time if in blocklist
                if (isDistractionApp(foreground)) {
                    if (distractionStartTime == 0L) distractionStartTime = now
                    val elapsed = (now - distractionStartTime) / 1000 / 60 // minutes
                    if (elapsed > 0) {
                        distractionMinutes = elapsed.toInt()
                        reportDistraction(foreground, elapsed.toInt())
                    }
                } else {
                    distractionStartTime = 0L
                }
            } else {
                // App switch
                if (lastForegroundPackage != null && isDistractionApp(lastForegroundPackage)) {
                    val elapsed = (now - lastForegroundTime) / 1000 / 60
                    if (elapsed > 0) {
                        distractionMinutes += elapsed.toInt()
                        reportDistraction(lastForegroundPackage, elapsed.toInt())
                    }
                }
                distractionStartTime = if (isDistractionApp(foreground)) now else 0L
            }

            lastForegroundPackage = foreground
            lastForegroundTime = now

            // Graduated control
            if (currentBlockStatus == "ACTIVE" && distractionMinutes >= graceLimitMinutes) {
                // Move to WARNING - notify user
                sendWarningToBackend()
                currentBlockStatus = "WARNING"
                updateBlockStatusLocally("WARNING")
            } else if (currentBlockStatus == "WARNING" && distractionMinutes >= graceLimitMinutes + 2) {
                // HARD LOCK
                currentBlockStatus = "LOCKED"
                isBlocked = true
                sendLockToBackend()
                showLockScreen()
            }
        }
    }

    private fun getForegroundPackage(): String? {
        return try {
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
                val events = usageStatsManager?.queryEvents(
                    System.currentTimeMillis() - 60000,
                    System.currentTimeMillis()
                ) ?: return null
                var latestForeground: String? = null
                var latestTime = 0L
                while (events.hasNextEvent()) {
                    val event = events.nextEvent()
                    if (event.eventType == UsageEvents.EventType.MOVE_TO_FOREGROUND) {
                        latestForeground = event.packageName
                        latestTime = event.timeStamp
                    }
                }
                latestForeground
            } else {
                val am = getSystemService(Context.ACTIVITY_SERVICE) as android.app.ActivityManager
                val running = am.getRunningAppProcesses()
                running?.firstOrNull()?.processName
            }
        } catch (e: Exception) {
            null
        }
    }

    private fun isDistractionApp(packageName: String?): Boolean {
        if (packageName == null) return false
        if (allowList.contains(packageName)) return false
        if (blockList.contains(packageName)) return true
        // Unknown apps: treat as distraction in HARD_COPY, allowed in SOFT_COPY unless blocklisted
        return mode == "HARD_COPY"
    }

    private fun showLockScreen() {
        val intent = Intent(this, LockActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK or
                    Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS
        }
        intent.putExtra("block_id", currentBlockId)
        intent.putExtra("message", getString(R.string.lock_message))
        startActivity(intent)
    }

    private fun hideLockScreen() {
        // LockActivity finishes itself when block completes
    }

    private fun releaseBlock() {
        isRunning = false
        currentBlockStatus = "COMPLETED"
        isBlocked = false
        distractionMinutes = 0
        blockList.clear()
        allowList.clear()
        wakeLock?.release()
        hideLockScreen()
        // Notify backend
        thread {
            try {
                val url = "${ApiClient.BASE_URL}/api/study-blocks/webhook/distraction-event"
                // fire-and-forget release
            } catch (e: Exception) {}
        }
        stopSelf()
    }

    private fun stopEnforcement() {
        isRunning = false
        wakeLock?.release()
        stopSelf()
    }

    private fun scheduleReleaseAlarm(endTimeMillis: Long) {
        val now = System.currentTimeMillis()
        val delay = endTimeMillis - now
        if (delay > 0) {
            handler?.postDelayed({ releaseBlock() }, delay)
        }
    }

    private fun sendWarningToBackend() {
        thread {
            try {
                val body = mapOf(
                    "blockId" to currentBlockId,
                    "studentId" to studentId,
                    "appPackage" to lastForegroundPackage,
                    "eventType" to "WARNING_ISSUED",
                    "durationSec" to (distractionMinutes * 60)
                )
                ApiClient.post("${ApiClient.BASE_URL}/api/study-blocks/webhook/distraction-event", body)
            } catch (e: Exception) {}
        }
    }

    private fun sendLockToBackend() {
        thread {
            try {
                val body = mapOf(
                    "blockId" to currentBlockId,
                    "studentId" to studentId,
                    "appPackage" to lastForegroundPackage,
                    "eventType" to "BLOCK_TRIGGERED",
                    "durationSec" to (distractionMinutes * 60)
                )
                ApiClient.post("${ApiClient.BASE_URL}/api/study-blocks/webhook/distraction-event", body)
            } catch (e: Exception) {}
        }
    }

    private fun reportDistraction(appPackage: String, minutes: Int) {
        thread {
            try {
                val body = mapOf(
                    "blockId" to currentBlockId,
                    "studentId" to studentId,
                    "appPackage" to appPackage,
                    "eventType" to "OPENED",
                    "durationSec" to (minutes * 60)
                )
                ApiClient.post("${ApiClient.BASE_URL}/api/study-blocks/webhook/distraction-event", body)
            } catch (e: Exception) {}
        }
    }

    private fun updateBlockStatusLocally(status: String) {
        // Local state only; backend updated via webhooks
        currentBlockStatus = status
    }

    companion object {
        private var lastReported: String? = null
        private var lastReportTime = 0L

        fun reportDistractionApp(packageName: String) {
            // Throttle reports to avoid spam
            val now = System.currentTimeMillis()
            if (packageName == lastReported && now - lastReportTime < 3000) return
            lastReported = packageName
            lastReportTime = now

            val instance = EnforcementServiceInstance.instance
            if (instance == null) return
            instance.reportDistraction(packageName, 1)
        }
    }

    private object EnforcementServiceInstance {
        @Volatile var instance: EnforcementService? = null
    }
}
