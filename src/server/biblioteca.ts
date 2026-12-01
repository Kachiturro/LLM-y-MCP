import { readFileSync, writeFileSync } from "node:fs";

/** Libro del catálogo. `ejemplares` es el total y `disponibles` los que están en el estante. */
export interface Libro {
  clave: string; titulo: string; autor: string; categoria: string; saga?: string; anio: number;
  ejemplares: number; disponibles: number;
}
/** Registro de un préstamo. Al devolverse se marca `devuelto` y se guarda la fecha. */
export interface Prestamo {
  folio: string; clave: string; usuario: string; fechaPrestamo: string; fechaLimite: string;
  devuelto: boolean; fechaDevolucion?: string;
}
interface Db { libros: Libro[]; prestamos: Prestamo[] }

const MAX_PRESTAMOS_POR_USUARIO = 3;
const DIAS_MIN = 1, DIAS_MAX = 21, DIAS_DEFAULT = 14;
const CATEGORIAS = ["fantasia", "terror", "poesia", "aventura", "filosofia"];
/** Palabras que se ignoran en la búsqueda por texto. */
const VACIAS = new Set(["del", "las", "los", "una", "uno", "por", "con", "que", "libro", "libros", "the"]);

/** Fecha en formato AAAA-MM-DD. Se puede fijar con la variable HOY para demos reproducibles. */
function hoy(): Date { return process.env.HOY ? new Date(process.env.HOY + "T12:00:00") : new Date(); }
const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Normaliza texto para búsquedas: minúsculas y sin acentos. */
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Lógica de negocio de la biblioteca: búsquedas, préstamos y devoluciones, guardados en un JSON. */
export class Biblioteca {
  constructor(private file: string) {}

  private load(): Db { return JSON.parse(readFileSync(this.file, "utf8").replace(/^\uFEFF/, "")); }
  private save(db: Db) { writeFileSync(this.file, JSON.stringify(db, null, 2)); }

  /** Valida el formato de la clave (AAA-000) y la devuelve en mayúsculas. */
  private clave(clave: string) {
    const c = (clave ?? "").trim().toUpperCase();
    if (!c) throw new Error("La clave del libro es obligatoria.");
    if (!/^[A-Z]{3}-\d{3}$/.test(c))
      throw new Error(`Formato de clave inválido '${clave}'. Use el formato AAA-000, por ejemplo HYF-001.`);
    return c;
  }

  private usuario(usuario: string) {
    const u = (usuario ?? "").trim().replace(/\s+/g, " ");
    if (u.length < 3) throw new Error("El nombre del usuario es obligatorio (mínimo 3 caracteres).");
    return u;
  }

  /** Busca por texto (título, autor o saga) y/o categoría. Al menos un criterio es obligatorio.
   *  El texto se divide en palabras; un libro coincide si contiene todas las palabras significativas. */
  buscar(texto?: string, categoria?: string) {
    const t = texto ? norm(texto) : "";
    const cat = categoria ? norm(categoria) : "";
    if (!t && !cat) throw new Error("Indique un texto de búsqueda (título, autor o saga) o una categoría.");
    if (cat && !CATEGORIAS.includes(cat))
      throw new Error(`Categoría inválida '${categoria}'. Categorías válidas: ${CATEGORIAS.join(", ")}.`);
    const palabras = t.split(/[^a-z0-9]+/).filter(p => p.length > 2 && !VACIAS.has(p));
    const libros = this.load().libros.filter(l => {
      if (cat && l.categoria !== cat) return false;
      const campos = norm(`${l.titulo} ${l.autor} ${l.saga ?? ""} ${l.clave}`);
      return palabras.every(p => campos.includes(p));
    });
    if (libros.length === 0)
      return { total: 0, libros: [], mensaje: "No se encontraron libros con esos criterios." };
    return { total: libros.length, libros: libros.map(l => ({ ...l, disponible: l.disponibles > 0 })) };
  }

  /** Disponibilidad de un libro y, si no hay ejemplares, la fecha límite más próxima de devolución. */
  consultar(clave: string) {
    const c = this.clave(clave);
    const db = this.load();
    const l = db.libros.find(x => x.clave === c);
    if (!l) throw new Error(`No existe el libro '${c}'. Use buscar_libros para conocer las claves.`);
    const activos = db.prestamos.filter(p => p.clave === c && !p.devuelto);
    const proxima = activos.map(p => p.fechaLimite).sort()[0];
    return { ...l, disponible: l.disponibles > 0, prestamosActivos: activos.length,
      ...(l.disponibles === 0 && proxima ? { proximaDevolucion: proxima } : {}) };
  }

  /** Registra un préstamo validando existencia, límite por usuario, duplicados y días. */
  prestar(clave: string, usuario: string, dias?: number) {
    const c = this.clave(clave);
    const u = this.usuario(usuario);
    const d = dias ?? DIAS_DEFAULT;
    if (!Number.isInteger(d) || d < DIAS_MIN || d > DIAS_MAX)
      throw new Error(`Los días de préstamo deben ser un entero entre ${DIAS_MIN} y ${DIAS_MAX}.`);
    const db = this.load();
    const l = db.libros.find(x => x.clave === c);
    if (!l) throw new Error(`No existe el libro '${c}'. Use buscar_libros para conocer las claves.`);
    if (l.disponibles <= 0) {
      const proxima = db.prestamos.filter(p => p.clave === c && !p.devuelto).map(p => p.fechaLimite).sort()[0];
      throw new Error(`No hay ejemplares disponibles de '${l.titulo}' (${c}).` +
        (proxima ? ` La devolución más próxima es el ${proxima}.` : ""));
    }
    const activosUsuario = db.prestamos.filter(p => !p.devuelto && norm(p.usuario) === norm(u));
    if (activosUsuario.some(p => p.clave === c))
      throw new Error(`${u} ya tiene prestado '${l.titulo}' (${c}).`);
    if (activosUsuario.length >= MAX_PRESTAMOS_POR_USUARIO)
      throw new Error(`${u} ya tiene ${activosUsuario.length} préstamos activos; el máximo es ${MAX_PRESTAMOS_POR_USUARIO}.`);
    const inicio = hoy();
    const limite = new Date(inicio); limite.setDate(limite.getDate() + d);
    const prestamo: Prestamo = {
      folio: `PR-${String(db.prestamos.length + 1).padStart(4, "0")}`,
      clave: c, usuario: u, fechaPrestamo: iso(inicio), fechaLimite: iso(limite), devuelto: false,
    };
    l.disponibles -= 1;
    db.prestamos.push(prestamo);
    this.save(db);
    return { ok: true, prestamo, libro: l.titulo, disponiblesRestantes: l.disponibles };
  }

  /** Registra la devolución de un préstamo activo e indica si hubo retraso. */
  devolver(folio: string) {
    const f = (folio ?? "").trim().toUpperCase();
    if (!/^PR-\d{4}$/.test(f)) throw new Error(`Folio inválido '${folio}'. Use el formato PR-0000, por ejemplo PR-0001.`);
    const db = this.load();
    const p = db.prestamos.find(x => x.folio === f);
    if (!p) throw new Error(`No existe el préstamo con folio ${f}.`);
    if (p.devuelto) throw new Error(`El préstamo ${f} ya fue devuelto el ${p.fechaDevolucion}.`);
    const l = db.libros.find(x => x.clave === p.clave)!;
    p.devuelto = true;
    p.fechaDevolucion = iso(hoy());
    l.disponibles += 1;
    this.save(db);
    const retraso = Math.max(0, Math.round((Date.parse(p.fechaDevolucion) - Date.parse(p.fechaLimite)) / 86400000));
    return { ok: true, folio: f, libro: l.titulo, usuario: p.usuario, diasDeRetraso: retraso, disponibles: l.disponibles };
  }

  /** Lista préstamos; por omisión solo los activos. */
  listarPrestamos(usuario?: string, incluirDevueltos = false) {
    const u = usuario ? norm(usuario) : "";
    const db = this.load();
    const hoyIso = iso(hoy());
    const prestamos = db.prestamos
      .filter(p => (incluirDevueltos || !p.devuelto) && (!u || norm(p.usuario).includes(u)))
      .map(p => ({ ...p, titulo: db.libros.find(l => l.clave === p.clave)?.titulo,
        vencido: !p.devuelto && p.fechaLimite < hoyIso }));
    return { total: prestamos.length, prestamos };
  }
}
