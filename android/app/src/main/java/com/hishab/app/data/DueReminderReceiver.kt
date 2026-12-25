package com.hishab.app.data

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import com.hishab.app.MainActivity
import com.hishab.app.R
import java.time.LocalDate
import java.time.ZoneId

/**
 * Local-only offline due reminder notifications (zero network/FCM).
 */
class DueReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val title = intent.getStringExtra(EXTRA_TITLE) ?: return
        val body = intent.getStringExtra(EXTRA_BODY) ?: ""
        val notifId = intent.getIntExtra(EXTRA_ID, title.hashCode())
        DueNotifications.ensureChannel(context)
        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pi = PendingIntent.getActivity(
            context, notifId, openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notif = NotificationCompat.Builder(context, DueNotifications.CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_hishab_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()
        val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        mgr.notify(notifId, notif)
    }

    companion object {
        const val EXTRA_TITLE = "title"
        const val EXTRA_BODY = "body"
        const val EXTRA_ID = "id"
    }
}

object DueNotifications {
    const val CHANNEL_ID = "hishab_due_reminders"

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val ch = NotificationChannel(
                CHANNEL_ID,
                I18n.tb("বাকির রিমাইন্ডার", "Due reminders"),
                NotificationManager.IMPORTANCE_DEFAULT,
            )
            mgr.createNotificationChannel(ch)
        }
    }

    fun scheduleDueReminder(context: Context, txId: String, title: String, dueDateIso: String, body: String): Boolean {
        if (!Dates.isValidDate(dueDateIso)) return false
        ensureChannel(context)
        val remindDay = Dates.parseISO(dueDateIso).minusDays(1).let {
            val today = LocalDate.now()
            if (it.isBefore(today)) today else it
        }
        val triggerMs = remindDay.atTime(9, 0)
            .atZone(ZoneId.systemDefault())
            .toInstant()
            .toEpochMilli()
            .coerceAtLeast(System.currentTimeMillis() + 5_000L)

        val intent = Intent(context, DueReminderReceiver::class.java).apply {
            putExtra(DueReminderReceiver.EXTRA_TITLE, title)
            putExtra(DueReminderReceiver.EXTRA_BODY, body)
            putExtra(DueReminderReceiver.EXTRA_ID, txId.hashCode())
        }
        val pi = PendingIntent.getBroadcast(
            context, txId.hashCode(), intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val alarm = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        alarm.set(AlarmManager.RTC_WAKEUP, triggerMs, pi)
        return true
    }
}
