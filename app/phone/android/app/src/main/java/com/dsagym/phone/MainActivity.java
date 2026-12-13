package com.dsagym.phone;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ContestAlarmsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
