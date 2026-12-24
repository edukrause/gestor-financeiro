package dev.edukrause.gestorfinanceiro;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Lê as notificações de bancos e carteiras digitais (Pix, compras no cartão, pagamento por aproximação)
 * e guarda os pagamentos encontrados para o usuário confirmar no app. Nada é enviado sem confirmação.
 */
public class PaymentListener extends NotificationListenerService {
    static final String CHANNEL = "payments";
    /** Apps de conversa e e-mail: mensagens com "R$" não são pagamentos. */
    private static final Set<String> SKIP = new HashSet<>(Arrays.asList(
        "com.whatsapp", "com.whatsapp.w4b", "org.telegram.messenger", "org.thoughtcrime.securesms", "com.instagram.android",
        "com.facebook.orca", "com.facebook.katana", "com.google.android.gm", "com.microsoft.office.outlook",
        "com.google.android.apps.messaging", "com.samsung.android.messaging", "com.android.mms", "com.discord",
        "com.twitter.android", "com.zhiliaoapp.musically", "com.google.android.youtube", "com.android.chrome"));

    /** Serviço ligado agora (para poder desligar quando todas as chaves forem desligadas). */
    static volatile PaymentListener running;
    private static final long SCAN_MAX_AGE_MS = 24L * 60 * 60 * 1000;

    @Override
    public void onListenerConnected() {
        running = this;
        PaymentStore.prefs(this).edit().putLong("connectedAt", System.currentTimeMillis()).apply();
        if (!PaymentSources.anyOn(this)) { stop(); return; }
        scan();
    }

    /** Lê os avisos que ainda estão na barra: recupera o que chegou enquanto a leitura estava parada. */
    void scan() {
        try {
            StatusBarNotification[] list = getActiveNotifications();
            if (list == null) return;
            Arrays.sort(list, (a, b) -> Long.compare(a.getPostTime(), b.getPostTime()));
            long oldest = System.currentTimeMillis() - SCAN_MAX_AGE_MS;
            for (StatusBarNotification sbn : list) if (sbn.getPostTime() >= oldest) handle(sbn);
        } catch (Exception ignored) {
            // A leitura pode cair no meio; a próxima abertura tenta de novo.
        }
    }

    /** Para de ler avisos até alguma chave ser ligada de novo. */
    void stop() {
        try { requestUnbind(); } catch (Exception ignored) { }
    }

    @Override
    public void onListenerDisconnected() {
        running = null;
        PaymentStore.prefs(this).edit().putLong("disconnectedAt", System.currentTimeMillis()).apply();
        if (!PaymentSources.anyOn(this)) return; // desligado de propósito pelas chaves
        // Pede ao Android para voltar a ligar a leitura (ele desliga, por exemplo, depois de atualizar o app).
        try { requestRebind(new android.content.ComponentName(this, PaymentListener.class)); } catch (Exception ignored) { }
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        String pkg = sbn == null ? null : sbn.getPackageName();
        if (pkg != null && !pkg.equals(getPackageName()) && !"android".equals(pkg))
            PaymentStore.prefs(this).edit().putLong("lastSeenAt", System.currentTimeMillis()).putString("lastSeenApp", appName(pkg)).apply();
        handle(sbn);
    }

    private void handle(StatusBarNotification sbn) {
        String pkg = null;
        try {
            pkg = sbn.getPackageName();
            if (pkg == null || pkg.equals(getPackageName()) || SKIP.contains(pkg)) return;
            Notification n = sbn.getNotification();
            if (n == null || (n.flags & Notification.FLAG_ONGOING_EVENT) != 0) return;
            // Resumo de grupo repete os avisos do banco; na carteira ele pode ser o único aviso.
            if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0 && !PaymentParser.isWallet(pkg)) return;
            Bundle e = n.extras;
            if (e == null) return;
            String title = str(e.getCharSequence(Notification.EXTRA_TITLE));
            String text = str(e.getCharSequence(Notification.EXTRA_BIG_TEXT));
            String shortText = str(e.getCharSequence(Notification.EXTRA_TEXT));
            if (text.isEmpty()) text = shortText;
            PaymentParser.Result r = PaymentParser.parse(pkg, title, text);
            // O texto expandido às vezes não traz o valor; o texto curto traz.
            if ((r == null || r.unsure) && !shortText.isEmpty() && !shortText.equals(text)) {
                PaymentParser.Result r2 = PaymentParser.parse(pkg, title, shortText);
                if (r2 != null && (r == null || !r2.unsure)) { r = r2; text = shortText; }
            }
            boolean money = PaymentParser.spaces(title + " " + text).contains("R$");
            if (r == null && !money) return;
            if (!PaymentSources.anyFrom(this, pkg) || r != null && !r.unsure && !PaymentSources.allowed(this, pkg, r.kind)) {
                outcome(pkg, sbn, "chave desligada");
                return;
            }
            if (!PaymentStore.markSeen(this, sbn.getKey() + "|" + sbn.getPostTime())) return;
            if (r == null) {
                addMissedSafe(pkg, title, text);
                outcome(pkg, sbn, "não reconhecido");
                return;
            }
            outcome(pkg, sbn, "reconhecido");
            final PaymentParser.Result found = r;
            long at = sbn.getPostTime() > 0 ? sbn.getPostTime() : System.currentTimeMillis();
            String date = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(at));
            String id = PaymentStore.add(this, r, pkg, appName(pkg), at, date, (title + "\n" + text).trim());
            if (id == null) return;
            org.json.JSONObject rule = PaymentRules.find(this, r.kind, r.description);
            if (rule == null || !rule.optBoolean("auto")) { notifyFound(this, r, null); return; }
            final Context ctx = getApplicationContext();
            new Thread(() -> {
                String desc = rule.optString("description", found.description);
                int code = PaymentRules.post(found.kind, desc, rule.optString("origin", found.description), rule.optString("category"), rule.optString("source"), date, found.cents);
                if (code == 201 || code == 200) { PaymentStore.remove(ctx, id); notifyFound(ctx, found, desc); }
                else notifyFound(ctx, found, null);
            }).start();
        } catch (Exception e) {
            // Uma notificação estranha nunca deve derrubar o serviço.
            outcome(pkg, sbn, "erro: " + e.getClass().getSimpleName());
        }
    }

    /** Guarda o que aconteceu com o último aviso com valor, para mostrar em "Lançamento automático". */
    private void outcome(String pkg, StatusBarNotification sbn, String what) {
        try {
            PaymentStore.prefs(this).edit().putLong("lastPayAt", sbn.getPostTime()).putString("lastPayApp", pkg == null ? "" : appName(pkg))
                .putString("lastPayWhat", what).apply();
        } catch (Exception ignored) { }
    }

    private void addMissedSafe(String pkg, String title, String text) {
        PaymentStore.addMissed(this, pkg, appName(pkg), title, text, System.currentTimeMillis());
    }

    private static String str(CharSequence s) { return s == null ? "" : s.toString().trim(); }

    private String appName(String pkg) {
        try {
            PackageManager pm = getPackageManager();
            return pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString();
        } catch (Exception e) {
            return "";
        }
    }

    static String money(long cents) {
        return "R$ " + String.format(new Locale("pt", "BR"), "%,.2f", cents / 100.0);
    }

    /** Avisa que há um pagamento para confirmar; tocar abre o app com a janela de confirmação. */
    private static void notifyFound(Context c, PaymentParser.Result r, String launched) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Pagamentos detectados", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("Avisa quando um pagamento ou recebimento pode ser lançado.");
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 1, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        String title = launched != null ? ("income".equals(r.kind) ? "Entrada lançada" : "Saída lançada")
            : "income".equals(r.kind) ? "Recebimento detectado" : "Pagamento detectado";
        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_stat).setColor(0xFF2563EB)
            .setContentTitle(title)
            .setContentText(launched != null ? money(r.cents) + " · " + launched
                : money(r.cents) + " · " + r.description + " — toque para lançar")
            .setContentIntent(pi).setAutoCancel(true);
        try { nm.notify(launched != null ? (int) (System.currentTimeMillis() % 100000) + 8000 : 7001, b.build()); } catch (SecurityException ignored) { }
    }
}
