package dev.edukrause.gestorfinanceiro;

import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;

import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Tira o texto de um comprovante compartilhado (texto, imagem ou PDF). Leitura feita no próprio aparelho. */
final class ReceiptReader {
    private ReceiptReader() {}

    static boolean isShare(Intent i) {
        return i != null && Intent.ACTION_SEND.equals(i.getAction());
    }

    /** Roda fora da tela principal. Devolve o texto ou null. */
    static String read(Context c, Intent i) throws Exception {
        String type = i.getType() == null ? "" : i.getType();
        Uri uri = stream(i);
        if (uri == null) {
            CharSequence t = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
            String s = i.getStringExtra(Intent.EXTRA_SUBJECT);
            return (s == null ? "" : s + "\n") + (t == null ? "" : t);
        }
        TextRecognizer ocr = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        try {
            if (type.equals("application/pdf") || uri.toString().toLowerCase().endsWith(".pdf")) {
                StringBuilder all = new StringBuilder();
                try (ParcelFileDescriptor fd = c.getContentResolver().openFileDescriptor(uri, "r");
                     PdfRenderer pdf = new PdfRenderer(fd)) {
                    for (int p = 0; p < Math.min(2, pdf.getPageCount()); p++) {
                        try (PdfRenderer.Page page = pdf.openPage(p)) {
                            float scale = Math.min(3f, 2000f / Math.max(page.getWidth(), page.getHeight()) * 1.5f);
                            Bitmap b = Bitmap.createBitmap(Math.max(1, (int) (page.getWidth() * scale)),
                                Math.max(1, (int) (page.getHeight() * scale)), Bitmap.Config.ARGB_8888);
                            b.eraseColor(Color.WHITE);
                            page.render(b, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                            all.append(rows(Tasks.await(ocr.process(InputImage.fromBitmap(b, 0))))).append('\n');
                            b.recycle();
                        }
                    }
                }
                return all.toString();
            }
            return rows(Tasks.await(ocr.process(InputImage.fromFilePath(c, uri))));
        } finally {
            ocr.close();
        }
    }

    @SuppressWarnings("deprecation")
    private static Uri stream(Intent i) {
        if (Build.VERSION.SDK_INT >= 33) return i.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
        Object o = i.getParcelableExtra(Intent.EXTRA_STREAM);
        return o instanceof Uri ? (Uri) o : null;
    }

    /** Junta as linhas lidas na mesma altura ("Nome" à esquerda e "FULANO" à direita viram "Nome FULANO"). */
    static String rows(Text text) {
        List<Text.Line> lines = new ArrayList<>();
        for (Text.TextBlock b : text.getTextBlocks()) for (Text.Line l : b.getLines()) if (l.getBoundingBox() != null) lines.add(l);
        Collections.sort(lines, (a, b) -> Integer.compare(a.getBoundingBox().centerY(), b.getBoundingBox().centerY()));
        StringBuilder out = new StringBuilder();
        List<Text.Line> row = new ArrayList<>();
        for (Text.Line l : lines) {
            if (!row.isEmpty()) {
                Rect r = row.get(0).getBoundingBox(), n = l.getBoundingBox();
                if (Math.abs(n.centerY() - r.centerY()) > Math.max(r.height(), n.height()) * 0.55) { flush(row, out); row.clear(); }
            }
            row.add(l);
        }
        flush(row, out);
        return out.toString();
    }

    private static void flush(List<Text.Line> row, StringBuilder out) {
        if (row.isEmpty()) return;
        Collections.sort(row, (a, b) -> Integer.compare(a.getBoundingBox().left, b.getBoundingBox().left));
        for (int k = 0; k < row.size(); k++) out.append(k == 0 ? "" : " ").append(row.get(k).getText());
        out.append('\n');
    }
}
