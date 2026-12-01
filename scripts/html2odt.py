# -*- coding: utf-8 -*-
"""Convierte un HTML a ODT y PDF con LibreOffice (UNO) aplicando el formato del reporte TecNM:
carta, márgenes de 2.54 cm, Arial, portada sin encabezado, encabezado con el título del documento,
pie con "Tecnológico Nacional de México Campus Culiacán" y número de página, índice automático.

Uso (con el Python de LibreOffice):
  "C:\\Program Files\\LibreOffice\\program\\python.exe" scripts/html2odt.py entrada.html salida_sin_ext "Título encabezado"
Marcadores en el HTML:
  [[INDICE]]            se reemplaza por un índice generado a partir de los encabezados
  [[CODIGO:ruta]]       se reemplaza por el contenido (escapado) del archivo indicado, relativo a la raíz del repo
"""
import sys, os, re, time, base64, html, subprocess, tempfile, shutil
import uno
from com.sun.star.beans import PropertyValue
from com.sun.star.style import TabStop

SOFFICE = os.environ.get("SOFFICE", r"C:\Program Files\LibreOffice\program\soffice.exe")
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))


def prop(n, v):
    p = PropertyValue(); p.Name = n; p.Value = v; return p


def preparar_html(src):
    base = os.path.dirname(os.path.abspath(src))
    with open(src, encoding="utf-8") as f:
        s = f.read()

    def codigo(m):
        with open(os.path.join(ROOT, m.group(1)), encoding="utf-8") as f:
            return html.escape(f.read().replace("\r\n", "\n").rstrip("\n"))
    s = re.sub(r"\[\[CODIGO:([^\]]+)\]\]", codigo, s)

    def img(m):
        ruta = os.path.normpath(os.path.join(base, m.group(1)))
        with open(ruta, "rb") as f:
            return 'src="data:image/png;base64,' + base64.b64encode(f.read()).decode() + '"'
    s = re.sub(r'src="([^"]+\.png)"', img, s)
    tmpdir = tempfile.mkdtemp(prefix="html2odt_")
    out = os.path.join(tmpdir, "doc.html")
    with open(out, "w", encoding="utf-8") as f:
        f.write(s)
    return out, tmpdir


def conectar():
    perfil = "file:///" + os.path.join(tempfile.gettempdir(), "lo_uno_profile").replace("\\", "/")
    port = 2017
    proc = subprocess.Popen([SOFFICE, "-env:UserInstallation=" + perfil, "--headless", "--norestore", "--nologo",
                             "--nodefault", "--accept=socket,host=127.0.0.1,port=%d;urp;" % port])
    local = uno.getComponentContext()
    resolver = local.ServiceManager.createInstanceWithContext("com.sun.star.bridge.UnoUrlResolver", local)
    for _ in range(120):
        try:
            ctx = resolver.resolve("uno:socket,host=127.0.0.1,port=%d;urp;StarOffice.ComponentContext" % port)
            return proc, ctx
        except Exception:
            time.sleep(0.5)
    raise RuntimeError("No se pudo conectar con LibreOffice")


def centrar(texto_obj, fuente="Arial", tam=9):
    e = texto_obj.createEnumeration()
    while e.hasMoreElements():
        p = e.nextElement()
        p.ParaAdjust = uno.Enum("com.sun.star.style.ParagraphAdjust", "CENTER")
        p.CharFontName = fuente
        p.CharHeight = tam


def main():
    entrada, salida, titulo = sys.argv[1], sys.argv[2], sys.argv[3]
    html_tmp, tmpdir = preparar_html(entrada)
    proc, ctx = conectar()
    try:
        desktop = ctx.ServiceManager.createInstanceWithContext("com.sun.star.frame.Desktop", ctx)
        doc = desktop.loadComponentFromURL(uno.systemPathToFileUrl(html_tmp), "_blank", 0,
                                           (prop("Hidden", True), prop("FilterName", "HTML (StarWriter)")))
        texto = doc.Text
        primero = texto.createEnumeration().nextElement()
        estilo_cuerpo = primero.PageStyleName or "HTML"
        estilos = doc.StyleFamilies.getByName("PageStyles")
        ancho_texto = 21590 - 2 * 2540
        for nombre in set([estilo_cuerpo, "First Page"]):
            st = estilos.getByName(nombre)
            st.Width, st.Height = 21590, 27940
            st.LeftMargin = st.RightMargin = 2540
            st.TopMargin = st.BottomMargin = 2540
        portada = estilos.getByName("First Page")
        portada.HeaderIsOn = False
        portada.FooterIsOn = False

        cuerpo = estilos.getByName(estilo_cuerpo)
        cuerpo.HeaderIsOn = True
        cuerpo.HeaderBodyDistance = 400
        cuerpo.HeaderText.setString(titulo)
        centrar(cuerpo.HeaderText)
        cuerpo.FooterIsOn = True
        cuerpo.FooterBodyDistance = 400
        ft = cuerpo.FooterText
        cur = ft.createTextCursor()
        ft.insertString(cur, "\tTecnológico Nacional de México Campus Culiacán\t", False)
        num = doc.createInstance("com.sun.star.text.TextField.PageNumber")
        num.NumberingType = 4  # ARABIC
        num.SubType = uno.Enum("com.sun.star.text.PageNumberType", "CURRENT")
        ft.insertTextContent(cur, num, False)
        t1 = TabStop(); t1.Position = ancho_texto // 2; t1.Alignment = uno.Enum("com.sun.star.style.TabAlign", "CENTER")
        t2 = TabStop(); t2.Position = ancho_texto; t2.Alignment = uno.Enum("com.sun.star.style.TabAlign", "RIGHT")
        e = ft.createEnumeration()
        while e.hasMoreElements():
            p = e.nextElement()
            p.ParaTabStops = (t1, t2)
            p.CharFontName = "Arial"
            p.CharHeight = 9

        # Portada con estilo "First Page"; el primer salto de página inicia el cuerpo con numeración desde 1.
        primero.PageDescName = "First Page"
        # Normalizar márgenes de párrafo (el filtro HTML deja sangrías derechas irregulares) y la fuente.
        e = texto.createEnumeration()
        while e.hasMoreElements():
            p = e.nextElement()
            if not p.supportsService("com.sun.star.text.Paragraph"):
                continue
            p.ParaRightMargin = 0
            if p.NumberingRules is None or not p.NumberingIsNumber:
                p.ParaLeftMargin = 0
            mono = (p.ParaStyleName or "").startswith(("Preformatted", "Texto preformateado")) or \
                any(m in (p.CharFontName or "") for m in ("Mono", "Consolas", "Courier"))
            if mono:
                p.CharFontName = "Consolas"
            else:
                p.CharFontName = "Arial"
        e = texto.createEnumeration()
        e.nextElement()
        while e.hasMoreElements():
            p = e.nextElement()
            if not p.supportsService("com.sun.star.text.Paragraph"):
                continue
            if p.BreakType == uno.Enum("com.sun.star.style.BreakType", "PAGE_BEFORE"):
                p.PageDescName = estilo_cuerpo
                p.PageNumberOffset = 1
                break

        # Índice automático en lugar de [[INDICE]].
        sd = doc.createSearchDescriptor()
        sd.SearchString = "[[INDICE]]"
        encontrado = doc.findFirst(sd)
        if encontrado is not None:
            idx = doc.createInstance("com.sun.star.text.ContentIndex")
            idx.CreateFromOutline = True
            idx.Level = 2
            idx.Title = "Índice"
            encontrado.setString("")
            texto.insertTextContent(encontrado, idx, False)
            idx.update()
            # Estilo del título y de las entradas del índice.
            pstyles = doc.StyleFamilies.getByName("ParagraphStyles")
            for nombre in ("Contents Heading", "Contents 1", "Contents 2"):
                if pstyles.hasByName(nombre):
                    s = pstyles.getByName(nombre)
                    s.CharFontName = "Arial"
                    s.CharHeight = 16 if nombre == "Contents Heading" else 11
                    if nombre == "Contents Heading":
                        s.CharWeight = 150
                        s.ParaAdjust = uno.Enum("com.sun.star.style.ParagraphAdjust", "CENTER")
            idx.update()

        doc.refresh()
        try:
            doc.updateAll()
        except Exception:
            pass
        os.makedirs(os.path.dirname(os.path.abspath(salida)), exist_ok=True)
        doc.storeToURL(uno.systemPathToFileUrl(os.path.abspath(salida + ".odt")), (prop("FilterName", "writer8"),))
        doc.storeToURL(uno.systemPathToFileUrl(os.path.abspath(salida + ".pdf")),
                       (prop("FilterName", "writer_pdf_Export"),))
        doc.close(True)
        print("Generados:", salida + ".odt", salida + ".pdf")
    finally:
        try:
            desktop.terminate()
        except Exception:
            pass
        time.sleep(1)
        proc.kill()
        shutil.rmtree(tmpdir, ignore_errors=True)


if __name__ == "__main__":
    main()
