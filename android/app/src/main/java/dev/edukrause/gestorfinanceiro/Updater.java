package dev.edukrause.gestorfinanceiro;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.app.ProgressDialog;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Confere version.json (publicado junto de cada release) e oferece a atualização do APK.
 * Formato: {"versionCode":2,"versionName":"1.1.0","apkUrl":"https://...apk",
 *           "notes":"O que mudou","minVersionCode":1}
 * Se a versão instalada for menor que minVersionCode, a atualização é obrigatória.
 * A instalação é feita por cima (mesmo pacote e mesma assinatura): login e dados continuam.
 */
final class Updater {
    private static final long CHECK_INTERVAL_MS = 30 * 60 * 1000L;
    private final Activity activity;
    private final Handler main = new Handler(Looper.getMainLooper());
    private long lastCheck;
    private boolean busy;
    private File pendingApk;

    Updater(Activity activity) { this.activity = activity; }

    /** Chamado sempre que o app abre ou volta para a tela. */
    void checkIfDue() {
        if (pendingApk != null && canInstall()) { File apk = pendingApk; pendingApk = null; install(apk); return; }
        long now = System.currentTimeMillis();
        if (busy || now - lastCheck < CHECK_INTERVAL_MS) return;
        lastCheck = now;
        busy = true;
        new Thread(() -> {
            try {
                JSONObject info = new JSONObject(fetch(BuildConfig.UPDATE_URL + "?t=" + now));
                int latest = info.getInt("versionCode");
                if (latest > BuildConfig.VERSION_CODE) {
                    boolean required = BuildConfig.VERSION_CODE < info.optInt("minVersionCode", 0);
                    String apkUrl = info.getString("apkUrl");
                    if (!apkUrl.startsWith("https://")) throw new Exception("link inválido");
                    main.post(() -> offer(info.optString("versionName", String.valueOf(latest)),
                        info.optString("notes", ""), apkUrl, required));
                    return;
                }
            } catch (Exception ignored) {
                // Sem internet ou sem release publicada: segue normalmente, tenta de novo depois.
            }
            busy = false;
        }).start();
    }

    private static String fetch(String address) throws Exception {
        for (int i = 0; i < 5; i++) {
            HttpURLConnection c = (HttpURLConnection) new URL(address).openConnection();
            c.setConnectTimeout(10000);
            c.setReadTimeout(10000);
            c.setInstanceFollowRedirects(false);
            int code = c.getResponseCode();
            if (code >= 300 && code < 400) { address = new URL(new URL(address), c.getHeaderField("Location")).toString(); continue; }
            if (code != 200) throw new Exception("HTTP " + code);
            try (InputStream in = c.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) { out.write(buf, 0, n); if (out.size() > 65536) throw new Exception("grande demais"); }
                return out.toString("UTF-8");
            }
        }
        throw new Exception("redirecionamentos demais");
    }

    private void offer(String versionName, String notes, String apkUrl, boolean required) {
        if (activity.isFinishing()) { busy = false; return; }
        String message = (notes.isEmpty() ? "" : notes + "\n\n")
            + "Seus dados e seu login continuam como estão.";
        AlertDialog.Builder dialog = new AlertDialog.Builder(activity)
            .setTitle("Nova versão " + versionName)
            .setMessage(message)
            .setCancelable(!required)
            .setPositiveButton("Atualizar", (d, w) -> download(apkUrl, versionName));
        if (required) dialog.setNegativeButton("Fechar app", (d, w) -> activity.finish());
        else dialog.setNegativeButton("Depois", (d, w) -> busy = false);
        dialog.setOnCancelListener(d -> busy = false);
        dialog.show();
    }

    @SuppressWarnings("deprecation")
    private void download(String apkUrl, String versionName) {
        File dir = new File(activity.getExternalFilesDir(null), "updates");
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) f.delete();
        dir.mkdirs();
        File apk = new File(dir, "gestor-financeiro-" + versionName + ".apk");

        DownloadManager dm = (DownloadManager) activity.getSystemService(Context.DOWNLOAD_SERVICE);
        DownloadManager.Request req = new DownloadManager.Request(Uri.parse(apkUrl))
            .setTitle("Gestor Financeiro " + versionName)
            .setMimeType("application/vnd.android.package-archive")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
            .setDestinationUri(Uri.fromFile(apk));
        long id = dm.enqueue(req);

        ProgressDialog progress = new ProgressDialog(activity);
        progress.setTitle("Baixando atualização");
        progress.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
        progress.setCancelable(false);
        progress.setMax(100);
        progress.show();

        main.post(new Runnable() {
            @Override public void run() {
                try (Cursor c = dm.query(new DownloadManager.Query().setFilterById(id))) {
                    if (c == null || !c.moveToFirst()) { fail(progress, "O download foi cancelado."); return; }
                    int status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                    long done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                    long total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                    if (total > 0) progress.setProgress((int) (done * 100 / total));
                    if (status == DownloadManager.STATUS_SUCCESSFUL) { progress.dismiss(); busy = false; install(apk); return; }
                    if (status == DownloadManager.STATUS_FAILED) { fail(progress, "Não foi possível baixar a atualização."); return; }
                }
                main.postDelayed(this, 400);
            }
        });
    }

    private void fail(ProgressDialog progress, String message) {
        progress.dismiss();
        busy = false;
        lastCheck = 0;
        Toast.makeText(activity, message + " Tente de novo mais tarde.", Toast.LENGTH_LONG).show();
    }

    private boolean canInstall() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O || activity.getPackageManager().canRequestPackageInstalls();
    }

    private void install(File apk) {
        if (!canInstall()) {
            pendingApk = apk;
            new AlertDialog.Builder(activity)
                .setTitle("Permitir atualização")
                .setMessage("Na próxima tela, ative \"Permitir desta fonte\" e volte para o app para concluir.")
                .setPositiveButton("Continuar", (d, w) -> activity.startActivity(
                    new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + activity.getPackageName()))))
                .show();
            return;
        }
        Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".updates", apk);
        Intent intent = new Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        activity.startActivity(intent);
    }
}
