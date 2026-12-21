import sys
src, dst = sys.argv[1], sys.argv[2]
s = open(src, encoding='utf-8').read()

def rep(old, new, count=1):
    global s
    n = s.count(old)
    assert n == count, (old[:60], n)
    s = s.replace(old, new)

# 1) Relatório recebe todas as transações em dinheiro (não só as do mês).
rep('(0,P.jsx)(Ur,{month:k,transactions:Te,totals:j,onMonthChange:f})',
    '(0,P.jsx)(Ur,{month:k,transactions:Te,totals:j,onMonthChange:f,allTransactions:p.filter(gfE=>gfE.source!==`meal_allowance`)})')

# 2) O relatório original vira UrBase, com período, colunas do gráfico e textos configuráveis.
rep('function Ur({month:e,transactions:t,totals:n,onMonthChange:r}){',
    'function UrBase({month:e,transactions:t,totals:n,onMonthChange:r,period:gfPeriod,buckets:gfBuckets,word:gfW=`mês`}){')
rep('h=[1,8,15,22].map((n,r)=>{', 'h=gfBuckets??[1,8,15,22].map((n,r)=>{')
rep('(0,P.jsx)(Br,{month:e,label:`Mês do relatório`,onChange:r})', 'gfPeriod')
rep('children:[`Sem `,n+1,(0,P.jsxs)(`small`,{children:[String(t.start).padStart(2,`0`),`–`,t.end,`/`,e.key.slice(5)]})]})]},t.start)',
    'children:t.title?[t.title,(0,P.jsx)(`small`,{children:t.label})]:[`Sem `,n+1,(0,P.jsxs)(`small`,{children:[String(t.start).padStart(2,`0`),`–`,t.end,`/`,e.key.slice(5)]})]})]},t.start)')
rep('`Nenhum lançamento em dinheiro neste mês`', '`Nenhum lançamento em dinheiro neste ${gfW}`')
rep('` é a categoria com mais gastos no mês.`', '` é a categoria com mais gastos no ${gfW}.`')
rep('`Sem entradas no mês`', '`Sem entradas no ${gfW}`')
rep('`Resultado do mês`', '`Resultado do ${gfW}`')
rep('children:`Entradas e saídas por semana`', 'children:`Entradas e saídas por ${gfUnit}`')
rep('buckets:gfBuckets,word:gfW=`mês`}){', 'buckets:gfBuckets,word:gfW=`mês`,unit:gfUnit=`semana`}){')
rep('`Nenhuma despesa neste mês.`', '`Nenhuma despesa neste ${gfW}.`', 2)

rep('className:`brand-icon`,"aria-hidden":`true`,children:`GF`', 'className:`brand-icon`,"aria-hidden":`true`,children:(0,P.jsxs)(`svg`,{viewBox:`0 0 24 24`,width:22,height:22,fill:`none`,focusable:`false`,children:[(0,P.jsx)(`rect`,{x:4,y:14.2,width:3.6,height:5.8,rx:1.3,fill:`#fff`,fillOpacity:.55}),(0,P.jsx)(`rect`,{x:10.2,y:11,width:3.6,height:9,rx:1.3,fill:`#fff`,fillOpacity:.8}),(0,P.jsx)(`rect`,{x:16.4,y:8.6,width:3.6,height:11.4,rx:1.3,fill:`#fff`,fillOpacity:1}),(0,P.jsx)(`path`,{d:`M3.6 10.4 9.2 5.8l3.4 2.6 5.4-4.4`,stroke:`#fff`,strokeWidth:1.8,strokeLinecap:`round`,strokeLinejoin:`round`}),(0,P.jsx)(`path`,{d:`M15.2 3.4h3.2v3.2`,stroke:`#fff`,strokeWidth:1.8,strokeLinecap:`round`,strokeLinejoin:`round`})]})')

# 3) Novo Relatório: escolhe o período e calcula tudo a partir dele.
NEW = r'''
var gfPresets=[[`month`,`Por mês`],[`7d`,`Últimos 7 dias`],[`30d`,`Últimos 30 dias`],[`90d`,`Últimos 3 meses`],[`year`,`Este ano`],[`lastyear`,`Ano passado`],[`all`,`Tudo`],[`custom`,`Personalizado`]];
function gfAdd(d,n){let t=new Date(`${d}T00:00:00Z`);return t.setUTCDate(t.getUTCDate()+n),t.toISOString().slice(0,10)}
function gfDays(a,b){return Math.round((Date.parse(`${b}T00:00:00Z`)-Date.parse(`${a}T00:00:00Z`))/864e5)+1}
function gfValid(d){return /^(19\d{2}|[2-9]\d{3})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d)}
function gfFmt(d){return `${d.slice(8)}/${d.slice(5,7)}/${d.slice(0,4)}`}
function gfMonthEnd(k){let t=new Date(`${k}-01T00:00:00Z`);return t.setUTCMonth(t.getUTCMonth()+1),t.setUTCDate(0),t.toISOString().slice(0,10)}
function gfRange(m,all,cs,ce){let t=qr(),y=t.slice(0,4);
 if(m===`7d`)return{start:gfAdd(t,-6),end:t};
 if(m===`30d`)return{start:gfAdd(t,-29),end:t};
 if(m===`90d`)return{start:gfAdd(t,-89),end:t};
 if(m===`year`)return{start:`${y}-01-01`,end:`${y}-12-31`};
 if(m===`lastyear`)return{start:`${y-1}-01-01`,end:`${y-1}-12-31`};
 if(m===`all`){let d=all.map(e=>e.date).sort();return{start:d[0]??t,end:d.length&&d[d.length-1]>t?d[d.length-1]:t}}
 if(m===`custom`)return gfValid(cs)&&gfValid(ce)&&cs<=ce?{start:cs,end:ce}:null;
 return null}
var gfMon=[`jan`,`fev`,`mar`,`abr`,`mai`,`jun`,`jul`,`ago`,`set`,`out`,`nov`,`dez`];
function gfUnit(st,en){let n=gfDays(st,en);if(n<=62)return `semana`;let m=(+en.slice(0,4)-+st.slice(0,4))*12+(+en.slice(5,7)-+st.slice(5,7))+1;return m<=12?`mês`:m<=36?`trimestre`:`ano`}
function gfBuckets(st,en,tx){let n=gfDays(st,en),out=[];
 let push=(a,b,title,label)=>out.push({start:a,end:b,title,label,...gr(tx.filter(e=>e.date>=a&&e.date<=b))});
 if(n<=62){for(let a=st,i=1;a<=en;a=gfAdd(a,7),i++){let b=gfAdd(a,6);b>en&&(b=en);push(a,b,`Sem ${i}`,`${Hr(a)}–${Hr(b)}`)}return out}
 let months=(+en.slice(0,4)-+st.slice(0,4))*12+(+en.slice(5,7)-+st.slice(5,7))+1,step=months<=12?1:months<=36?3:12;
 for(let k=st.slice(0,7);k<=en.slice(0,7);){let a=`${k}-01`<st?st:`${k}-01`,t=new Date(`${k}-01T00:00:00Z`);t.setUTCMonth(t.getUTCMonth()+step);let nk=t.toISOString().slice(0,7),b=gfMonthEnd(k);
  if(step>1){let z=new Date(`${nk}-01T00:00:00Z`);z.setUTCDate(0);b=z.toISOString().slice(0,10)}b>en&&(b=en);
  let mm=k.slice(5,7),yy=k.slice(2,4),multi=st.slice(0,4)!==en.slice(0,4);
  push(a,b,step===12?k.slice(0,4):step===3?`${Math.floor((+mm-1)/3)+1}º tri`:gfMon[+mm-1],step===12?``:multi||step===3?`/${yy}`:``);
  k=step===12?`${+k.slice(0,4)+1}-01`:nk}
 return out}
function gfPeriodControl({mode:m,setMode:sm,month:e,onMonthChange:r,cs,ce,setCs,setCe,range:g}){
 let pick=v=>{if(v===`custom`&&!cs){setCs(`${e.key}-01`);setCe(gfMonthEnd(e.key))}sm(v)};
 return(0,P.jsxs)(`div`,{className:`period-control`,children:[
  (0,P.jsxs)(`div`,{className:`period-row`,children:[(0,P.jsxs)(`label`,{className:`period-select`,children:[(0,P.jsx)(`span`,{children:`Período`}),(0,P.jsx)(`select`,{value:m,onChange:t=>pick(t.target.value),children:gfPresets.map(([v,l])=>(0,P.jsx)(`option`,{value:v,children:l},v))})]}),
  m===`month`&&(0,P.jsx)(Br,{month:e,label:`Mês do relatório`,onChange:r})]}),
  m===`custom`&&(0,P.jsxs)(`div`,{className:`period-dates`,children:[
   (0,P.jsxs)(`label`,{children:[(0,P.jsx)(`span`,{children:`De`}),(0,P.jsx)(`input`,{type:`date`,min:`1900-01-01`,max:`9999-12-31`,value:cs,onChange:t=>setCs(t.target.value)})]}),
   (0,P.jsx)(`span`,{className:`period-arrow`,"aria-hidden":!0,children:`→`}),
   (0,P.jsxs)(`label`,{children:[(0,P.jsx)(`span`,{children:`Até`}),(0,P.jsx)(`input`,{type:`date`,min:`1900-01-01`,max:`9999-12-31`,value:ce,onChange:t=>setCe(t.target.value)})]})]}),
  m!==`month`&&(g?(0,P.jsxs)(`p`,{className:`period-range`,children:[(0,P.jsx)(`strong`,{children:`${gfFmt(g.start)} a ${gfFmt(g.end)}`}),(0,P.jsx)(`span`,{children:`${gfDays(g.start,g.end)} dias`})]}):(0,P.jsx)(`p`,{className:`period-range period-error`,role:`alert`,children:`A data inicial precisa ser antes da final.`}))]})}
function Ur(gfProps){let{month:e,allTransactions:all=[],onMonthChange:r}=gfProps;
 let[m,sm]=(0,x.useState)(()=>{try{return sessionStorage.getItem(`gf-report-period`)||`month`}catch{return `month`}}),
  [cs,setCs]=(0,x.useState)(()=>{try{return sessionStorage.getItem(`gf-report-start`)||``}catch{return ``}}),
  [ce,setCe]=(0,x.useState)(()=>{try{return sessionStorage.getItem(`gf-report-end`)||``}catch{return ``}});
 (0,x.useEffect)(()=>{try{sessionStorage.setItem(`gf-report-period`,m);sessionStorage.setItem(`gf-report-start`,cs);sessionStorage.setItem(`gf-report-end`,ce)}catch{}},[m,cs,ce]);
 let g=gfRange(m,all,cs,ce),
  ctl=(0,P.jsx)(gfPeriodControl,{mode:m,setMode:sm,month:e,onMonthChange:r,cs,ce,setCs,setCe,range:g});
 if(m===`month`)return(0,P.jsx)(UrBase,{...gfProps,period:ctl});
 let t=g?all.filter(a=>a.date>=g.start&&a.date<=g.end):[];
 return(0,P.jsx)(UrBase,{month:e,transactions:t,totals:gr(t),onMonthChange:r,period:ctl,word:`período`,unit:g?gfUnit(g.start,g.end):`semana`,buckets:g?gfBuckets(g.start,g.end,t):[]})}
'''.replace('\n', '')
anchor = 'function Wr(){return(0,P.jsxs)(`footer`'
rep(anchor, NEW + anchor)

# ---- campo Origem (de onde veio o lançamento) ----
rep("description:String(t.get(`description`)),category:String(t.get(`category`)??``),date:String(t.get(`date`))",
    "description:String(t.get(`description`)),origin:String(t.get(`origin`)??``).trim(),category:String(t.get(`category`)??``),date:String(t.get(`date`))")
rep("(0,P.jsx)(`input`,{name:`description`,required:!0,maxLength:120,defaultValue:e?.description??i})]}),",
    "(0,P.jsx)(`input`,{name:`description`,required:!0,maxLength:120,defaultValue:e?.description??i})]}),(0,P.jsxs)(`label`,{children:[(0,P.jsx)(F,{children:`Origem`}),(0,P.jsx)(`input`,{name:`origin`,maxLength:120,placeholder:`De onde veio (ex.: nome de quem pagou)`,defaultValue:e?.origin??``})]}),")
rep("children:e.description}),e.source===`meal_allowance`&&(0,P.jsx)(`small`,{className:`transaction-source`,children:`Vale-alimentação`})]})",
    "children:e.description}),e.origin&&(0,P.jsx)(`small`,{className:`transaction-source transaction-origin`,children:e.origin}),e.source===`meal_allowance`&&(0,P.jsx)(`small`,{className:`transaction-source`,children:`Vale-alimentação`})]})")
rep("(0,P.jsxs)(`div`,{children:[(0,P.jsx)(`dt`,{children:`Categoria`}),(0,P.jsx)(`dd`,{children:c.category||`Sem categoria`})]}),",
    "c.origin&&(0,P.jsxs)(`div`,{children:[(0,P.jsx)(`dt`,{children:`Origem`}),(0,P.jsx)(`dd`,{children:c.origin})]}),(0,P.jsxs)(`div`,{children:[(0,P.jsx)(`dt`,{children:`Categoria`}),(0,P.jsx)(`dd`,{children:c.category||`Sem categoria`})]}),")
rep("(mr(e.description).includes(i)||mr(e.category||`Sem categoria`).includes(i))","(mr(e.description).includes(i)||mr(e.origin||``).includes(i)||mr(e.category||`Sem categoria`).includes(i))")
open(dst, 'w', encoding='utf-8').write(s)
print('ok', len(s))
