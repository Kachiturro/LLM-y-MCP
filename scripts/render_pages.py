# -*- coding: utf-8 -*-
"""Exporta páginas de un ODT a PNG para revisión visual. Uso: python render_pages.py doc.odt outdir 2 5 9"""
import sys, os, time, subprocess, tempfile
import uno
from com.sun.star.beans import PropertyValue

SOFFICE = r"C:\Program Files\LibreOffice\program\soffice.exe"


def prop(n, v):
    p = PropertyValue(); p.Name = n; p.Value = v; return p


doc_path, out = sys.argv[1], sys.argv[2]
pages = sys.argv[3:]
perfil = "file:///" + os.path.join(tempfile.gettempdir(), "lo_uno_profile2").replace("\\", "/")
proc = subprocess.Popen([SOFFICE, "-env:UserInstallation=" + perfil, "--headless", "--norestore", "--nodefault",
                         "--accept=socket,host=127.0.0.1,port=2018;urp;"])
local = uno.getComponentContext()
res = local.ServiceManager.createInstanceWithContext("com.sun.star.bridge.UnoUrlResolver", local)
for _ in range(120):
    try:
        ctx = res.resolve("uno:socket,host=127.0.0.1,port=2018;urp;StarOffice.ComponentContext"); break
    except Exception:
        time.sleep(0.5)
desk = ctx.ServiceManager.createInstanceWithContext("com.sun.star.frame.Desktop", ctx)
doc = desk.loadComponentFromURL(uno.systemPathToFileUrl(os.path.abspath(doc_path)), "_blank", 0, (prop("Hidden", True),))
os.makedirs(out, exist_ok=True)
print("paginas", doc.CurrentController.PageCount if doc.CurrentController else "?")
for p in pages:
    fd = uno.Any("[]com.sun.star.beans.PropertyValue", (prop("PageRange", p), prop("PixelWidth", 816), prop("PixelHeight", 1056)))
    doc.storeToURL(uno.systemPathToFileUrl(os.path.abspath(os.path.join(out, "p%s.png" % p))),
                   (prop("FilterName", "writer_png_Export"), prop("FilterData", fd)))
doc.close(True)
try:
    desk.terminate()
except Exception:
    pass
time.sleep(1)
proc.kill()
print("ok")
