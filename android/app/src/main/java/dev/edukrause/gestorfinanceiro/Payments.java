package dev.edukrause.gestorfinanceiro;

import android.Manifest;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** Mostra os pagamentos detectados, um por vez, para o usuário lançar ou ignorar. */
final class Payments implements SharedPreferences.OnSharedPreferenceChangeListener {
    private static final String BRIDGE = "GFPayments";
    private static final long ASK_AGAIN_MS = 3L * 24 * 60 * 60 * 1000;

    private final Activity activity;
    private final WebView web;
    private final Handler main = new Handler(Looper.getMainLooper());
    private String showing;      // id do pagamento na janela
    private boolean saving, prompting, resumed;
    private long resumedAt;
    private String note;         // aviso exibido acima do pagamento (ex.: erro ao lançar)

    Payments(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        web.addJavascriptInterface(new Bridge(), BRIDGE);
    }

    boolean enabled() { return PaymentListener.hasAccess(activity); }

    /** Comprovante compartilhado com o app: lê, guarda na fila e abre a janela de lançamento. */
    void handleShare(android.content.Intent intent) {
        if (!ReceiptReader.isShare(intent)) return;
        android.widget.Toast.makeText(activity, "Lendo comprovante…", android.widget.Toast.LENGTH_SHORT).show();
        android.content.Context app = activity.getApplicationContext();
        new Thread(() -> {
            String msg = null;
            try {
                ReceiptParser.Result r = ReceiptParser.parse(ReceiptReader.read(app, intent));
                if (r != null) ReceiptParser.orient(r, owners(app));
                JSONObject extra = new JSONObject();
                if (r != null) extra.put("to", r.to == null ? "" : r.to).put("from", r.from == null ? "" : r.from).put("memo", r.memo == null ? "" : r.memo);
                if (r == null) msg = "Não encontrei o valor nesse comprovante.";
                else if (PaymentStore.add(app, new PaymentParser.Result(r.kind, r.cents, r.name), "receipt", "Comprovante",
                        System.currentTimeMillis(), r.date, "", extra) == null) msg = "Esse pagamento já estava na fila.";
            } catch (Throwable e) {
                msg = "Não consegui ler esse comprovante.";
            }
            String m = msg;
            main.post(() -> {
                if (m != null) android.widget.Toast.makeText(activity, m, android.widget.Toast.LENGTH_LONG).show();
                if (resumed) { main.removeCallbacks(next); main.postDelayed(next, 300); }
            });
        }).start();
    }

    /** Se a leitura está permitida mas desligada (comum depois de atualizar o app), pede para religar. */
    private void rebind() {
        if (!enabled() || !PaymentSources.anyOn(activity)) return;
        try {
            android.service.notification.NotificationListenerService.requestRebind(new ComponentName(activity, PaymentListener.class));
        } catch (Exception ignored) { }
    }

    /** Religa a leitura e busca o que ficou na barra de notificações. */
    private void catchUp() {
        PaymentListener.ensureComponent(activity);
        PaymentListener l = PaymentListener.running;
        if (l != null && PaymentSources.anyOn(activity)) { l.scan(); return; }
        rebind();
        main.removeCallbacks(kick);
        main.postDelayed(kick, 3000);
    }

    boolean batteryOk() {
        android.os.PowerManager pm = (android.os.PowerManager) activity.getSystemService(android.content.Context.POWER_SERVICE);
        return pm == null || pm.isIgnoringBatteryOptimizations(activity.getPackageName());
    }

    @android.annotation.SuppressLint("BatteryLife")
    private void askBattery() {
        try {
            activity.startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                android.net.Uri.parse("package:" + activity.getPackageName())));
        } catch (Exception e) {
            try { activity.startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } catch (Exception ignored) { }
        }
    }

    String sources() {
        try {
            return new JSONObject().put("access", enabled()).put("lost", PaymentListener.lostAccess(activity)).put("sources", PaymentSources.read(activity)).toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    /** Liga/desliga uma chave. Ligar sem acesso às notificações abre a tela do Android para permitir. */
    private void setSource(String id, String kind, boolean on) {
        if (!PaymentSources.set(activity, id, kind, on)) return;
        if (PaymentSources.anyOn(activity)) {
            if (!enabled()) { enable(); return; }
            catchUp();
        } else {
            PaymentListener l = PaymentListener.running;
            if (l != null) l.stop();
        }
    }

    String status() {
        SharedPreferences p = PaymentStore.prefs(activity);
        try {
            return new JSONObject().put("enabled", enabled()).put("battery", batteryOk())
                .put("connectedAt", p.getLong("connectedAt", 0)).put("disconnectedAt", p.getLong("disconnectedAt", 0))
                .put("lastSeenAt", p.getLong("lastSeenAt", 0)).put("lastSeenApp", p.getString("lastSeenApp", ""))
                .put("running", PaymentListener.running != null)
                .put("lastPayAt", p.getLong("lastPayAt", 0)).put("lastPayApp", p.getString("lastPayApp", ""))
                .put("lastPayWhat", p.getString("lastPayWhat", "")).put("version", BuildConfig.VERSION_NAME).toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    /** Nomes do dono do celular, aprendidos nos comprovantes. */
    static List<String> owners(android.content.Context c) {
        List<String> out = new java.util.ArrayList<>();
        try {
            org.json.JSONArray a = new org.json.JSONArray(PaymentStore.prefs(c).getString("owners", "[]"));
            for (int i = 0; i < a.length(); i++) out.add(a.getString(i));
        } catch (Exception ignored) { }
        return out;
    }

    private void learnOwner(String name) {
        if (name == null || name.trim().length() < 3 || name.length() > 80) return;
        List<String> list = owners(activity);
        if (ReceiptParser.isOwner(name, list)) return;
        list.add(0, name.trim());
        while (list.size() > 5) list.remove(list.size() - 1);
        PaymentStore.prefs(activity).edit().putString("owners", new org.json.JSONArray(list).toString()).apply();
    }

    void onResume() {
        resumed = true;
        resumedAt = System.currentTimeMillis();
        catchUp();
        web.evaluateJavascript("window.gfPay&&window.gfPay.refresh&&window.gfPay.refresh()", null);
        PaymentStore.prefs(activity).registerOnSharedPreferenceChangeListener(this);
        main.removeCallbacks(next);
        main.postDelayed(next, 1200);
    }

    void onPause() {
        resumed = false;
        PaymentStore.prefs(activity).unregisterOnSharedPreferenceChangeListener(this);
        main.removeCallbacks(next);
        main.removeCallbacks(kick);
    }

    /** Página do sistema terminou de carregar (inclusive depois de lançar). */
    void onPageLoaded() {
        String u = web.getUrl();
        pageUrl = u == null ? "" : u;
        showing = null;
        if (resumed) { main.removeCallbacks(next); main.postDelayed(next, 800); }
    }

    @Override
    public void onSharedPreferenceChanged(SharedPreferences p, String key) {
        if (PaymentStore.KEY.equals(key) && showing == null && resumed) { main.removeCallbacks(next); main.postDelayed(next, 500); }
    }

    private final Runnable kick = this::kickIfOpen;

    private void kickIfOpen() { if (resumed) PaymentListener.kick(activity); }

    private final Runnable next = this::showNext;

    private void showNext() {
        if (!resumed || activity.isFinishing() || saving || prompting) return;
        String url = web.getUrl();
        if (url == null || !url.startsWith(MainActivity.START_URL)) return;
        WebDialog.busy(web, BRIDGE, busy -> {
            if (busy) { main.postDelayed(next, 2000); return; }
            List<PaymentStore.Item> items = PaymentStore.all(activity);
            if (items.isEmpty()) {
                if (showing != null) { WebDialog.close(web, BRIDGE); showing = null; }
                if (!PaymentSources.anyOn(activity)) return;
                if (!enabled()) maybeAskToEnable();
                else if (PaymentListener.running == null) {
                    // Dá tempo de o Android religar antes de avisar que parou.
                    if (System.currentTimeMillis() - resumedAt < 25000) main.postDelayed(next, 3000);
                    else maybeAskRestart();
                }
                else if (!batteryOk()) maybeAskBattery();
                return;
            }
            show(items.get(0), items.size());
        });
    }

    /** Usa a janela do sistema (com categoria e padrões); se o site ainda não tiver, usa a janela simples. */
    private void show(PaymentStore.Item p, int count) {
        try {
            JSONObject item = new JSONObject().put("id", p.id).put("kind", p.kind).put("cents", p.cents)
                .put("description", p.description).put("date", p.date).put("app", p.app).put("at", p.at)
                .put("note", p.note).put("unsure", p.unsure)
                .put("to", p.to).put("from", p.from).put("memo", p.memo)
                .put("toIsOwner", !p.to.isEmpty() && ReceiptParser.isOwner(p.to, owners(activity)))
                .put("fromIsOwner", !p.from.isEmpty() && ReceiptParser.isOwner(p.from, owners(activity)));
            showing = p.id;
            web.evaluateJavascript("window.gfPay?window.gfPay.show(" + item + "," + count + "):false", r -> {
                if ("true".equals(r)) return;
                if ("\"busy\"".equals(r)) { showing = null; main.postDelayed(next, 2000); return; }
                showSimple(p, count);
            });
        } catch (Exception e) {
            showSimple(p, count);
        }
    }

    private void showSimple(PaymentStore.Item p, int count) {
        boolean income = "income".equals(p.kind);
        String when = new SimpleDateFormat("dd/MM 'às' HH:mm", new Locale("pt", "BR")).format(new Date(p.at));
        StringBuilder text = new StringBuilder();
        if (note != null) text.append(note).append("\n\n");
        text.append(income ? "Entrada de " : "Saída de ").append(PaymentListener.money(p.cents)).append("\n")
            .append(when).append(p.app.isEmpty() ? "" : " · " + p.app);
        if (count > 1) text.append("\n\n").append(count - 1).append(count == 2 ? " outro aguardando" : " outros aguardando");
        showing = p.id;
        WebDialog.show(web, BRIDGE, "pay-" + p.id, income ? "Recebimento detectado" : "Pagamento detectado", text.toString(), null,
            new String[]{"Descrição", p.description},
            new String[][]{{"ignore", "Ignorar", ""}, {"save", "Lançar", "main"}}, "later", null);
    }

    // ---------- ativar a leitura das notificações ----------

    private void maybeAskToEnable() {
        SharedPreferences prefs = PaymentStore.prefs(activity);
        // Perdeu a permissão nesta versão: avisa uma vez, na hora, em vez de esperar os 3 dias.
        if (PaymentListener.lostAccess(activity) && prefs.getInt("lostAskedVersion", 0) != BuildConfig.VERSION_CODE) {
            prefs.edit().putInt("lostAskedVersion", BuildConfig.VERSION_CODE).apply();
            prompting = true;
            WebDialog.show(web, BRIDGE, "enable", "Ative a leitura dos avisos",
                "O Android desligou a permissão de ler as notificações. Suas escolhas e origens continuam salvas.\n\n"
                + "Na próxima tela, é só ativar o Gestor Financeiro.", null, null,
                new String[][]{{"notnow", "Agora não", ""}, {"enable", "Ativar", "main"}}, "notnow", ok -> { if (!ok) prompting = false; });
            return;
        }
        if (System.currentTimeMillis() - prefs.getLong("askedAt", 0) < ASK_AGAIN_MS) return;
        prompting = true;
        String text = "O app pode ler os avisos do seu banco e da carteira digital (Pix, compras no cartão e pagamentos por aproximação) "
            + "e sugerir o lançamento. Nada é lançado sem você confirmar.\n\n"
            + "Na próxima tela, ative o Gestor Financeiro.\n"
            + "Se o Android disser que a configuração é restrita: abra Configurações > Apps > Gestor Financeiro, "
            + "toque em ⋮ (canto de cima) > Permitir configurações restritas, e tente de novo.";
        WebDialog.show(web, BRIDGE, "enable", "Lançar pagamentos automaticamente?", text, null, null,
            new String[][]{{"notnow", "Agora não", ""}, {"enable", "Ativar", "main"}}, "notnow", ok -> { if (!ok) prompting = false; });
    }

    private void maybeAskRestart() {
        SharedPreferences prefs = PaymentStore.prefs(activity);
        if (System.currentTimeMillis() - prefs.getLong("restartAskedAt", 0) < 6L * 60 * 60 * 1000) return;
        prompting = true;
        WebDialog.show(web, BRIDGE, "restart", "A leitura dos avisos parou",
            "O Android desligou a leitura das notificações, então os pagamentos não estão chegando aqui.\n\n"
            + "Na próxima tela, desative e ative de novo o Gestor Financeiro.", null, null,
            new String[][]{{"restart-no", "Agora não", ""}, {"restart", "Religar", "main"}}, "restart-no", ok -> { if (!ok) prompting = false; });
    }

    private void maybeAskBattery() {
        SharedPreferences prefs = PaymentStore.prefs(activity);
        if (System.currentTimeMillis() - prefs.getLong("batteryAskedAt", 0) < ASK_AGAIN_MS) return;
        prompting = true;
        WebDialog.show(web, BRIDGE, "battery", "Manter a leitura ligada",
            "Para o Android não desligar a leitura dos avisos do banco com o app fechado, permita que o Gestor Financeiro "
            + "funcione sem restrição de bateria.\n\nEm celulares Xiaomi, Redmi e POCO, também ative \"Início automático\" "
            + "em Configurações > Apps > Gestor Financeiro.", null, null,
            new String[][]{{"battery-no", "Agora não", ""}, {"battery", "Permitir", "main"}}, "battery-no", ok -> { if (!ok) prompting = false; });
    }

    private void enable() {
        PaymentStore.prefs(activity).edit().putLong("askedAt", System.currentTimeMillis()).apply();
        prompting = false;
        WebDialog.close(web, BRIDGE);
        if (Build.VERSION.SDK_INT >= 33
            && activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            activity.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 41);
        }
        try { activity.startActivity(PaymentListener.accessSettings(activity)); }
        catch (Exception e) { activity.startActivity(new Intent(Settings.ACTION_SETTINGS)); }
    }

    // ---------- ações ----------

    private void finished(String id, boolean saved) {
        note = null;
        PaymentStore.remove(activity, id);
        showing = null;
        if (saved) main.postDelayed(web::reload, 300); // atualiza saldo e listas; o próximo aparece depois
        else main.postDelayed(next, 450);
    }

    private void action(String id, String value) {
        switch (id) {
            case "enable": enable(); break;
            case "battery":
            case "battery-no":
                PaymentStore.prefs(activity).edit().putLong("batteryAskedAt", System.currentTimeMillis()).apply();
                prompting = false;
                WebDialog.close(web, BRIDGE);
                if ("battery".equals(id)) askBattery();
                break;
            case "restart":
            case "restart-no":
                PaymentStore.prefs(activity).edit().putLong("restartAskedAt", System.currentTimeMillis()).apply();
                prompting = false;
                WebDialog.close(web, BRIDGE);
                if ("restart".equals(id)) enable();
                break;
            case "notnow":
                PaymentStore.prefs(activity).edit().putLong("askedAt", System.currentTimeMillis()).apply();
                prompting = false;
                WebDialog.close(web, BRIDGE);
                break;
            case "later":
                note = null;
                WebDialog.close(web, BRIDGE);
                showing = null;
                resumed = false; // volta a perguntar na próxima vez que o app abrir
                break;
            case "ignore":
                if (showing == null) return;
                note = null;
                PaymentStore.remove(activity, showing);
                WebDialog.close(web, BRIDGE);
                showing = null;
                main.postDelayed(next, 450);
                break;
            case "save": save(value); break;
            default: break;
        }
    }

    private void save(String value) {
        if (showing == null || saving) return;
        PaymentStore.Item p = null;
        for (PaymentStore.Item i : PaymentStore.all(activity)) if (i.id.equals(showing)) p = i;
        if (p == null) { showing = null; WebDialog.close(web, BRIDGE); return; }
        String description = value == null ? "" : value.trim().replaceAll("\\s+", " ");
        if (description.isEmpty()) description = p.description;
        if (description.length() > 120) description = description.substring(0, 120);
        try {
            JSONObject body = new JSONObject().put("kind", p.kind).put("description", description).put("date", p.date)
                .put("amount", p.cents / 100.0).put("fixed", false).put("category", "").put("source", "cash");
            saving = true;
            String js = "fetch('/api/transactions',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:"
                + JSONObject.quote(body.toString()) + "}).then(function(r){return r.json().catch(function(){return {}}).then(function(j){"
                + BRIDGE + ".result(" + JSONObject.quote(p.id) + ",r.status,j&&j.error||'')})})"
                + ".catch(function(){" + BRIDGE + ".result(" + JSONObject.quote(p.id) + ",0,'')})";
            web.evaluateJavascript(js, null);
        } catch (Exception e) {
            saving = false;
        }
    }

    private void result(String id, int status, String error) {
        saving = false;
        if (status == 201 || status == 200) {
            note = null;
            PaymentStore.remove(activity, id);
            WebDialog.close(web, BRIDGE);
            showing = null;
            main.postDelayed(web::reload, 300); // atualiza saldo e listas; o próximo pagamento aparece depois
            return;
        }
        note = status == 401 ? "Entre no sistema e tente de novo."
            : status == 0 ? "Sem conexão. Tente de novo."
            : (error.isEmpty() ? "Não foi possível lançar." : error);
        if (status == 401) { WebDialog.close(web, BRIDGE); showing = null; return; }
        showing = null;
        showNext();
    }

    private volatile String pageUrl = "";

    private final class Bridge {
        private boolean fromSiteNow() { return pageUrl.startsWith(MainActivity.START_URL); }

        private boolean fromSite() {
            String url = web.getUrl();
            return url != null && url.startsWith(MainActivity.START_URL);
        }

        @JavascriptInterface
        public void action(String id, String value) {
            if (id == null || value != null && value.length() > 500) return;
            main.post(() -> { if (fromSite()) Payments.this.action(id, value); });
        }

        @JavascriptInterface
        public String rules() { return fromSiteNow() ? PaymentRules.raw(activity) : "[]"; }

        @JavascriptInterface
        public boolean setRules(String json) { return fromSiteNow() && PaymentRules.save(activity, json); }

        @JavascriptInterface
        public String missed() { return fromSiteNow() ? PaymentStore.missed(activity) : "[]"; }

        @JavascriptInterface
        public boolean launchMissed(int index) { return fromSiteNow() && PaymentStore.launchMissed(activity, index); }

        @JavascriptInterface
        public void clearMissed() { if (fromSiteNow()) PaymentStore.clearMissed(activity); }

        @JavascriptInterface
        public String owners() { return fromSiteNow() ? new org.json.JSONArray(Payments.owners(activity)).toString() : "[]"; }

        @JavascriptInterface
        public boolean setOwners(String json) {
            if (!fromSiteNow() || json == null || json.length() > 2000) return false;
            try {
                org.json.JSONArray in = new org.json.JSONArray(json), out = new org.json.JSONArray();
                for (int i = 0; i < in.length() && out.length() < 5; i++) {
                    String n = in.getString(i).trim();
                    if (n.length() >= 3 && n.length() <= 80) out.put(n);
                }
                PaymentStore.prefs(activity).edit().putString("owners", out.toString()).apply();
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void learnOwner(String name) { main.post(() -> { if (fromSite()) Payments.this.learnOwner(name); }); }

        @JavascriptInterface
        public String sources() { return fromSiteNow() ? Payments.this.sources() : "{}"; }

        @JavascriptInterface
        public void setSource(String id, String kind, boolean on) {
            main.post(() -> { if (fromSite()) Payments.this.setSource(id, kind, on); });
        }

        @JavascriptInterface
        public String status() { return fromSiteNow() ? Payments.this.status() : "{}"; }

        @JavascriptInterface
        public void battery() { main.post(() -> { if (fromSite()) askBattery(); }); }

        @JavascriptInterface
        public boolean enabled() { return Payments.this.enabled(); }

        @JavascriptInterface
        public void enable() { main.post(() -> { if (fromSite()) Payments.this.enable(); }); }

        @JavascriptInterface
        public void done(String id) { main.post(() -> { if (fromSite()) Payments.this.finished(id, true); }); }

        @JavascriptInterface
        public void ignore(String id) { main.post(() -> { if (fromSite()) Payments.this.finished(id, false); }); }

        @JavascriptInterface
        public void later() { main.post(() -> { if (fromSite()) Payments.this.action("later", null); }); }

        @JavascriptInterface
        public void result(String id, int status, String error) {
            String msg = error == null ? "" : error.length() > 200 ? error.substring(0, 200) : error;
            main.post(() -> { if (fromSite()) Payments.this.result(id, status, msg); });
        }
    }
}
