package dev.edukrause.gestorfinanceiro;

import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Reconhece pagamentos e recebimentos no texto das notificações de bancos e carteiras digitais. */
final class PaymentParser {
    static final class Result {
        final String kind;        // "income" ou "expense"
        final long cents;
        final String description;
        final boolean unsure;     // tem valor, mas o texto não deixa claro que é pagamento
        Result(String kind, long cents, String description) { this(kind, cents, description, false); }
        Result(String kind, long cents, String description, boolean unsure) {
            this.kind = kind; this.cents = cents; this.description = description; this.unsure = unsure;
        }
        @Override public String toString() { return kind + " " + cents + " \"" + description + "\""; }
    }

    static final String WALLET = "com.google.android.apps.walletnfcrel";
    /** O aviso de pagamento por aproximação pode vir do app Carteira ou dos Serviços do Google Play. */
    static boolean isWallet(String pkg) { return WALLET.equals(pkg) || "com.google.android.gms".equals(pkg); }

    private static final Pattern AMOUNT = Pattern.compile("R\\$\\s*(\\d{1,3}(?:\\.\\d{3})+,\\d{2}|\\d+,\\d{2}|\\d+(?:\\.\\d{1,2})?)");
    private static final String[] IGNORE = {
        "fatura", "vencimento", "vence ", "vence.", "codigo", "token", "senha", "agendad", "promoc", "oferta", "emprestimo",
        "pre-aprovad", "preaprovad", "boleto disponivel",
        "lembrete", "nao autorizada", "negada", "recusada", "cancelad", "estornar", "solicitacao", "cobranca pendente", "voce tem um pix agendado",
    };
    /** Só descartam o aviso quando ele não fala de compra, pagamento ou recebimento. */
    private static final String[] SOFT_IGNORE = { "rendeu", "rendimento", "cashback", "seu saldo", "saldo disponivel", "saldo atual" };
    private static final Pattern BANK_HINT = Pattern.compile(
        "cartao|credito|debito|pix|conta corrente|transferencia|\\bted\\b|final \\d{4}|\u2022{2,}|\\*{2,}\\d{4}|mastercard|visa|elo\\b");
    private static final String[] INCOME = {
        "recebeu", "recebido", "recebida", "deposito", "entrada de", "credito em conta", "creditado", "salario", "estorno", "devolucao",
    };
    private static final String[] EXPENSE = {
        "compra", "pagamento", "pago ", "paga ", "pagou", "enviado", "enviada", "enviou", "debito", "saque", "aprovad", "transacao", "pix para",
    };
    private static final String STOP =
        "(?=\\s+(?:(?:foi|com|no valor|aprovad\\w*|realizad\\w*|utilizando|usando|cartao|cart\u00e3o|final|para|via|na sua|no seu|hoje|no d[e\u00e9]bito|no cr[e\u00e9]dito|na fun\u00e7\u00e3o)\\b|em \\d|\\u00e0s|as \\d)|[.,;!(]|\\s+-\\s|$)";
    private static final Pattern[] MERCHANT_EXPENSE = {
        Pattern.compile("(?i)\\b(?:em|at)\\s+(?!\\d)([^\\n]+?)" + STOP),
        Pattern.compile("(?i)\\bpara\\s+(?!o cart|a conta|sua conta|seu cart)([^\\n]+?)" + STOP),
    };
    private static final Pattern MERCHANT_INCOME = Pattern.compile("(?i)\\b(?:de|do|da)\\s+(?!R\\$)([^\\n]+?)" + STOP);

    private PaymentParser() {}

    static String plain(String s) {
        return Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
    }

    private static boolean has(String text, String[] words) {
        for (String w : words) if (text.contains(w)) return true;
        return false;
    }

    static Result parse(String pkg, String title, String text) {
        title = title == null ? "" : title.trim();
        text = text == null ? "" : text.trim();
        String all = spaces(title + "\n" + text);
        Matcher m = AMOUNT.matcher(all);
        if (!m.find()) return null;
        long cents = toCents(m.group(1));
        if (cents <= 0 || cents > 99_999_999_999L) return null;

        String p = plain(all);
        boolean wallet = isWallet(pkg);
        if (has(p, IGNORE)) return null;
        String kind;
        boolean unsure = false;
        if (has(p, INCOME) && !p.contains("pix enviado") && !p.contains("transferencia enviada")) kind = "income";
        else if (wallet || has(p, EXPENSE)) kind = "expense";
        else if (has(p, SOFT_IGNORE)) return null;
        else if (BANK_HINT.matcher(p).find()) { kind = "expense"; unsure = true; }
        else return null;
        // (acima) tem valor e cara de banco, mas o texto é diferente do esperado: sugere e o usuário confere

        String desc = null;
        if (wallet && !title.isEmpty() && !AMOUNT.matcher(title).find()) desc = title;
        if (desc == null) {
            String body = all.replace("\n", " ");
            if ("income".equals(kind)) desc = find(MERCHANT_INCOME, body);
            else for (Pattern pt : MERCHANT_EXPENSE) { desc = find(pt, body); if (desc != null) break; }
        }
        if (desc == null && unsure && !title.isEmpty() && !AMOUNT.matcher(title).find()) desc = title;
        if (desc == null) desc = fallback(p, kind);
        return new Result(kind, cents, desc, unsure);
    }

    private static String find(Pattern pt, String body) {
        Matcher m = pt.matcher(body);
        while (m.find()) {
            String d = clean(m.group(1));
            if (d != null) return d;
        }
        return null;
    }

    private static String clean(String d) {
        d = d.replaceAll("R\\$\\s*[\\d.,]+", "").replaceAll("\\s+", " ").trim();
        d = d.replaceAll("(?i)^(?:a|o|um|uma|sua|seu|conta|loja)\\s+", "").trim();
        String pd = plain(d);
        if (d.length() < 2 || pd.matches("(?:\\d+|voce|sua conta|seu cartao|cartao.*|conta.*|hoje|ontem|pix|credito|debito)")) return null;
        return d.length() > 60 ? d.substring(0, 60).trim() : d;
    }

    private static String fallback(String p, String kind) {
        if (p.contains("pix")) return "income".equals(kind) ? "Pix recebido" : "Pix enviado";
        if (p.contains("transferencia")) return "income".equals(kind) ? "Transferência recebida" : "Transferência enviada";
        if (p.contains("boleto")) return "Pagamento de boleto";
        if (p.contains("compra") || p.contains("cartao")) return "Compra no cartão";
        return "income".equals(kind) ? "Entrada" : "Pagamento";
    }

    /** Bancos usam espaços especiais ("R$ 10,00" com espaço fino); troca todos por espaço comum. */
    static String spaces(String s) { return s.replaceAll("[\\u00a0\\u2007\\u202f\\u2009\\u200a]", " ").replace("\u200b", ""); }

    static long toCents(String v) {
        String n = v.contains(",") ? v.replace(".", "").replace(',', '.') : v;
        try { return Math.round(Double.parseDouble(n) * 100); } catch (NumberFormatException e) { return -1; }
    }
}
