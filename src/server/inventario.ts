import { readFileSync, writeFileSync } from "node:fs";

export interface Producto { clave: string; nombre: string; categoria: string; existencia: number }
export interface Apartado { folio: string; clave: string; cantidad: number; solicitante: string; fecha: string }
interface Db { productos: Producto[]; apartados: Apartado[] }

/** Lógica de negocio del inventario de laboratorio, persistida en un archivo JSON. */
export class Inventario {
  constructor(private file: string) {}

  private load(): Db { return JSON.parse(readFileSync(this.file, "utf8")); }
  private save(db: Db) { writeFileSync(this.file, JSON.stringify(db, null, 2)); }

  private norm(clave: string) {
    const c = (clave ?? "").trim().toUpperCase();
    if (!c) throw new Error("La clave del producto es obligatoria.");
    if (!/^[A-Z]{3}-[A-Z0-9]{3}$/.test(c))
      throw new Error(`Formato de clave inválido '${clave}'. Use el formato AAA-000, por ejemplo LAP-001.`);
    return c;
  }

  listar(categoria?: string) {
    const db = this.load();
    const cat = categoria?.trim().toLowerCase();
    const productos = cat ? db.productos.filter(p => p.categoria === cat) : db.productos;
    if (cat && productos.length === 0) {
      const cats = [...new Set(db.productos.map(p => p.categoria))].join(", ");
      throw new Error(`No hay productos en la categoría '${categoria}'. Categorías válidas: ${cats}.`);
    }
    return { total: productos.length, productos };
  }

  consultar(clave: string) {
    const c = this.norm(clave);
    const p = this.load().productos.find(p => p.clave === c);
    if (!p) throw new Error(`No existe el producto '${c}'. Use listar_productos para ver las claves válidas.`);
    return { ...p, disponible: p.existencia > 0 };
  }

  apartar(clave: string, cantidad: number, solicitante: string) {
    const c = this.norm(clave);
    if (!Number.isInteger(cantidad) || cantidad <= 0) throw new Error("La cantidad debe ser un entero mayor que 0.");
    if (cantidad > 10) throw new Error("No se pueden apartar más de 10 unidades por solicitud.");
    if (!solicitante?.trim()) throw new Error("El nombre del solicitante es obligatorio.");
    const db = this.load();
    const p = db.productos.find(p => p.clave === c);
    if (!p) throw new Error(`No existe el producto '${c}'.`);
    if (p.existencia < cantidad)
      throw new Error(`Existencia insuficiente de ${c}: se solicitaron ${cantidad} y solo hay ${p.existencia}.`);
    p.existencia -= cantidad;
    const ap: Apartado = {
      folio: `AP-${String(db.apartados.length + 1).padStart(4, "0")}`,
      clave: c, cantidad, solicitante: solicitante.trim(), fecha: new Date().toISOString(),
    };
    db.apartados.push(ap);
    this.save(db);
    return { ok: true, apartado: ap, existenciaRestante: p.existencia };
  }

  listarApartados(solicitante?: string) {
    const s = solicitante?.trim().toLowerCase();
    const apartados = this.load().apartados.filter(a => !s || a.solicitante.toLowerCase() === s);
    return { total: apartados.length, apartados };
  }
}
