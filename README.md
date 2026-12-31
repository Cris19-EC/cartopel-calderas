# Grupo CARTOPEL · Control Industrial de Calderas y Vapor

Tablero interactivo independiente con la identidad visual oficial de **Grupo CARTOPEL** (`CARTONES NACIONALES S.A.I. CARTOPEL` — Parque Industrial de Cuenca, ISO 9001:2015 · BASC V5-2017) para el monitoreo fisicoquímico, eficiencia de purgas, recuperación de condensados **Cartopel / Ondutec**, control estadístico de procesos (SPC) y depuración de datos de calderas (`2010–2025`, **111.543 registros**).

## Características principales

- **Identidad corporativa CARTOPEL**: logotipo oficial a color y variante blanca alojados localmente en `public/assets/`, paleta verde bosque `#095540` / `#005239` y acento kraft `#e9e0d6` / `#9b7e5c`, tipografía `Lato` y `Roboto`, y hoja `@media print` con membrete para reportes PDF.
- **Estado del Ciclo Agua–Vapor (3 Circuitos)**: navegación directa entre **Agua de Alimentación**, **Calderas Activas** (separando automáticamente registros en `Reposo / Stand-by`) y **Condensados Cartopel / Ondutec**.
- **Operación Planta (Nuevo)**:
  - **Ciclos de Concentración (CoC) y Ahorro**: emparejamiento diario `Conductividad caldera ÷ Conductividad alimentación`, `% purga estimado = 100/(CoC − 1)`, tendencia temporal y calculadora interactiva de ahorro de agua y combustible.
  - **Retorno de Condensados (Cartopel / Ondutec)**: ranking de pureza (`≤ 60 µS/cm`, dureza `≤ 1 ppm`), alertas ácidas/Fe y detección automática de anomalía en `1ER. GRUPO` (2021–2024 vs. 2025 limpio).
  - **Control SPC (`X̄ ± 3σ`), Capacidad (`Cp / Cpk`) y Protocolos SOP**: cartas de control mensuales/quincenales frente a banda Normal ASME/ABMA, detección de rachas de deriva (`≥ 7` puntos) y protocolos de acción correctiva generados con evidencia real.
- **Analítica estadística rigurosa**:
  - Depuración en vivo (`Crudo`, `Sin imposibles`, `Sin Alc. P > M`, `Solo nota normal`, `Excluir reposo / stand-by`, `Tukey 1,5×RIC`, `3×RIC`, `P1–P99`).
  - Segmentación avanzada por destino, equipos, años, meses, fechas exactas, estado operativo, notas y reglas por variable.
  - Tendencia central y dispersión (`x̄`, mediana, moda, `G`, `H`, rango, `s²`, `s`, `CV`, cuartiles `Q₁–Q₃`, asimetría `g₁` y exceso de curtosis `g₂` sin ajuste muestral, estricto `NA ≠ 0`).
  - Matriz de correlación 11×11 con explicaciones fisicoquímicas, regresión lineal simple y múltiple (QR), residuos, superficie de costo 3D `J(θ₀, θ₁)` y validación cruzada en 5 grupos.
  - Importación local de archivos `.csv` / `.xlsx` y exportación de CSV depurado.

## Desarrollo local

```powershell
npm.cmd install
npm.cmd run dev
npm.cmd run build
```

Los archivos estáticos publicados para GitHub Pages se encuentran en `docs/` (con `.nojekyll`).

---

**Fuente de identidad visual**: https://www.cartopel.com/ (logos y paleta corporativa descargados para uso interno/académico).  
**Base de datos**: `bdcalderas_depuradita.csv` (111.543 filas, 2010–2025, empaquetada sin pérdidas en `public/data/calderas.json`).
