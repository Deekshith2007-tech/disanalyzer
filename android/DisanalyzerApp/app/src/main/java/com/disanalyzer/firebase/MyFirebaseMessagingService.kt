package com.disanalyzer.firebase

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import com.disanalyzer.EnforcementService
import com.disanalyzer.LockActivity
import com.disanalyzer.R
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * MyFirebaseMessagingService - Receives FCM push notifications.
 * High-priority data messages trigger the flash-style alert UI / lock screen.
 */
class MyFirebaseMessagingService : FirebaseMessagingService() {

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        // Send token to backend
        com.disanalyzer.ApiClient.sendDeviceToken(token)
    }

    override fun onMessageReceived(remoteMessage: RemoteMessage) {
        super.onMessageReceived(remoteMessage)
        val data = remoteMessage.data

        if (data.isNotEmpty()) {
            val type = data["type"]
            if (type == "STUDY_ALERT") {
                showFlashAlert(data)
            } else if (type == "BLOCK_STATE") {
                handleBlockState(data)
            }
        }

        val notification = remoteMessage.notification
        if (notification != null) {
            showNotification(notification.title ?: "Disanalyzer", notification.body ?: "")
        }
    }

    private fun showFlashAlert(data: Map<String, String>) {
        val title = data["title"] ?: "Study Alert"
        val body = data["body"] ?: "Your child needs attention during study time."
        val blockId = data["blockId"] ?: ""

        // Show local notification
        showNotification(title, body)

        // Trigger lock screen if the block is locked
        val actionConfirm = data["actionConfirm"]
        if (actionConfirm == "confirm_block") {
            val intent = Intent(this, LockActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK or
                    Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS
            }
            intent.putExtra("block_id", blockId)
            intent.putExtra("message", body)
            startActivity(intent)
        }

        // Tell enforcement service to lock
        val serviceIntent = Intent(this, EnforcementService::class.java).apply {
            action = "UPDATE_BLOCK"
            putExtra("block_json", data.toString())
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(serviceIntent)
        } else {
            startService(serviceIntent)
        }
    }

    private fun handleBlockState(data: Map<String, String>) {
        val action = data["action"]
        if (action == "release_all_blocks") {
            val intent = Intent(this, EnforcementService::class.java).apply {
                action = "RELEASE_BLOCK"
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent)
            } else {
                startService(intent)
            }
        }
    }

    private fun showNotification(title: String, body: String) {
        val channelId = "disanalyzer_alerts"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId, "Disanalyzer Alerts", NotificationManager.IMPORTANCE_HIGH
            )
            channel.description = "Urgent study alerts"
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }

        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
        }
        val pendingIntent = android.app.PendingIntent.getActivity(this, 0, intent,
            android.app.PendingIntent.FLAG_IMMUTABLE)

        val builder = NotificationCompat.Builder(this, channelId)
            .setContentTitle(title)
            .setContentText(body)
            .setSmallIcon(android.R.drawable.ic_notification_overlay)
            .setContentIntent(pendingIntent)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)

        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(2001, builder.build())
    }
}
