package dev.edukrause.gestorfinanceiro;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** Pagamentos detectados que ainda esperam confirmação. Ficam só no aparelho. */
final class PaymentStore {
    static final String PREFS = "payments";
    static final String KEY = "pending";
    private static final long SAME_PAYMENT_MS = 5 * 60 * 1000L;
    private static final int MAX = 30;

    static final class Item {
        final String id, kind, description, date, app;
        final long cents, at;
        Item(JSONObject o) {
            id = o.optString("id"); kind = o.optString("kind"); description = o.optString("description");
            date = o.optString("date"); app = o.optString("app"); cents = o.optLong("cents"); at = o.optLong("at");
        }
    }

    private PaymentStore() {}

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    private static JSONArray read(Context c) {
        try { return new JSONArray(prefs(c).getString(KEY, "[]")); } catch (Exception e) { return new JSONArray(); }
    }

    /** Guarda o pagamento. Responde o id, ou null se ele já estava guardado (ex.: banco e carteira avisando a mesma compra). */
    static synchronized String add(Context c, PaymentParser.Result r, String pkg, String app, long at, String date) {
        JSONArray list = read(c);
        try {
            for (int i = 0; i < list.length(); i++) {
                JSONObject o = list.getJSONObject(i);
                if (o.optString("kind").equals(r.kind) && o.optLong("cents") == r.cents && Math.abs(o.optLong("at") - at) < SAME_PAYMENT_MS) {
                    // A carteira digital traz o nome da loja; o banco costuma trazer só "compra aprovada".
                    if (PaymentParser.WALLET.equals(pkg) && !PaymentParser.WALLET.equals(o.optString("pkg"))) {
                        o.put("description", r.description).put("pkg", pkg);
                        save(c, list);
                    }
                    return null;
                }
            }
            String id = Long.toString(at, 36) + Integer.toString((int) (Math.random() * 1296), 36);
            JSONObject o = new JSONObject().put("id", id)
                .put("kind", r.kind).put("cents", r.cents).put("description", r.description)
                .put("date", date).put("app", app).put("pkg", pkg).put("at", at);
            list.put(o);
            while (list.length() > MAX) list.remove(0);
            save(c, list);
            return id;
        } catch (Exception e) {
            return null;
        }
    }

    static synchronized List<Item> all(Context c) {
        JSONArray list = read(c);
        List<Item> out = new ArrayList<>();
        for (int i = 0; i < list.length(); i++) {
            JSONObject o = list.optJSONObject(i);
            if (o != null && !o.optBoolean("done")) out.add(new Item(o));
        }
        return out;
    }

    /** Tira da fila. Fica guardado mais alguns minutos só para não repetir o mesmo pagamento avisado por outro app. */
    static synchronized void remove(Context c, String id) {
        JSONArray list = read(c), keep = new JSONArray();
        long old = System.currentTimeMillis() - 2 * SAME_PAYMENT_MS;
        for (int i = 0; i < list.length(); i++) {
            JSONObject o = list.optJSONObject(i);
            if (o == null) continue;
            try { if (o.optString("id").equals(id)) o.put("done", true); } catch (Exception ignored) { }
            if (o.optBoolean("done") && o.optLong("at") < old) continue;
            keep.put(o);
        }
        save(c, keep);
    }

    private static void save(Context c, JSONArray list) { prefs(c).edit().putString(KEY, list.toString()).apply(); }
}
