package dev.edukrause.gestorfinanceiro;

import android.content.Context;
import android.webkit.CookieManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Padrões de lançamento ("quando vier DANIELE BIANCHINI, lançar como ..."). Guardados no aparelho. */
final class PaymentRules {
    static final String KEY = "rules";

    private PaymentRules() {}

    static String raw(Context c) { return PaymentStore.prefs(c).getString(KEY, "[]"); }

    static boolean save(Context c, String json) {
        try {
            if (json == null || json.length() > 200_000) return false;
            JSONArray a = new JSONArray(json);
            if (a.length() > 500) return false;
            PaymentStore.prefs(c).edit().putString(KEY, a.toString()).apply();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static String norm(String s) { return PaymentParser.plain(s == null ? "" : s).replaceAll("\\s+", " ").trim(); }

    /** O padrão mais específico (nome mais longo) que combina com o pagamento. */
    static JSONObject find(Context c, String kind, String name) {
        JSONObject best = null;
        String text = norm(name);
        try {
            JSONArray a = new JSONArray(raw(c));
            for (int i = 0; i < a.length(); i++) {
                JSONObject r = a.optJSONObject(i);
                if (r == null) continue;
                String m = norm(r.optString("match"));
                String k = r.optString("kind");
                if (m.isEmpty() || !text.contains(m) || !("any".equals(k) || kind.equals(k))) continue;
                if (best == null || m.length() > norm(best.optString("match")).length()) best = r;
            }
        } catch (Exception ignored) { }
        return best;
    }

    /** Lança direto no sistema usando o login do app. Responde o código HTTP (0 = sem conexão). */
    static int post(String kind, String description, String origin, String category, String source, String date, long cents) {
        try {
            String cookie = CookieManager.getInstance().getCookie(MainActivity.START_URL);
            if (cookie == null || cookie.isEmpty()) return 401;
            JSONObject body = new JSONObject().put("kind", kind).put("description", description).put("origin", origin).put("date", date)
                .put("amount", cents / 100.0).put("fixed", false).put("category", category)
                .put("source", "meal_allowance".equals(source) ? "meal_allowance" : "cash");
            HttpURLConnection h = (HttpURLConnection) new URL(MainActivity.START_URL + "api/transactions").openConnection();
            h.setConnectTimeout(15000);
            h.setReadTimeout(15000);
            h.setRequestMethod("POST");
            h.setDoOutput(true);
            h.setRequestProperty("Content-Type", "application/json");
            h.setRequestProperty("Origin", MainActivity.START_URL.substring(0, MainActivity.START_URL.length() - 1));
            h.setRequestProperty("Cookie", cookie);
            try (OutputStream o = h.getOutputStream()) { o.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            int code = h.getResponseCode();
            h.disconnect();
            return code;
        } catch (Exception e) {
            return 0;
        }
    }
}
