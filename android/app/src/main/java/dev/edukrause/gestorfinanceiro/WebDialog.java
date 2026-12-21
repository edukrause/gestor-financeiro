package dev.edukrause.gestorfinanceiro;

import android.webkit.ValueCallback;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

/** Janelas no padrão do Gestor Financeiro (app-dialog), abertas dentro da página do sistema. */
final class WebDialog {
    static final String HELPER =
        "(function(){if(window.__gfDlg)return;var d=null;function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;retur"
        + "n e}function send(b,id){var i=d&&d.querySelector('.gf-dlg-input input');var v=i?i.value:'';var br=window[d.dataset.bridge];br&&br.action(id,v)}functio"
        + "n close(){if(!d)return;var x=d;d=null;x.classList.add('modal-leaving');var done=function(){try{x.close()}catch(e){}x.remove()};x.addEventListener('ani"
        + "mationend',done,{once:true});setTimeout(done,260)}window.__gfDlg={ready:function(){return !!document.getElementById('root')&&getComputedStyle(document"
        + ".documentElement).getPropertyValue('--surface').trim()!==''},isOpen:function(owner){return !!d&&(!owner||d.dataset.bridge!==owner)||!!document.querySe"
        + "lector('dialog[open]:not(.gf-dlg)')},open:function(c){if(d&&d.dataset.id===c.id&&d.dataset.bridge===c.bridge){this.update(c);return}if(d){try{d.close("
        + ")}catch(e){}d.remove();d=null}d=el('dialog','app-dialog modal-motion gf-dlg');d.style.outline='none';d.dataset.id=c.id;d.dataset.bridge=c.bridge;d.set"
        + "Attribute('aria-labelledby','gf-dlg-title');var h=el('h2',null,'');h.id='gf-dlg-title';d.appendChild(h);var p=el('p','gf-dlg-text');p.style.whiteSpace"
        + "='pre-line';p.style.color='var(--muted)';p.style.margin='10px 0 0';d.appendChild(p);var f=el('div','app-form gf-dlg-input');f.style.marginTop='16px';v"
        + "ar l=el('label');l.style.display='grid';l.style.gap='6px';l.style.fontWeight='600';var ls=el('span');var inp=el('input');inp.type='text';inp.maxLength"
        + "=120;l.appendChild(ls);l.appendChild(inp);f.appendChild(l);d.appendChild(f);var g=el('progress');g.max=100;g.style.marginTop='16px';d.appendChild(g);v"
        + "ar a=el('div','form-actions');a.style.marginTop='20px';d.appendChild(a);d.addEventListener('cancel',function(e){e.preventDefault();if(d&&d.dataset.can"
        + "cel)send(null,d.dataset.cancel)});document.body.appendChild(d);this.update(c);d.tabIndex=-1;d.showModal();d.focus()},update:function(c){if(!d)return;d"
        + ".querySelector('h2').textContent=c.title;d.querySelector('.gf-dlg-text').textContent=c.text||'';var f=d.querySelector('.gf-dlg-input');if(c.input){f.s"
        + "tyle.display='';f.querySelector('span').textContent=c.input.label;var i=f.querySelector('input');if(d.dataset.inputFor!==c.id+'|'+c.input.value){i.val"
        + "ue=c.input.value;d.dataset.inputFor=c.id+'|'+c.input.value}}else f.style.display='none';var g=d.querySelector('progress');if(c.progress==null)g.style."
        + "display='none';else{g.style.display='';if(c.progress<0)g.removeAttribute('value');else g.value=c.progress}d.dataset.cancel=c.cancel||'';var a=d.queryS"
        + "elector('.form-actions');a.replaceChildren();a.style.display=c.buttons.length?'':'none';c.buttons.forEach(function(b){var x=el('button','header-button"
        + "'+(b.main?' button-main':''),b.label);x.type='button';x.onclick=function(){send(x,b.id)};a.appendChild(x)})},close:function(owner){if(d&&(!owner||d.da"
        + "taset.bridge===owner))close()}};})();";

    private WebDialog() {}

    /** buttons: {{id, rótulo, "main" ou ""}}. Responde false se a página do sistema não estiver pronta. */
    static void show(WebView web, String bridge, String id, String title, String text, Integer progress,
                     String[] input, String[][] buttons, String cancel, ValueCallback<Boolean> shown) {
        try {
            JSONObject c = new JSONObject().put("bridge", bridge).put("id", id).put("title", title).put("text", text)
                .put("progress", progress == null ? JSONObject.NULL : progress).put("cancel", cancel == null ? "" : cancel);
            if (input != null) c.put("input", new JSONObject().put("label", input[0]).put("value", input[1]));
            JSONArray bs = new JSONArray();
            for (String[] b : buttons) bs.put(new JSONObject().put("id", b[0]).put("label", b[1]).put("main", "main".equals(b[2])));
            c.put("buttons", bs);
            web.evaluateJavascript(HELPER + ";window.__gfDlg.ready()?(window.__gfDlg.open(" + c + "),true):false",
                r -> { if (shown != null) shown.onReceiveValue("true".equals(r)); });
        } catch (Exception e) {
            if (shown != null) shown.onReceiveValue(false);
        }
    }

    static void close(WebView web, String bridge) {
        web.evaluateJavascript("window.__gfDlg&&window.__gfDlg.close(" + JSONObject.quote(bridge) + ")", null);
    }

    /** true se outra janela (do sistema ou de outro recurso do app) estiver aberta. */
    static void busy(WebView web, String bridge, ValueCallback<Boolean> cb) {
        web.evaluateJavascript(HELPER + ";window.__gfDlg.ready()?window.__gfDlg.isOpen(" + JSONObject.quote(bridge) + "):true",
            r -> cb.onReceiveValue(!"false".equals(r)));
    }
}
