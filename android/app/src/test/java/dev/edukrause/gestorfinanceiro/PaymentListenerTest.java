package dev.edukrause.gestorfinanceiro;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.app.Notification;
import android.content.Context;
import android.os.Process;
import android.service.notification.StatusBarNotification;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class PaymentListenerTest {
    static final String WALLET = "com.google.android.apps.walletnfcrel", GMS = "com.google.android.gms", BANK = "com.nu.production";
    PaymentListener l;
    Context c;

    @Before public void setUp() {
        l = Robolectric.buildService(PaymentListener.class).create().get();
        c = RuntimeEnvironment.getApplication();
        PaymentListener.running = null;
    }

    StatusBarNotification sbn(String pkg, int id, String title, String text, String big, int flags, long at) {
        Notification n = new Notification.Builder(c, "x").setContentTitle(title).setContentText(text).setSmallIcon(1).build();
        if (big != null) n.extras.putCharSequence(Notification.EXTRA_BIG_TEXT, big);
        n.flags |= flags;
        return new StatusBarNotification(pkg, pkg, id, null, 10, 0, 0, n, Process.myUserHandle(), at);
    }

    StatusBarNotification superviza(String pkg, int flags, long at) {
        return sbn(pkg, 1, "SUPERVIZA ATACADISTA", "R$ 98,85 com Nubank Mastercard Gold •••• 1234", null, flags, at);
    }

    void inShade(StatusBarNotification s) { Shadows.shadowOf(l).addActiveNotification(s); }

    void one() {
        assertEquals(1, PaymentStore.all(c).size());
        assertEquals("SUPERVIZA ATACADISTA", PaymentStore.all(c).get(0).description);
        assertEquals(9885, PaymentStore.all(c).get(0).cents);
        assertEquals("expense", PaymentStore.all(c).get(0).kind);
    }

    @Test public void live() { l.onNotificationPosted(superviza(WALLET, 0, System.currentTimeMillis())); one(); }
    @Test public void liveGms() { l.onNotificationPosted(superviza(GMS, 0, System.currentTimeMillis())); one(); }
    @Test public void walletSummary() { l.onNotificationPosted(superviza(GMS, Notification.FLAG_GROUP_SUMMARY, System.currentTimeMillis())); one(); }

    /** O caso relatado: o aviso chegou 26 min antes, com a leitura parada. */
    @Test public void recoversFromShadeOnce() {
        inShade(superviza(WALLET, 0, System.currentTimeMillis() - 26 * 60000));
        l.onListenerConnected();
        one();
        PaymentStore.remove(c, PaymentStore.all(c).get(0).id);
        c.getSharedPreferences("payments", 0).edit().putString("pending", "[]").commit();
        l.scan();
        assertEquals(0, PaymentStore.all(c).size());
    }

    @Test public void oldIgnored() {
        inShade(superviza(WALLET, 0, System.currentTimeMillis() - 25L * 3600000));
        l.onListenerConnected();
        assertEquals(0, PaymentStore.all(c).size());
    }

    @Test public void switchOffThenOn() {
        PaymentSources.set(c, "wallet", "expense", false);
        inShade(superviza(WALLET, 0, System.currentTimeMillis()));
        l.onListenerConnected();
        assertEquals(0, PaymentStore.all(c).size());
        assertEquals("chave desligada", PaymentStore.prefs(c).getString("lastPayWhat", ""));
        PaymentSources.set(c, "wallet", "expense", true);
        l.scan();
        one();
    }

    @Test public void bankAndWalletAreOne() {
        long now = System.currentTimeMillis();
        inShade(sbn(BANK, 2, "Compra no débito aprovada", "Compra de R$ 98,85 APROVADA em SUPERVIZA ATACADISTA", null, 0, now - 1000));
        inShade(superviza(WALLET, 0, now));
        l.onListenerConnected();
        one();
    }

    @Test public void bigTextWithoutAmount() {
        l.onNotificationPosted(sbn(WALLET, 1, "SUPERVIZA ATACADISTA", "R$ 98,85 com Nubank", "Toque para ver os detalhes", 0, System.currentTimeMillis()));
        one();
    }

    @Test public void chatIgnored() {
        l.onNotificationPosted(sbn("com.whatsapp", 1, "Ana", "Pix de R$ 50,00 enviado", null, 0, System.currentTimeMillis()));
        assertTrue(PaymentStore.all(c).isEmpty());
    }

    // ---------- depois de atualizar o app ----------
    void access(boolean on) {
        android.provider.Settings.Secure.putString(c.getContentResolver(), "enabled_notification_listeners",
            on ? "outro.app/.X:" + new android.content.ComponentName(c, PaymentListener.class).flattenToString() : "outro.app/.X");
    }
    void updated() {
        new UpdatedReceiver().onReceive(c, new android.content.Intent(android.content.Intent.ACTION_MY_PACKAGE_REPLACED));
        Shadows.shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofSeconds(5));
    }
    int notices() {
        return Shadows.shadowOf((android.app.NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).size();
    }
    int component() {
        return c.getPackageManager().getComponentEnabledSetting(new android.content.ComponentName(c, PaymentListener.class));
    }

    @Test public void updateKeepsAccessAndRestartsReading() {
        access(true);
        updated();
        assertEquals(android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED, component()); // desligou e ligou
        assertEquals(0, notices());
    }

    @Test public void updateLostAccessKeepsChoicesAndWarns() {
        access(true);
        PaymentSources.set(c, "bank", "income", false);
        l.onListenerConnected();
        PaymentListener.running = null;
        access(false);
        updated();
        assertTrue(PaymentListener.lostAccess(c));
        assertEquals(1, notices());
        assertEquals(false, PaymentSources.allowed(c, BANK, "income"));
        assertEquals(true, PaymentSources.allowed(c, BANK, "expense"));
        access(true);
        assertEquals(false, PaymentListener.lostAccess(c));
    }

    @Test public void updateStaysQuietWhenNeverAllowedOrTurnedOff() {
        access(false);
        updated();
        assertEquals(0, notices());
        PaymentStore.prefs(c).edit().putBoolean("hadAccess", true).commit();
        for (String id : new String[]{"bank", "wallet"}) for (String k : new String[]{"income", "expense"}) PaymentSources.set(c, id, k, false);
        updated();
        assertEquals(0, notices());
    }

    @Test public void disabledComponentIsRestored() {
        c.getPackageManager().setComponentEnabledSetting(new android.content.ComponentName(c, PaymentListener.class),
            android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_DISABLED, android.content.pm.PackageManager.DONT_KILL_APP);
        PaymentListener.ensureComponent(c);
        assertEquals(android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED, component());
    }
}
