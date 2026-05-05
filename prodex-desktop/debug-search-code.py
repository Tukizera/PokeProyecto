import sqlite3

CODE = 'UL8VGM9093'
con = sqlite3.connect('C:/PokeDB/db/pokedb.sqlite')
con.row_factory = sqlite3.Row
cur = con.cursor()

# 1. Listar todas las tablas para buscar columnas de texto
print("=== Tablas de la DB ===")
tables = [r['name'] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'")]
print(tables)

print("\n=== Columnas TEXT por tabla ===")
for tbl in tables:
    cols = cur.execute(f"PRAGMA table_info({tbl})").fetchall()
    text_cols = [c['name'] for c in cols if 'TEXT' in (c['type'] or '').upper() or 'VARCHAR' in (c['type'] or '').upper()]
    if text_cols:
        print(f"  {tbl}: {text_cols}")

# 2. Buscar el código en cada columna text de cada tabla
print(f"\n=== Buscando '{CODE}' en toda la DB (case-insensitive) ===")
hits = 0
for tbl in tables:
    cols = cur.execute(f"PRAGMA table_info({tbl})").fetchall()
    text_cols = [c['name'] for c in cols if 'TEXT' in (c['type'] or '').upper() or 'VARCHAR' in (c['type'] or '').upper()]
    if not text_cols:
        continue
    where = ' OR '.join([f"UPPER({c}) LIKE ?" for c in text_cols])
    params = [f"%{CODE.upper()}%"] * len(text_cols)
    try:
        rows = cur.execute(f"SELECT * FROM {tbl} WHERE {where} LIMIT 10", params).fetchall()
        if rows:
            print(f"\n  [HIT] {tbl} ({len(rows)} match):")
            for r in rows:
                d = dict(r)
                # Trim source_paste to keep output readable
                if 'source_paste' in d and d['source_paste'] and len(d['source_paste']) > 400:
                    d['source_paste'] = d['source_paste'][:400] + '...'
                print(f"    {d}")
            hits += len(rows)
    except sqlite3.OperationalError as e:
        print(f"  [ERR] {tbl}: {e}")

if hits == 0:
    print(f"\n  [NONE] '{CODE}' no aparece en ninguna columna de texto de PokeDB.")

# 3. Mostrar muestras de source_paste para ver qué formato esperar
print("\n=== Muestra de source_paste no vacíos en teams (primeros 3) ===")
samples = cur.execute("""
    SELECT id, source_paste FROM teams
    WHERE source_paste IS NOT NULL AND source_paste != ''
    LIMIT 3
""").fetchall()
for r in samples:
    paste = r['source_paste']
    preview = paste[:200] if paste else ''
    print(f"  team_id={r['id']}: {preview}{'...' if paste and len(paste) > 200 else ''}")

con.close()
