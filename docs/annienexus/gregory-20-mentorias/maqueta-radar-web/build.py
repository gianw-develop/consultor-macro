import re
src=open('radar.src.html').read()
# 1) title + fonts
src=src.replace('<title>Radar Cazador</title>','<meta charset="utf-8">\n<title>Radar Cazador · AWNexus</title>')
src=src.replace('family=Space+Grotesk:wght@500;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;600','family=IBM+Plex+Sans+Condensed:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600')
# 2) tokens: replace everything from ':root{' up to '*{box-sizing' with dark brand tokens
i=src.index(':root{'); j=src.index('*{box-sizing')
tokens=''':root{
  --bg:#07090b; --panel:#101418; --ink:#f0f2f4; --muted:#a3b2be; --line:#2a3640; --soft:#151b20;
  --amber:#ffad33; --amber-soft:#33250e;
  --bull:#56dba0; --bull-soft:#11281f; --bear:#ff7c83; --bear-soft:#351719; --warn:#f5a13a; --warn-soft:#30230f; --flat:#81aabc; --flat-soft:#18232a;
  --f-display:"IBM Plex Sans Condensed","Roboto Condensed","Arial Narrow",system-ui,sans-serif;
  --f-body:"IBM Plex Sans Condensed","Roboto Condensed","Arial Narrow",system-ui,sans-serif;
  --f-mono:"IBM Plex Mono",ui-monospace,Menlo,monospace;
  color-scheme:dark;
}
'''
src=src[:i]+tokens+src[j:]
# 3) header+hero replace
a=src.index('<div class="bar">'); b=src.index('<!-- PARADA 1 -->')
header='''<header class="appbar"><div class="appbar-in">
  <svg class="logo" viewBox="-5 -6 590 208" fill="none" role="img" aria-label="AWNexus"><path fill="#2dbbea" d="M212 190 291 54H321L242 190Z"/><path fill="#f1f7f8" d="M0 190 108 5Q111 0 117 0H124Q130 0 133 6L232 190H205L118 22 13 190Z"/><path fill="#f1f7f8" d="M64 116H166L172 126H59Z"/><path fill="#f1f7f8" d="M179 54H204Q210 54 213 60L275 180H286L376 6Q379 0 385 0H406L311 184Q308 190 301 190H266Q259 190 256 184Z"/><path d="M422 190V5H425L562 185V0" fill="none" stroke="#f1f7f8" stroke-width="22"/></svg>
  <nav class="tabs" aria-label="Secciones"><span class="on">Radar Cazador</span><span>Formación</span><span>Calculadora</span></nav>
  <span class="livebadge">EN VIVO · ejemplo</span>
</div>
<div class="bar-in sub">
  <span class="brand">Radar Cazador · EE. UU.</span>
  <nav class="dots" aria-label="Secciones del radar">
    <a href="#p1">1</a><a href="#p2">2</a><a href="#p3">3</a><a href="#p4">4</a><a href="#p5">5</a><a href="#p6">6</a><a href="#p7">7</a><a href="#p8">8</a>
  </nav>
</div></header>

<main class="wrap">

<section class="hero2" id="inicio">
  <div class="titlerow">
    <div>
      <div class="eyebrow">Radar Cazador · Estados Unidos</div>
      <h1>Salud de la economía</h1>
      <p class="muted">Actualizado al cierre de Nueva York del viernes 27-nov-2026 · próximo dato: subsidios por desempleo, jueves 3-dic</p>
    </div>
  </div>
  <div class="brainrow">
    <div class="brainstage" id="brainstage">
      <canvas id="brain" aria-label="Cerebro 3D de la economía. Cuerpo naranja: boom inflacionario con tensión. Cuatro venas rojas, una naranja, una verde y una gris." role="img"></canvas>
      <div class="bstate"><span>Estado general</span><b>Boom inflacionario · tensión</b></div>
      <p class="bstatus" id="bstatus" role="status">Cargando cerebro 3D…</p>
      <span class="bhint">Arrastra para girar · toca una familia para iluminar su vena</span>
    </div>
    <div class="side">
      <div class="answer">
        <span class="lbl">Veredicto del radar</span>
        <p class="big"><span class="pill bear">Sesgo bajista</span> <span class="pill warn">Sin confirmar</span></p>
        <div class="meter" aria-label="4 familias en contra, 1 en alerta, 1 a favor, 1 neutral"><span class="r"></span><span class="r"></span><span class="r"></span><span class="r"></span><span class="o"></span><span class="g"></span><span class="n"></span></div>
        <p class="mono" style="font-size:.78rem;color:var(--muted)">4 de 7 en contra · umbral de anticipación: 5 con el CLI del G7</p>
      </div>
      <div class="famlist" id="famlist">
        <p class="grp bear-t">En contra</p>
        <button data-ch="0" class="fb"><i style="background:var(--bear)"></i>Inflación<small>PCE acelerando</small></button>
        <button data-ch="2" class="fb"><i style="background:var(--bear)"></i>Bonos y Fed<small>descuenta subidas</small></button>
        <button data-ch="3" class="fb"><i style="background:var(--bear)"></i>Sectores<small>lidera lo defensivo</small></button>
        <button data-ch="4" class="fb"><i style="background:var(--bear)"></i>Precio<small>bajo EMA 50 y 200</small></button>
        <p class="grp warn-t">En alerta</p>
        <button data-ch="1" class="fb"><i style="background:var(--warn)"></i>Crecimiento<small>G7 sube; G20 y adelantados giran</small></button>
        <p class="grp bull-t">A favor</p>
        <button data-ch="5" class="fb"><i style="background:var(--bull)"></i>Amplitud<small>las 493 aguantan</small></button>
        <p class="grp flat-t">Neutral</p>
        <button data-ch="6" class="fb"><i style="background:var(--flat)"></i>Sentimiento<small>miedo sin capitulación</small></button>
      </div>
    </div>
  </div>
  <div class="answer">
    <span class="lbl">Hoy en tres frases</span>
    <p>1. La economía de EE. UU. sigue creciendo, pero la inflación vuelve a acelerar y la Fed va a subir tipos el 9 de diciembre.</p>
    <p>2. El mercado ya lo descuenta: caen los gigantes de la IA, el dinero se va a lo defensivo y el S&amp;P rebota por debajo de sus medias.</p>
    <p>3. Sesgo bajista, todavía sin confirmar: faltan que el CLI del G7 gire a la baja y que los subsidios por desempleo empiecen a subir.</p>
  </div>
  <ol class="route">
    <li><a href="#p1"><span class="k">1</span>Cuadrante de régimen</a></li>
    <li><a href="#p2"><span class="k">2</span>¿Qué va a hacer la Fed?</a></li>
    <li><a href="#p3"><span class="k">3</span>¿La economía aguanta?</a></li>
    <li><a href="#p4"><span class="k">4</span>¿Hacia dónde va el dinero?</a></li>
    <li><a href="#p5"><span class="k">5</span>La cuerda</a></li>
    <li><a href="#p6"><span class="k">6</span>¿Qué dice el precio?</a></li>
    <li><a href="#p7"><span class="k">7</span>El recuento</a></li>
    <li><a href="#p8"><span class="k">8</span>Agenda del cazador</a></li>
  </ol>
</section>

'''
src=src[:a]+header+src[b:]
# 4) section titles cleaner
src=src.replace('<h2>¿Cuántos tiran de la cuerda?</h2>','<h2>La cuerda: ¿cuántos tiran del mercado?</h2>')
src=src.replace('<h2>¿En qué fase del ciclo estamos?</h2>','<h2>Cuadrante de régimen: ¿en qué fase del ciclo estamos?</h2>')
src=src.replace('<h2>¿Hay tendencia para cazar?</h2>','<h2>El recuento: ¿hay tendencia para cazar?</h2>')
src=src.replace('<h2>Qué viene y qué haremos</h2>','<h2>Agenda del cazador: qué viene y qué haremos</h2>')
src=re.sub(r'Parada (\d) de 8 · ',r'\1 / 8 · ',src)
# 5) css additions
css='''
.appbar{position:sticky;top:env(safe-area-inset-top,0px);z-index:9;background:rgba(7,9,11,.94);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.appbar-in,.bar-in.sub{max-width:1180px;margin:0 auto;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px));padding-block:8px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
.bar-in.sub{justify-content:space-between;border-top:1px solid var(--line);padding-block:6px}
.appbar .logo{height:22px;width:auto}
.appbar .tabs{display:flex;gap:16px;font-family:var(--f-mono);font-size:.8rem;color:var(--muted);flex-wrap:wrap}
.appbar .tabs .on{color:var(--amber);border-bottom:2px solid var(--amber);padding-bottom:3px}
.livebadge{margin-left:auto;font-family:var(--f-mono);font-size:.7rem;color:var(--bull);border:1px solid rgba(86,219,160,.35);border-radius:6px;padding:3px 8px}
.livebadge::before{content:"● "}
.wrap{max-width:1180px}
.hero2{display:grid;gap:18px}
.brainrow{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(260px,1fr);gap:16px}
@media (max-width:860px){.brainrow{grid-template-columns:1fr}}
.brainstage{position:relative;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:radial-gradient(ellipse at 50% 45%,#0f1a20 0%,#07090b 70%);aspect-ratio:16/11;min-height:300px;max-width:100%}
.brainstage canvas{width:100%;height:100%;display:block;touch-action:none}
.bstate{position:absolute;left:14px;top:12px;display:grid;gap:2px;pointer-events:none}
.bstate span{font-family:var(--f-mono);font-size:.68rem;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.bstate b{font-size:1.15rem;color:var(--warn)}
.bstatus{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-family:var(--f-mono);font-size:.8rem;color:var(--muted);margin:0}
.bhint{position:absolute;left:14px;bottom:10px;font-family:var(--f-mono);font-size:.66rem;color:var(--muted);pointer-events:none}
.side{display:grid;gap:12px;align-content:start;min-width:0}
.meter{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}
.meter span{height:12px;border-radius:3px}
.meter .r{background:var(--bear)} .meter .o{background:var(--warn)} .meter .g{background:var(--bull)} .meter .n{background:#3b4a55}
.famlist{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 12px;display:grid;gap:4px}
.famlist .grp{font-family:var(--f-mono);font-size:.68rem;letter-spacing:.1em;text-transform:uppercase;margin:6px 0 0}
.bear-t{color:var(--bear)} .warn-t{color:var(--warn)} .bull-t{color:var(--bull)} .flat-t{color:var(--flat)}
.fb{display:grid;grid-template-columns:12px 1fr;gap:2px 10px;align-items:center;text-align:left;background:transparent;border:1px solid transparent;border-radius:8px;padding:6px 8px;color:var(--ink);font:inherit;font-weight:600;cursor:pointer}
.fb i{width:10px;height:10px;border-radius:50%;display:block;grid-row:span 2}
.fb small{grid-column:2;font-weight:400;color:var(--muted);font-size:.82rem}
.fb:hover,.fb[aria-pressed="true"]{border-color:var(--line);background:var(--soft)}
.fb:focus-visible{outline:2px solid var(--amber);outline-offset:1px}
h1{font-weight:600}
@media (max-width:600px){.appbar .tabs{display:none}.bar-in.sub .brand{display:none}.famlist{grid-template-columns:1fr 1fr}.famlist .grp{grid-column:1/-1}.fb small{font-size:.75rem}}
'''
src=src.replace('</style>',css+'</style>',1)
# hero .answer p.big etc exist already; remove old IntersectionObserver dots? keep (works with .dots a)
# 6) brain module
brain=open('web/brain.js').read()
src=src.replace('</script>','</script>\n<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.186.1/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.186.1/examples/jsm/"}}</script>\n<script type="module">\n'+brain+'\n</script>',1)
open('web/radar-web.src.html','w').write(src)
d=open('data/spark.json').read(); e=open('data/extra.json').read()
open('web/index.html','w').write(src.replace('/*DATA*/',d).replace('/*EXTRA*/',e))
print('ok',len(src))
