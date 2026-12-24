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
        final String id, kind, description, date, app, note, to, from, memo;
        final long cents, at;
        final boolean unsure;
        Item(JSONObject o) {
            id = o.optString("id"); kind = o.optString("kind"); description = o.optString("description");
            date = o.optString("date"); app = o.optString("app"); cents = o.optLong("cents"); at = o.optLong("at");
            note = o.optString("note"); unsure = o.optBoolean("unsure");
            to = o.optString("to"); from = o.optString("from"); memo = o.optString("memo");
        }
    }

    private PaymentStore() {}

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    private static JSONArray read(Context c) {
        try { return new JSONArray(prefs(c).getString(KEY, "[]")); } catch (Exception e) { return new JSONArray(); }
    }

    /** Guarda o pagamento. Responde o id, ou null se ele já estava guardado (ex.: banco e carteira avisando a mesma compra). */
    static synchronized String add(Context c, PaymentParser.Result r, String pkg, String app, long at, String date) {
        return add(c, r, pkg, app, at, date, "");
    }

    /** note: texto original do aviso, mostrado na janela para conferir. */
    static synchronized String add(Context c, PaymentParser.Result r, String pkg, String app, long at, String date, String note) {
        return add(c, r, pkg, app, at, date, note, null);
    }

    static synchronized String add(Context c, PaymentParser.Result r, String pkg, String app, long at, String date, String note,
                                   JSONObject extra) {
        JSONArray list = read(c);
        try {
            for (int i = 0; i < list.length(); i++) {
                JSONObject o = list.getJSONObject(i);
                if (o.optString("kind").equals(r.kind) && o.optLong("cents") == r.cents && Math.abs(o.optLong("at") - at) < SAME_PAYMENT_MS) {
                    // A carteira digital traz o nome da loja; o banco costuma trazer só "compra aprovada".
                    if (PaymentParser.isWallet(pkg) && !PaymentParser.isWallet(o.optString("pkg"))) {
                        o.put("description", r.description).put("pkg", pkg);
                        save(c, list);
                    }
                    return null;
                }
            }
            String id = Long.toString(at, 36) + Integer.toString((int) (Math.random() * 1296), 36);
            JSONObject o = new JSONObject().put("id", id)
                .put("kind", r.kind).put("cents", r.cents).put("description", r.description)
                .put("date", date).put("app", app).put("pkg", pkg).put("at", at)
                .put("note", note == null ? "" : note.length() > 300 ? note.substring(0, 300) : note).put("unsure", r.unsure);
            if (extra != null) for (java.util.Iterator<String> k = extra.keys(); k.hasNext(); ) { String n = k.next(); o.put(n, extra.get(n)); }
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

    /** Marca um aviso como lido. Responde false se ele já tinha sido lido (a barra é relida ao religar). */
    static synchronized boolean markSeen(Context c, String key) {
        try {
            JSONArray list = new JSONArray(prefs(c).getString("seen", "[]"));
            for (int i = 0; i < list.length(); i++) if (key.equals(list.optString(i))) return false;
            list.put(key);
            while (list.length() > 200) list.remove(0);
            prefs(c).edit().putString("seen", list.toString()).apply();
        } catch (Exception ignored) { }
        return true;
    }

    // ---------- avisos com valor que não viraram sugestão ----------
    static final String MISSED = "missed";

    static synchronized void addMissed(Context c, String pkg, String app, String title, String text, long at) {
        try {
            JSONArray list = new JSONArray(prefs(c).getString(MISSED, "[]"));
            String t = (title + "\n" + text).trim();
            for (int i = 0; i < list.length(); i++) if (t.equals(list.getJSONObject(i).optString("text"))) return;
            list.put(new JSONObject().put("pkg", pkg).put("app", app).put("text", t.length() > 400 ? t.substring(0, 400) : t)
                .put("title", title).put("at", at));
            while (list.length() > 15) list.remove(0);
            prefs(c).edit().putString(MISSED, list.toString()).apply();
        } catch (Exception ignored) { }
    }

    static synchronized String missed(Context c) { return prefs(c).getString(MISSED, "[]"); }

    /** Transforma um aviso não reconhecido em sugestão de lançamento. */
    static synchronized boolean launchMissed(Context c, int index) {
        try {
            JSONArray list = new JSONArray(prefs(c).getString(MISSED, "[]"));
            JSONObject o = list.getJSONObject(index);
            String text = PaymentParser.spaces(o.optString("text"));
            java.util.regex.Matcher m = java.util.regex.Pattern
                .compile("R\\$\\s*(\\d{1,3}(?:\\.\\d{3})+,\\d{2}|\\d+,\\d{2}|\\d+)").matcher(text);
            if (!m.find()) return false;
            long cents = PaymentParser.toCents(m.group(1));
            if (cents <= 0) return false;
            String title = o.optString("title").trim();
            long at = o.optLong("at");
            String date = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(new java.util.Date(at));
            PaymentParser.Result r = new PaymentParser.Result("expense", cents, title.isEmpty() ? "Pagamento" : title, true);
            list.remove(index);
            prefs(c).edit().putString(MISSED, list.toString()).apply();
            return add(c, r, o.optString("pkg"), o.optString("app"), at, date, text) != null;
        } catch (Exception e) {
            return false;
        }
    }

    static synchronized void clearMissed(Context c) { prefs(c).edit().putString(MISSED, "[]").apply(); }

    private static void save(Context c, JSONArray list) { prefs(c).edit().putString(KEY, list.toString()).apply(); }
}
