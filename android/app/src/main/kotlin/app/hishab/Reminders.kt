package app.hishab

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import app.hishab.core.*

/** Due reminders, raised by the phone itself: no network and no service. */
object DueReminders {
    private const val CHANNEL = "dues"
    private const val FIRE = "app.hishab.DUE"

    private fun prefs(context: Context) = context.getSharedPreferences("hishab", Context.MODE_PRIVATE)

    private fun alarmIntent(context: Context, key: String) = PendingIntent.getBroadcast(
        context, 0,
        // the data makes each reminder its own PendingIntent
        Intent(context, DueReceiver::class.java).setAction(FIRE).setData(Uri.parse("hishab://due/$key")),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    /** Replaces every scheduled reminder with what the books say now. */
    @Synchronized
    fun sync(context: Context, ledger: Ledger) {
        val manager = context.getSystemService(AlarmManager::class.java)
        prefs(context).getStringSet("alarms", emptySet()).orEmpty().forEach { manager.cancel(alarmIntent(context, it)) }
        val keys = Reminders.plan(ledger, System.currentTimeMillis()).map { a ->
            val key = "${Uri.encode(a.txId)}/${a.daysBefore}"
            // inexact on purpose: a few minutes do not matter, and it needs no special permission
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, a.at, alarmIntent(context, key))
            key
        }.toSet()
        prefs(context).edit().putStringSet("alarms", keys).apply()
    }

    fun allowed(context: Context) =
        Build.VERSION.SDK_INT < 33 || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    fun show(context: Context, txId: String) {
        if (!allowed(context)) return
        val ledger = LedgerFile(context.filesDir).load() ?: return
        val item = Accounting.dueItems(Derived(ledger)).firstOrNull { it.tx.id == txId && it.remaining > 0 } ?: return
        val due = item.tx.dueDate ?: return
        I18n.lang = prefs(context).getString("lang", "bn")!!
        Money.digits = prefs(context).getString("digits", "bn")!!
        val what = if (item.direction == "payable") tb("দিতে হবে", "To pay") else tb("পাওনা", "To receive")
        val title = "$what: ${item.tx.party?.ifEmpty { null } ?: item.tx.title}"
        val body = "${Money.format(item.remaining)} · " + tb("শেষ তারিখ ", "due ") + Dates.format(due)

        val notifications = context.getSystemService(NotificationManager::class.java)
        notifications.createNotificationChannel(NotificationChannel(CHANNEL, tb("বাকির রিমাইন্ডার", "Due reminders"), NotificationManager.IMPORTANCE_DEFAULT))
        val open = PendingIntent.getActivity(context, 0,
            Intent(context, MainActivity::class.java).putExtra("route", "dues")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        fun builder() = Notification.Builder(context, CHANNEL).setSmallIcon(R.drawable.ic_stat_due).setContentIntent(open).setAutoCancel(true)
        notifications.notify(txId, 0, builder().setContentTitle(title).setContentText(body)
            // names and amounts stay off a locked screen
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setPublicVersion(builder().setContentTitle(tb("বাকির রিমাইন্ডার", "Due reminder")).build())
            .build())
    }
}

/** A reminder coming due, or the phone telling us its alarms were lost or its clock moved. */
class DueReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val data = intent.data
        if (data?.scheme == "hishab") {
            data.pathSegments.firstOrNull()?.let { DueReminders.show(context, it) }
        } else {
            LedgerFile(context.filesDir).load()?.let { DueReminders.sync(context, it) }
        }
    }
}
