package com.betscoutai.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.speech.RecognizerIntent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;

/**
 * Dictee vocale de l'assistant : ouvre la reconnaissance vocale du telephone (Google)
 * et renvoie le texte compris. Pas besoin de permission micro : c'est l'appli Google qui ecoute.
 */
@CapacitorPlugin(name = "VoiceInput")
public class VoiceInputPlugin extends Plugin {

    @PluginMethod
    public void listen(PluginCall call) {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, call.getString("lang", "fr-FR"));
        intent.putExtra(RecognizerIntent.EXTRA_PROMPT, call.getString("prompt", "Pose ta question"));
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        try {
            startActivityForResult(call, intent, "onResult");
        } catch (ActivityNotFoundException e) {
            call.reject("Reconnaissance vocale indisponible : installe ou active l'appli Google", "UNAVAILABLE");
        }
    }

    @ActivityCallback
    private void onResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject ret = new JSObject();
        if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
            ArrayList<String> list = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            ret.put("text", list != null && !list.isEmpty() ? list.get(0) : "");
        } else {
            ret.put("text", "");
        }
        call.resolve(ret);
    }
}
