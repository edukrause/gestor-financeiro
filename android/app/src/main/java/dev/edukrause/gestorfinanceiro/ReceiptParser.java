package dev.edukrause.gestorfinanceiro;

import java.util.Calendar;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Lê o texto de um comprovante (Pix, transferência, boleto) compartilhado com o app. */
final class ReceiptParser {
    static final class Result {
        String kind, name;
        final String date, to, from, memo;   // to: quem recebeu; from: quem pagou; memo: descrição do Pix
        final long cents;
        Result(String kind, long cents, String name, String date, String to, String from, String memo) {
            this.kind = kind; this.cents = cents; this.name = name; this.date = date; this.to = to; this.from = from; this.memo = memo;
        }
        @Override public String toString() {
            return kind + " " + cents + " \"" + name + "\" " + date + " para=" + to + " de=" + from + " desc=" + memo;
        }
    }

    private static final Pattern MEMO = Pattern.compile("^(descricao(?: d[eo] (?:pagamento(?: original)?|pix|transferencia))?|mensagem|motivo|informacao para o recebedor|observacao)\\b\\s*:?\\s*(.*)$");

    private static final Pattern AMOUNT = Pattern.compile("R\\$\\s*(\\d{1,3}(?:\\.\\d{3})+,\\d{2}|\\d+,\\d{2})");
    /** Começo do bloco de quem recebeu o dinheiro. */
    private static final Pattern TO = Pattern.compile(
        "^(destino|destinatario|para|recebedor|favorecido|beneficiario|quem recebeu|dados do recebedor|dados do destinatario|pago para|enviado para|transferido para)\\b\\s*:?\\s*(.*)$");
    /** Começo do bloco de quem pagou (usado quando o comprovante é de dinheiro recebido). */
    private static final Pattern FROM = Pattern.compile(
        "^(origem|pagador|remetente|quem pagou|dados do pagador|enviado por|de)\\b\\s*:?\\s*(.*)$");
    private static final Pattern LABEL_NAME = Pattern.compile("^(nome|razao social|nome do recebedor|nome do favorecido)\\b\\s*:?\\s*(.*)$");
    private static final Pattern NOT_NAME = Pattern.compile(
        "^(cpf|cnpj|instituicao|banco|agencia|conta|chave|tipo|valor|data|id|identificador|autenticacao|codigo|r\\$|\\*|\\d|ag\\b|cc\\b|pix\\b|nu pagamentos|ispb).*");
    private static final Pattern DATE_NUM = Pattern.compile("\\b(\\d{2})/(\\d{2})/(\\d{4})\\b");
    private static final Pattern DATE_TXT = Pattern.compile("\\b(\\d{1,2})\\s*(?:de\\s+)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\\.?\\s*(?:de\\s+)?(\\d{4})\\b");
    private static final String MONTHS = "janfevmarabrmaijunjulagosetoutnovdez";

    private ReceiptParser() {}

    static Result parse(String text) {
        if (text == null) return null;
        String[] raw = text.split("\\r?\\n");
        String[] lines = new String[raw.length], plain = new String[raw.length];
        for (int i = 0; i < raw.length; i++) {
            lines[i] = raw[i].trim().replaceAll("\\s+", " ");
            plain[i] = PaymentParser.plain(lines[i]);
        }
        String all = PaymentParser.plain(text);

        long cents = amount(lines, plain);
        if (cents <= 0) return null;

        boolean income = all.contains("pix recebido") || all.contains("voce recebeu") || all.contains("transferencia recebida")
            || all.contains("comprovante de recebimento");
        String to = block(lines, plain, TO), from = block(lines, plain, FROM);
        if (to == null && from == null) { if (income) from = block(lines, plain, LABEL_NAME); else to = block(lines, plain, LABEL_NAME); }
        String name = income ? from : to;
        if (name == null) name = all.contains("boleto") ? "Pagamento de boleto" : income ? "Pix recebido" : "Pix enviado";
        return new Result(income ? "income" : "expense", cents, name, date(plain), to, from, memo(lines, plain));
    }

    /** Lado do dono do celular: se ele recebeu, é entrada e a origem é quem pagou; se pagou, é saída. */
    static void orient(Result r, java.util.List<String> owners) {
        if (owners == null || owners.isEmpty()) return;
        if (r.to != null && r.from != null && isOwner(r.to, owners) && isOwner(r.from, owners)) return; // entre contas próprias
        if (r.to != null && isOwner(r.to, owners)) { r.kind = "income"; r.name = r.from != null ? r.from : "Pix recebido"; }
        else if (r.from != null && isOwner(r.from, owners)) { r.kind = "expense"; r.name = r.to != null ? r.to : "Pix enviado"; }
    }

    /** Compara nomes aceitando a forma curta ("Eduardo") e a completa, sem confundir parentes de mesmo sobrenome. */
    static boolean isOwner(String name, java.util.List<String> owners) {
        java.util.List<String> n = words(name);
        if (n.isEmpty()) return false;
        for (String owner : owners) {
            java.util.List<String> o = words(owner);
            if (o.isEmpty()) continue;
            if (n.equals(o)) return true;
            if (n.size() == 1) { if (n.get(0).equals(o.get(0))) return true; continue; }
            if (o.size() == 1) continue; // só o primeiro nome cadastrado: não vale para qualquer pessoa com esse nome
            if (n.get(0).equals(o.get(0)) && (n.containsAll(o) || o.containsAll(n))) return true;
        }
        return false;
    }

    private static java.util.List<String> words(String s) {
        java.util.List<String> out = new java.util.ArrayList<>();
        for (String w : PaymentParser.plain(s == null ? "" : s).replaceAll("[^a-z ]", " ").trim().split("\\s+")) if (w.length() >= 3) out.add(w);
        return out;
    }

    private static String memo(String[] lines, String[] plain) {
        for (int i = 0; i < lines.length; i++) {
            Matcher m = MEMO.matcher(plain[i]);
            if (!m.find()) continue;
            String v = cut(lines[i], plain[i].length() - m.group(2).length());
            if (v.isEmpty() && i + 1 < lines.length) v = lines[i + 1];
            String pv = PaymentParser.plain(v);
            if (v.isEmpty() || v.length() > 120 || pv.matches("^(data|hora|id|valor|tipo|identificador|codigo).*")) continue;
            return clean(v);
        }
        return null;
    }

    private static long amount(String[] lines, String[] plain) {
        for (int i = 0; i < lines.length; i++) {
            if (!plain[i].startsWith("valor") && !plain[i].contains("total")) continue;
            Matcher m = AMOUNT.matcher(lines[i]);
            if (m.find()) return PaymentParser.toCents(m.group(1));
            if (i + 1 < lines.length && (m = AMOUNT.matcher(lines[i + 1])).find()) return PaymentParser.toCents(m.group(1));
        }
        for (String l : lines) { Matcher m = AMOUNT.matcher(l); if (m.find()) return PaymentParser.toCents(m.group(1)); }
        return 0;
    }

    /** Nome que vem logo depois do título do bloco ("Destino", "Nome: FULANO", ou a primeira linha que parece nome). */
    private static String block(String[] lines, String[] plain, Pattern head) {
        for (int i = 0; i < lines.length; i++) {
            Matcher h = head.matcher(plain[i]);
            if (!h.find()) continue;
            String rest = cut(lines[i], plain[i].length() - h.group(2).length());
            if (head == LABEL_NAME) { if (looksLikeName(rest)) return clean(rest); continue; }
            if (looksLikeName(rest) && !LABEL_NAME.matcher(PaymentParser.plain(rest)).find()) return clean(rest);
            for (int j = i + 1; j < Math.min(lines.length, i + 6); j++) {
                Matcher n = LABEL_NAME.matcher(plain[j]);
                if (n.find()) {
                    String v = cut(lines[j], plain[j].length() - n.group(2).length());
                    if (looksLikeName(v)) return clean(v);
                    if (j + 1 < lines.length && looksLikeName(lines[j + 1])) return clean(lines[j + 1]);
                    continue;
                }
                if (FROM.matcher(plain[j]).find() || TO.matcher(plain[j]).find()) break;
                if (looksLikeName(lines[j])) return clean(lines[j]);
            }
        }
        return null;
    }

    private static String cut(String line, int from) { return from >= 0 && from <= line.length() ? line.substring(from).trim() : ""; }

    private static boolean looksLikeName(String s) {
        if (s == null) return false;
        String p = PaymentParser.plain(s.trim());
        if (p.length() < 3 || p.length() > 80 || NOT_NAME.matcher(p).matches()) return false;
        int letters = 0;
        for (char c : p.toCharArray()) if (Character.isLetter(c)) letters++;
        return letters >= 3 && letters >= p.replace(" ", "").length() * 0.6;
    }

    private static String clean(String s) { return s.replaceAll("^[:\\-–\\s]+|[:\\-–\\s]+$", "").replaceAll("\\s+", " "); }

    /** Datas que não são a do pagamento. */
    private static final Pattern OTHER_DATE = Pattern.compile("^(expiracao|expira|vencimento|vence|validade|valido|data d[eo] (?:vencimento|expiracao|validade)).*");

    /** Primeira data do comprovante, em número ou por extenso, sem contar expiração e vencimento. */
    private static String date(String[] plain) {
        boolean skip = false;
        for (String line : plain) {
            if (line.isEmpty()) continue;
            boolean other = OTHER_DATE.matcher(line).matches();
            Matcher n = DATE_NUM.matcher(line), t = DATE_TXT.matcher(line);
            boolean num = n.find(), txt = t.find();
            if (!num && !txt) { skip = other; continue; } // o rótulo pode estar na linha de cima
            if (other || skip) { skip = false; continue; }
            if (num) return valid(n.group(3), n.group(2), n.group(1));
            return valid(t.group(3), String.valueOf(MONTHS.indexOf(t.group(2)) / 3 + 1), t.group(1));
        }
        return today();
    }

    private static String valid(String y, String mo, String d) {
        try {
            int yy = Integer.parseInt(y), mm = Integer.parseInt(mo), dd = Integer.parseInt(d);
            Calendar c = Calendar.getInstance();
            c.setLenient(false);
            c.set(yy, mm - 1, dd);
            c.getTime();
            if (yy < 2000 || yy > 2100) return today();
            return String.format(Locale.US, "%04d-%02d-%02d", yy, mm, dd);
        } catch (Exception e) {
            return today();
        }
    }

    private static String today() { return new java.text.SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new java.util.Date()); }
}
