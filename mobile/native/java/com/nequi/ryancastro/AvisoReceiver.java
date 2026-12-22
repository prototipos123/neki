package com.nequi.ryancastro;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class AvisoReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        int id = intent.getIntExtra("id", 1);
        String title = intent.getStringExtra("title");
        String body = intent.getStringExtra("body");
        try {
            AvisosNativosPlugin.publicar(context, id == 0 ? 1 : id, title, body);
        } catch (RuntimeException ignored) {
            // Sin permiso de notificaciones el sistema no deja publicarla.
        }
    }
}
