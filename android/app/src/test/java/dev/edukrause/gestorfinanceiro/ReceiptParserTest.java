package dev.edukrause.gestorfinanceiro;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

import java.util.Arrays;

public class ReceiptParserTest {
    /** Nubank pagando cobrança Pix: há data de expiração e "Descrição do pagamento original". */
    @Test public void nubankCharge() {
        ReceiptParser.Result r = ReceiptParser.parse("Comprovante de\npagamento\n27 DEZ 2026 - 10:20:05\nValor R$ 19,08\nTipo de transferência Pix\nDestino\n"
            + "LOJA EXEMPLO TECNOLOGIA\nNome\nLTDA.\nInstituição BANCO X\nOrigem\nNome Fulano Teste\nInstituição NU PAGAMENTOS - IP\n"
            + "Informações adicionais\nExpiração 28/12/2026 10:16:59\nValor original R$ 19,08\nNome do devedor Fulano Teste\n"
            + "Descrição do pagamento original\nCompra na loja\nNu Pagamentos S.A.");
        ReceiptParser.orient(r, Arrays.asList("Fulano Teste"));
        assertEquals("expense", r.kind);
        assertEquals(1908, r.cents);
        assertEquals("LOJA EXEMPLO TECNOLOGIA", r.name);
        assertEquals("2026-12-27", r.date);
        assertEquals("Compra na loja", r.memo);
    }

    @Test public void dueDateOnNextLineIsNotPaymentDate() {
        assertEquals("2026-12-18", ReceiptParser.parse("Boleto pago\nValor R$ 10,00\nVencimento\n20/12/2026\nData do pagamento\n18/12/2026").date);
    }
}
