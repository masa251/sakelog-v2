package com.sakelog.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SakeLogPrintPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
