package com.dsagym.phone;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Alarms do not outlive a restart: set them again from the stored list, and make sure the 6-hourly read is booked. */
public class BootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context c, Intent i) {
        String a = String.valueOf(i.getAction());
        if (!a.equals(Intent.ACTION_BOOT_COMPLETED) && !a.equals(Intent.ACTION_MY_PACKAGE_REPLACED)) return;
        Contests.schedule(c);
        RefreshJob.ensure(c);
    }
}
