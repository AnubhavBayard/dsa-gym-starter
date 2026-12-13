package com.dsagym.phone;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.util.Log;
import org.json.JSONObject;

/**
 * Rings: an alarm-category notification on its own channel, with the alarm sound on the alarm stream (so it sounds in
 * silent mode too) repeating until he answers (FLAG_INSISTENT). A locked phone shows AlarmActivity full screen; a phone
 * in use shows it as a heads-up notification with Snooze and Stop. A tap on it opens the contest page and ends the ring.
 */
public class AlarmReceiver extends BroadcastReceiver {

    static final String RING = "com.dsagym.phone.RING";
    static final String SNOOZE = "com.dsagym.phone.SNOOZE";
    static final String STOP = "com.dsagym.phone.STOP";
    /** tells an open alarm screen that its alarm was answered (or it went quiet) */
    static final String CLOSE = "com.dsagym.phone.CLOSE";
    /** a channel's sound cannot change once made: a different sound needs a new id */
    static final String CHANNEL = "contest-alarm-1";
    /** then it goes quiet by itself, as the clock app's alarms do */
    static final long RING_FOR = 10 * Contests.MIN;

    @Override
    public void onReceive(Context c, Intent i) {
        JSONObject x;
        try {
            x = new JSONObject(i.getStringExtra("contest"));
        } catch (Exception e) {
            return;
        }
        String a = String.valueOf(i.getAction());
        if (a.equals(RING)) ring(c, x);
        else if (a.equals(SNOOZE)) {
            Contests.snooze(c, x);
            stop(c, x);
        } else if (a.equals(STOP)) stop(c, x);
    }

    static void channel(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Contest alarms", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Rings 15 minutes before a contest starts");
        Uri sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (sound == null) sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        ch.setSound(sound, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        ch.enableVibration(true);
        ch.setVibrationPattern(new long[] { 0, 700, 500, 700 });
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        ch.setBypassDnd(true);
        nm.createNotificationChannel(ch);
    }

    static void ring(Context c, JSONObject x) {
        channel(c);
        String key = Contests.key(x);
        long start = x.optLong("start");
        String url = x.optString("url");
        Intent full = new Intent(c, AlarmActivity.class).setData(Uri.parse("dsagym://ring/" + Uri.encode(key)))
            .putExtra("contest", x.toString()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
        PendingIntent fullScreen = PendingIntent.getActivity(c, 0, full, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Intent open = url.isEmpty() ? new Intent(c, MainActivity.class) : new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent tap = PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_alarm)
            .setColor(0xFFF4F1EA)
            .setContentTitle(x.optString("name"))
            .setContentText(Contests.platformName(x.optString("platform")) + " · starts " + Contests.hhmm(start))
            .setCategory(Notification.CATEGORY_ALARM)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setFullScreenIntent(fullScreen, true)
            .setContentIntent(tap)
            .setAutoCancel(true)
            .setOngoing(true)
            .setTimeoutAfter(RING_FOR)
            .setWhen(start)
            .setShowWhen(true)
            .setUsesChronometer(true)
            .setChronometerCountDown(true)
            .addAction(new Notification.Action.Builder((Icon) null, "Snooze 5 min", act(c, SNOOZE, x)).build())
            .addAction(new Notification.Action.Builder((Icon) null, "Stop", act(c, STOP, x)).build())
            .build();
        n.flags |= Notification.FLAG_INSISTENT;
        c.getSystemService(NotificationManager.class).notify(key.hashCode(), n);
        Log.i(Contests.TAG, "ringing " + key);
    }

    private static PendingIntent act(Context c, String action, JSONObject x) {
        Intent i = new Intent(c, AlarmReceiver.class).setAction(action).setData(Uri.parse("dsagym://act/" + Uri.encode(Contests.key(x))))
            .putExtra("contest", x.toString());
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void stop(Context c, JSONObject x) {
        String key = Contests.key(x);
        c.getSystemService(NotificationManager.class).cancel(key.hashCode());
        c.sendBroadcast(new Intent(CLOSE).setPackage(c.getPackageName()).putExtra("key", key));
        Log.i(Contests.TAG, "answered " + key);
    }
}
