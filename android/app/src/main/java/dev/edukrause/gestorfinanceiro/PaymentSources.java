package dev.edukrause.gestorfinanceiro;

import android.content.Context;

import org.json.JSONObject;

/** Quais avisos o app lê: bancos (qualquer um) e carteira digital, cada um com entradas e saídas. */
final class PaymentSources {
    static final String KEY = "sources2";
    static final String[] IDS = {"bank", "wallet"};

    private PaymentSources() {}

    static String of(String pkg) {
        return PaymentParser.isWallet(pkg) ? "wallet" : "bank";
    }

    static JSONObject read(Context c) {
        JSONObject d = defaults();
        try {
            JSONObject s = new JSONObject(PaymentStore.prefs(c).getString(KEY, "{}"));
            for (String id : IDS) {
                JSONObject v = s.optJSONObject(id);
                if (v == null) continue;
                JSONObject t = d.getJSONObject(id);
                if (v.has("income")) t.put("income", v.optBoolean("income"));
                if (v.has("expense")) t.put("expense", v.optBoolean("expense"));
            }
        } catch (Exception ignored) { }
        return d;
    }

    private static JSONObject defaults() {
        try {
            return new JSONObject()
                .put("bank", new JSONObject().put("income", true).put("expense", true))
                .put("wallet", new JSONObject().put("income", true).put("expense", true));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    static boolean set(Context c, String id, String kind, boolean on) {
        if (!java.util.Arrays.asList(IDS).contains(id) || !("income".equals(kind) || "expense".equals(kind))) return false;
        try {
            JSONObject s = read(c);
            s.getJSONObject(id).put(kind, on);
            PaymentStore.prefs(c).edit().putString(KEY, s.toString()).apply();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    static boolean allowed(Context c, String pkg, String kind) {
        return read(c).optJSONObject(of(pkg)).optBoolean(kind);
    }

    static boolean anyFrom(Context c, String pkg) {
        JSONObject v = read(c).optJSONObject(of(pkg));
        return v.optBoolean("income") || v.optBoolean("expense");
    }

    static boolean anyOn(Context c) {
        JSONObject s = read(c);
        for (String id : IDS) { JSONObject v = s.optJSONObject(id); if (v.optBoolean("income") || v.optBoolean("expense")) return true; }
        return false;
    }
}
