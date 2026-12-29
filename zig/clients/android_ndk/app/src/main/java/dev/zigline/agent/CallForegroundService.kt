package dev.zigline.agent

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.IBinder

/**
 * Keeps voice audio active when an agent switches apps or locks their Android device.
 */
class CallForegroundService : Service() {
    override fun onCreate() {
        super.onCreate()
        ensureChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val note = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, AndroidCallBridge.NOTIFICATION_CHANNEL_ID)
                .setContentTitle("Zigline Active Interaction")
                .setContentText("Voice session connected")
                .setSmallIcon(android.R.drawable.sym_action_call)
                .build()
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
                .setContentTitle("Zigline Active Interaction")
                .setContentText("Voice session connected")
                .setSmallIcon(android.R.drawable.sym_action_call)
                .build()
        }
        startForeground(101, note)
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java)
            val channel = NotificationChannel(
                AndroidCallBridge.NOTIFICATION_CHANNEL_ID,
                "Active Calls",
                NotificationManager.IMPORTANCE_LOW
            )
            manager.createNotificationChannel(channel)
        }
    }
}
