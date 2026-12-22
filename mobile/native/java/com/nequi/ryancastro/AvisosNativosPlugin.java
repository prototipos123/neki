package com.nequi.ryancastro;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.app.NotificationCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

@CapacitorPlugin(
    name = "AvisosNativos",
    permissions = @Permission(strings = { android.Manifest.permission.POST_NOTIFICATIONS }, alias = "display")
)
public class AvisosNativosPlugin extends Plugin {
    static final String CHANNEL_ID = "avisos";
    private static final String FILE_PROVIDER = "com.nequi.ryancastro.fileprovider";

    @PluginMethod
    public void permiso(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || habilitadas()) {
            JSObject result = new JSObject();
            result.put("display", habilitadas() ? "granted" : "denied");
            call.resolve(result);
            return;
        }
        requestPermissionForAlias("display", call, "permisoListo");
    }

    @PermissionCallback
    private void permisoListo(PluginCall call) {
        JSObject result = new JSObject();
        result.put("display", habilitadas() ? "granted" : "denied");
        call.resolve(result);
    }

    @PluginMethod
    public void mostrar(PluginCall call) {
        if (!habilitadas()) {
            call.reject("permiso");
            return;
        }
        String title = call.getString("title", "Nequi");
        String body = call.getString("body", "Aviso");
        Integer rawId = call.getInt("id", 1);
        int id = rawId == null || rawId == 0 ? 1 : rawId;
        long when = call.getData() != null ? call.getData().optLong("at", 0L) : 0L;
        Context context = getContext();
        asegurarCanal(context);
        if (when > System.currentTimeMillis() + 800) {
            programar(context, id, title, body, when);
        } else {
            publicar(context, id, title, body);
        }
        JSObject result = new JSObject();
        result.put("id", id);
        call.resolve(result);
    }

    @PluginMethod
    public void cancelar(PluginCall call) {
        Integer rawId = call.getInt("id", 1);
        int id = rawId == null ? 1 : rawId;
        Context context = getContext();
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) manager.cancel(id);
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms != null) alarms.cancel(alarma(context, id, "", ""));
        call.resolve();
    }

    @PluginMethod
    public void instalar(PluginCall call) {
        String url = call.getString("url");
        if (!urlPermitida(url)) {
            call.reject("url");
            return;
        }
        if (Build.VERSION.SDK_INT >= 26 && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(settings);
            call.reject("permiso-instalar");
            return;
        }
        new Thread(() -> {
            File dest = new File(getContext().getCacheDir(), "nequi-update.apk");
            try {
                descargar(url, dest);
                abrirInstalador(dest);
                call.resolve();
            } catch (Exception error) {
                if (dest.exists()) dest.delete();
                call.reject(error.getMessage() == null ? "descarga" : error.getMessage());
            }
        }).start();
    }

    static void publicar(Context context, int id, String title, String body) {
        asegurarCanal(context);
        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent content = PendingIntent.getActivity(context, id, open, banderas());
        int icon = context.getResources().getIdentifier("ic_aviso", "drawable", context.getPackageName());
        if (icon == 0) icon = android.R.drawable.ic_dialog_info;
        Notification notification = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(icon)
            .setContentTitle(title == null || title.isEmpty() ? "Nequi" : title)
            .setContentText(body == null ? "" : body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body == null ? "" : body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(content)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .build();
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) manager.notify(id, notification);
    }

    private static void programar(Context context, int id, String title, String body, long when) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) {
            publicar(context, id, title, body);
            return;
        }
        PendingIntent pending = alarma(context, id, title, body);
        if (Build.VERSION.SDK_INT >= 31 && !alarms.canScheduleExactAlarms()) {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pending);
        } else if (Build.VERSION.SDK_INT >= 23) {
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pending);
        } else {
            alarms.setExact(AlarmManager.RTC_WAKEUP, when, pending);
        }
    }

    private static PendingIntent alarma(Context context, int id, String title, String body) {
        Intent intent = new Intent(context, AvisoReceiver.class);
        intent.putExtra("id", id);
        intent.putExtra("title", title);
        intent.putExtra("body", body);
        return PendingIntent.getBroadcast(context, id, intent, banderas());
    }

    private static int banderas() {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return flags;
    }

    private static void asegurarCanal(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Avisos", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Notificaciones de la app");
        channel.enableVibration(true);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager != null) manager.createNotificationChannel(channel);
    }

    private boolean habilitadas() {
        if (Build.VERSION.SDK_INT < 24) return true;
        NotificationManager manager = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        return manager == null || manager.areNotificationsEnabled();
    }

    private void abrirInstalador(File apk) {
        Uri uri = FileProvider.getUriForFile(getContext(), FILE_PROVIDER, apk);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        getContext().startActivity(intent);
    }

    private void descargar(String url, File dest) throws Exception {
        HttpURLConnection conn = abrir(url, 0);
        try {
            int code = conn.getResponseCode();
            if (code != 200) throw new Exception("descarga " + code);
            try (InputStream in = conn.getInputStream(); OutputStream out = new FileOutputStream(dest)) {
                byte[] buffer = new byte[8192];
                int read;
                while ((read = in.read(buffer)) != -1) out.write(buffer, 0, read);
            }
        } finally {
            conn.disconnect();
        }
        if (!dest.exists() || dest.length() < 100000) throw new Exception("archivo incompleto");
    }

    private HttpURLConnection abrir(String url, int saltos) throws Exception {
        if (!urlPermitida(url) || saltos > 5) throw new Exception("url");
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setInstanceFollowRedirects(false);
        conn.setConnectTimeout(20000);
        conn.setReadTimeout(120000);
        conn.setRequestProperty("User-Agent", "Nequi-Android");
        conn.setRequestProperty("Accept", "*/*");
        int code = conn.getResponseCode();
        if (code >= 300 && code < 400) {
            String next = conn.getHeaderField("Location");
            conn.disconnect();
            if (next == null) throw new Exception("descarga");
            if (next.startsWith("/")) next = "https://github.com" + next;
            return abrir(next, saltos + 1);
        }
        return conn;
    }

    private boolean urlPermitida(String url) {
        if (url == null) return false;
        try {
            URL parsed = new URL(url);
            if (!"https".equalsIgnoreCase(parsed.getProtocol())) return false;
            String host = parsed.getHost() == null ? "" : parsed.getHost().toLowerCase();
            String path = parsed.getPath() == null ? "" : parsed.getPath();
            if (host.equals("github.com")) {
                return path.startsWith("/prototipos123/neki/") || path.startsWith("/icaruswebservice-cyber/nequi/");
            }
            return host.equals("objects.githubusercontent.com")
                || host.equals("release-assets.githubusercontent.com")
                || host.equals("github-releases.githubusercontent.com");
        } catch (Exception error) {
            return false;
        }
    }
}
