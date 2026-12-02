package com.betscoutai.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(VoiceInputPlugin.class); // dictee vocale de l'assistant
        super.onCreate(savedInstanceState);
    }
}
