package com.dsagym.phone;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/** The web page's side door (phone/src/alarms.ts): the stored list, his choices, and the alarms they make. */
@CapacitorPlugin(name = "ContestAlarms", permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) })
public class ContestAlarmsPlugin extends Plugin {

    @Override
    public void load() {
        AlarmReceiver.channel(getContext()); // made now, so Android's settings list it before the first alarm
        AlarmReceiver.notesChannel(getContext());
        try {
            RefreshJob.ensure(getContext());
        } catch (RuntimeException e) {
            // Capacitor drops a plugin whose load() throws, and hides why: say it here, and keep the page working
            Log.e(Contests.TAG, "the 6-hourly read was not booked", e);
        }
    }

    @PluginMethod
    public void state(PluginCall call) {
        call.resolve(state());
    }

    @PluginMethod
    public void refresh(PluginCall call) {
        new Thread(() -> {
            Contests.refresh(getContext());
            call.resolve(state());
        }).start();
    }

    /** on, ratedOnly (booleans), off (platforms), muted (contest keys), lead, snooze, ringFor, morning, heads (one of
     *  Contests' allowed numbers), style ("alarm" or "notify"): any of them. A value that is not allowed is ignored. */
    @PluginMethod
    public void set(PluginCall call) {
        JSObject d = call.getData();
        SharedPreferences.Editor e = Contests.prefs(getContext()).edit();
        if (d.opt("on") instanceof Boolean) e.putBoolean("on", d.optBoolean("on"));
        if (d.opt("ratedOnly") instanceof Boolean) e.putBoolean("ratedOnly", d.optBoolean("ratedOnly"));
        pick(d, e, "lead", Contests.LEADS);
        pick(d, e, "snooze", Contests.SNOOZES);
        pick(d, e, "ringFor", Contests.RINGS);
        pick(d, e, "morning", Contests.MORNINGS);
        pick(d, e, "heads", Contests.HEADS);
        Object style = d.opt("style");
        if ("alarm".equals(style) || "notify".equals(style)) e.putString("style", (String) style);
        JSONArray off = d.optJSONArray("off");
        if (off != null) e.putString("off", off.toString());
        JSONArray muted = d.optJSONArray("muted");
        if (muted != null) {
            // keep only contests still listed, so the list of muted ones does not grow for ever
            Set<String> listed = new HashSet<>();
            JSONArray list = Contests.load(getContext()).optJSONArray("list");
            if (list != null) for (int i = 0; i < list.length(); i++) {
                JSONObject x = list.optJSONObject(i);
                if (x != null) listed.add(Contests.key(x));
            }
            JSONArray kept = new JSONArray();
            for (int i = 0; i < muted.length(); i++) if (listed.contains(muted.optString(i))) kept.put(muted.optString(i));
            e.putString("muted", kept.toString());
        }
        e.commit();
        Contests.schedule(getContext());
        call.resolve(state());
    }

    /** stores d[name] only when it is a whole number in allowed */
    private static void pick(JSObject d, SharedPreferences.Editor e, String name, int[] allowed) {
        Object v = d.opt(name);
        if (!(v instanceof Number) || ((Number) v).doubleValue() != ((Number) v).intValue()) return;
        for (int a : allowed) if (a == ((Number) v).intValue()) e.putInt(name, a);
    }

    @PluginMethod
    public void test(PluginCall call) {
        Contests.test(getContext());
        call.resolve(state());
    }

    /** Android's own prompt while it still asks; once refused for good (or the channel was turned down), its settings page */
    @PluginMethod
    public void allowNotify(PluginCall call) {
        PermissionState p = getPermissionState("notifications");
        if (Build.VERSION.SDK_INT >= 33 && (p == PermissionState.PROMPT || p == PermissionState.PROMPT_WITH_RATIONALE)) {
            requestPermissionForAlias("notifications", call, "notifyAnswered");
            return;
        }
        NotificationManager nm = getContext().getSystemService(NotificationManager.class);
        Intent i = nm.areNotificationsEnabled()
            ? new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_CHANNEL_ID, AlarmReceiver.CHANNEL)
            : new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
        getActivity().startActivity(i.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName()));
        call.resolve(state());
    }

    @PermissionCallback
    private void notifyAnswered(PluginCall call) {
        call.resolve(state());
    }

    @PluginMethod
    public void allowFullScreen(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 34) {
            getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + getContext().getPackageName())));
        }
        call.resolve(state());
    }

    private JSObject state() {
        Context c = getContext();
        SharedPreferences sp = Contests.prefs(c);
        JSONObject d = Contests.load(c);
        JSObject o = new JSObject();
        o.put("at", d.has("at") ? d.optLong("at") : JSONObject.NULL);
        JSONObject errors = d.optJSONObject("errors");
        o.put("errors", errors != null ? errors : new JSONObject());
        JSONArray list = d.optJSONArray("list");
        o.put("list", list != null ? list : new JSONArray());
        o.put("on", sp.getBoolean("on", true));
        o.put("off", new JSONArray(Contests.strings(sp, "off")));
        o.put("muted", new JSONArray(Contests.strings(sp, "muted")));
        o.put("ratedOnly", sp.getBoolean("ratedOnly", false));
        long lead = Contests.lead(c);
        o.put("lead", lead / Contests.MIN);
        o.put("snooze", Contests.snoozeFor(c) / Contests.MIN);
        o.put("ringFor", Contests.ringFor(c) / Contests.MIN);
        o.put("style", Contests.style(c));
        o.put("morning", Contests.choice(c, "morning", Contests.MORNINGS, Contests.MORNING_DEFAULT));
        o.put("heads", Contests.choice(c, "heads", Contests.HEADS, Contests.HEADS_DEFAULT));
        List<JSONObject> w = Contests.wanted(c);
        if (w.isEmpty()) o.put("next", JSONObject.NULL);
        else {
            JSObject n = new JSObject();
            n.put("name", w.get(0).optString("name"));
            n.put("at", w.get(0).optLong("start") - lead);
            o.put("next", n);
        }
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel ch = nm.getNotificationChannel(AlarmReceiver.CHANNEL);
        JSObject perms = new JSObject();
        perms.put("notify", nm.areNotificationsEnabled() && (ch == null || ch.getImportance() >= NotificationManager.IMPORTANCE_DEFAULT));
        perms.put("fullScreen", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent());
        o.put("perms", perms);
        return o;
    }
}
