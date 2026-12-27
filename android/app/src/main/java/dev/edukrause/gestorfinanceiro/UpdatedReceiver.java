package dev.edukrause.gestorfinanceiro;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;

/** Logo depois de atualizar o app: religa a leitura dos avisos sem precisar abrir o app. */
public class UpdatedReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) return;
        Context c = context.getApplicationContext();
        PaymentListener.ensureComponent(c);
        if (!PaymentSources.anyOn(c)) return;
        if (PaymentListener.lostAccess(c)) { PaymentListener.notifyLost(c); return; }
        // Dá alguns segundos para o Android religar sozinho antes de forçar.
        PendingResult pending = goAsync();
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            try { PaymentListener.kick(c); } finally { if (pending != null) pending.finish(); }
        }, 4000);
    }
}
