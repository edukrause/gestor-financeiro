package dev.edukrause.gestorfinanceiro;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Confere version.json (publicado na branch app-updates) e oferece a atualização do APK.
 * Formato: {"versionCode":2,"versionName":"1.1.0","apkUrl":"https://...apk",
 *           "notes":"O que mudou","minVersionCode":1}
 * Se a versão instalada for menor que minVersionCode, a atualização é obrigatória.
 * A instalação é feita por cima (mesmo pacote e mesma assinatura): login e dados continuam.
 *
 * Os avisos abrem dentro do sistema, na mesma janela usada pelo Gestor Financeiro
 * (app-dialog). Se a página do sistema não estiver carregada (ex.: sem internet),
 * usa a janela do Android.
 */
final class Updater {
    private static final long CHECK_INTERVAL_MS = 5 * 60 * 1000L;

    /** Cria/atualiza a janela no padrão do sistema. Recebe {id,title,text,progress,buttons:[{id,label,main}],cancel}. */
    private static final String JS_HELPER =
        "(function(){if(window.__gfUpd)return;var d=null;"
        + "function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}"
        + "function close(){if(!d)return;var x=d;d=null;x.classList.add('modal-leaving');"
        + "var done=function(){try{x.close()}catch(e){}x.remove()};x.addEventListener('animationend',done,{once:true});setTimeout(done,260)}"
        + "window.__gfUpd={ready:function(){return !!document.getElementById('root')&&getComputedStyle(document.documentElement).getPropertyValue('--surface').trim()!==''},"
        + "open:function(c){if(d&&d.dataset.id===c.id){this.update(c);return}if(d){try{d.close()}catch(e){}d.remove();d=null}"
        + "d=el('dialog','app-dialog modal-motion');d.style.outline='none';d.dataset.id=c.id;d.setAttribute('aria-labelledby','gf-upd-title');"
        + "var h=el('h2',null,c.title);h.id='gf-upd-title';d.appendChild(h);"
        + "var p=el('p','gf-upd-text');p.style.whiteSpace='pre-line';p.style.color='var(--muted)';p.style.margin='10px 0 0';d.appendChild(p);"
        + "var g=el('progress');g.max=100;g.style.marginTop='16px';d.appendChild(g);"
        + "var a=el('div','form-actions');a.style.marginTop='20px';d.appendChild(a);"
        + "d.addEventListener('cancel',function(e){e.preventDefault();if(d&&d.dataset.cancel)GFUpdater.action(d.dataset.cancel)});"
        + "document.body.appendChild(d);this.update(c);d.showModal()},"
        + "update:function(c){if(!d)return;d.querySelector('h2').textContent=c.title;d.querySelector('.gf-upd-text').textContent=c.text||'';"
        + "var g=d.querySelector('progress');if(c.progress==null)g.style.display='none';else{g.style.display='';if(c.progress<0)g.removeAttribute('value');else g.value=c.progress}"
        + "d.dataset.cancel=c.cancel||'';var a=d.querySelector('.form-actions');a.replaceChildren();a.style.display=c.buttons.length?'':'none';"
        + "c.buttons.forEach(function(b){var x=el('button','header-button'+(b.main?' button-main':''),b.label);x.type='button';"
        + "x.onclick=function(){GFUpdater.action(b.id)};a.appendChild(x)})},"
        + "close:close}})();";

    private final Activity activity;
    private final WebView web;
    private final Handler main = new Handler(Looper.getMainLooper());
    private long lastCheck;
    private boolean busy;
    private File pendingApk;
    private String apkUrl, versionName;
    private boolean required;

    Updater(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        web.addJavascriptInterface(new Bridge(), "GFUpdater");
    }

    /** Chamado sempre que o app abre ou volta para a tela. */
    void checkIfDue() {
        if (pendingApk != null && canInstall()) { File apk = pendingApk; pendingApk = null; closeDialog(); install(apk); return; }
        long now = System.currentTimeMillis();
        if (busy || now - lastCheck < CHECK_INTERVAL_MS) return;
        lastCheck = now;
        busy = true;
        new Thread(() -> {
            try {
                JSONObject info = new JSONObject(fetch(BuildConfig.UPDATE_URL + "?t=" + now));
                int latest = info.getInt("versionCode");
                if (latest > BuildConfig.VERSION_CODE) {
                    String url = info.getString("apkUrl");
                    if (!url.startsWith("https://")) throw new Exception("link inválido");
                    apkUrl = url;
                    versionName = info.optString("versionName", String.valueOf(latest));
                    required = BuildConfig.VERSION_CODE < info.optInt("minVersionCode", 0);
                    String notes = info.optString("notes", "");
                    main.post(() -> offer(notes));
                    return;
                }
            } catch (Exception ignored) {
                // Sem internet ou sem versão publicada: segue normalmente e tenta de novo depois.
            }
            busy = false;
        }).start();
    }

    // ---------- janelas ----------

    private void offer(String notes) {
        if (activity.isFinishing()) { busy = false; return; }
        String text = (notes.isEmpty() ? "" : notes + "\n\n") + "Seus dados e seu login continuam como estão.";
        show("offer", "Nova versão " + versionName, text, null,
            required ? new String[][]{{"exit", "Fechar app", ""}, {"update", "Atualizar", "main"}}
                     : new String[][]{{"later", "Depois", ""}, {"update", "Atualizar", "main"}},
            required ? null : "later");
    }

    private void showProgress(int percent) {
        show("download", "Baixando atualização", percent < 0 ? "Preparando…" : percent + "%", percent, new String[0][], null);
    }

    private void askPermission() {
        show("permission", "Permitir atualização",
            "Na próxima tela, ative \"Permitir desta fonte\" e volte para o app para concluir.",
            null, new String[][]{{"later", "Agora não", ""}, {"permission", "Continuar", "main"}}, "later");
    }

    private void showError(String message) {
        show("error", "Atualização não concluída", message + " Tente de novo mais tarde.", null,
            new String[][]{{"close", "Fechar", "main"}}, "close");
    }

    /** Abre a janela no padrão do sistema; sem a página carregada, usa a janela do Android. */
    private void show(String id, String title, String text, Integer progress, String[][] buttons, String cancel) {
        try {
            JSONObject c = new JSONObject().put("id", id).put("title", title).put("text", text)
                .put("progress", progress == null ? JSONObject.NULL : progress).put("cancel", cancel == null ? "" : cancel);
            JSONArray bs = new JSONArray();
            for (String[] b : buttons) bs.put(new JSONObject().put("id", b[0]).put("label", b[1]).put("main", "main".equals(b[2])));
            c.put("buttons", bs);
            String js = JS_HELPER + "window.__gfUpd.ready()?(window.__gfUpd.open(" + c + "),true):false";
            web.evaluateJavascript(js, ok -> { if (!"true".equals(ok)) native_(id, title, text, buttons, cancel); });
        } catch (Exception e) {
            native_(id, title, text, buttons, cancel);
        }
    }

    private AlertDialog nativeDialog;

    private void native_(String id, String title, String text, String[][] buttons, String cancel) {
        if (activity.isFinishing()) return;
        if (nativeDialog != null) nativeDialog.dismiss();
        AlertDialog.Builder b = new AlertDialog.Builder(activity).setTitle(title).setMessage(text).setCancelable(cancel != null);
        if (cancel != null) b.setOnCancelListener(d -> action(cancel));
        for (String[] bt : buttons) {
            if ("main".equals(bt[2])) b.setPositiveButton(bt[1], (d, w) -> action(bt[0]));
            else b.setNegativeButton(bt[1], (d, w) -> action(bt[0]));
        }
        nativeDialog = b.show();
    }

    private void closeDialog() {
        web.evaluateJavascript("window.__gfUpd&&window.__gfUpd.close()", null);
        if (nativeDialog != null) { nativeDialog.dismiss(); nativeDialog = null; }
    }

    private void action(String id) {
        switch (id) {
            case "update": download(); break;
            case "later": case "close": closeDialog(); busy = false; pendingApk = null; break;
            case "exit": activity.finish(); break;
            case "permission":
                activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName())));
                break;
            default: break;
        }
    }

    private final class Bridge {
        private final java.util.Set<String> allowed = new java.util.HashSet<>(
            java.util.Arrays.asList("update", "later", "close", "exit", "permission"));

        @JavascriptInterface
        public void action(String id) {
            if (id == null || !allowed.contains(id)) return;
            main.post(() -> {
                String url = web.getUrl();
                if (url == null || !url.startsWith("https://gestor-financeiro.edukrause.workers.dev/")) return;
                Updater.this.action(id);
            });
        }
    }

    // ---------- download e instalação ----------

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

    private void download() {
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
        showProgress(-1);

        main.post(new Runnable() {
            int last = -2;
            @Override public void run() {
                try (Cursor c = dm.query(new DownloadManager.Query().setFilterById(id))) {
                    if (c == null || !c.moveToFirst()) { fail("O download foi cancelado."); return; }
                    int status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                    long done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                    long total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                    int pct = total > 0 ? (int) (done * 100 / total) : -1;
                    if (pct != last) { last = pct; showProgress(pct); }
                    if (status == DownloadManager.STATUS_SUCCESSFUL) { closeDialog(); busy = false; install(apk); return; }
                    if (status == DownloadManager.STATUS_FAILED) { fail("Não foi possível baixar a atualização."); return; }
                }
                main.postDelayed(this, 400);
            }
        });
    }

    private void fail(String message) {
        busy = false;
        lastCheck = 0;
        showError(message);
    }

    private boolean canInstall() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O || activity.getPackageManager().canRequestPackageInstalls();
    }

    private void install(File apk) {
        if (!canInstall()) { pendingApk = apk; askPermission(); return; }
        Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".updates", apk);
        Intent intent = new Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        activity.startActivity(intent);
    }
}
