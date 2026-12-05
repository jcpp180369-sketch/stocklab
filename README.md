# StockLab — Simulador de reposición de inventario

StockLab ayuda al encargado de compras a decidir qué pedir al proveedor. Calcula el stock de seguridad, el punto de reorden y la cantidad a pedir de cada componente: resistencias, condensadores, diodos, LEDs, bobinas, transistores y circuitos integrados.

El resultado es una orden de compra realista:

- las cantidades se redondean a bolsas cerradas (unidad de empaque);
- las líneas se priorizan por urgencia y se ajustan a un presupuesto máximo;
- la orden se exporta como CSV.

Todo se calcula en el navegador. No hay backend ni claves de API.

## Requisitos

- Node.js 18 o superior (con npm)

## Acceso con usuario y contraseña

Para entrar a StockLab hay que iniciar sesión en `/login.html`. La comprobación se hace **en el servidor**, nunca en el navegador:

- **En Vercel**, `middleware.js` se ejecuta antes de entregar cualquier archivo. Sin una sesión válida, redirige al login, y el CSV de ejemplo responde 401.
- **En `npm run dev`**, un plugin de Vite aplica la misma lógica (`server/auth.js`).
- **La sesión** es una cookie `HttpOnly`, `Secure` y `SameSite=Lax`, firmada con HMAC-SHA256, que dura 8 horas. Si cambias la contraseña, todas las sesiones abiertas se cierran.
- **Cerrar sesión**: el botón de la cabecera de la app.

Las credenciales **no están en el código** ni en Git. Se leen de estas variables de entorno:

| Variable | Contenido |
|---|---|
| `STOCKLAB_USER` | usuario |
| `STOCKLAB_PASSWORD` | contraseña |
| `STOCKLAB_SESSION_SECRET` | texto aleatorio largo para firmar la sesión |

- **En local**: copia `.env.example` como `.env.local` y rellena los valores. Git ignora ese archivo.
- **En Vercel**: ve a *Settings → Environment Variables* o usa `vercel env add STOCKLAB_USER production` (y lo mismo con las otras dos variables). Luego vuelve a desplegar.
- **Si falta alguna variable**, el acceso queda cerrado: nadie puede entrar.

## Ejecutar en local

```bash
cp .env.example .env.local   # y rellena usuario, contraseña y secreto
npm install      # instala las dependencias
npm run dev      # abre http://localhost:5173 (pide iniciar sesión)
npm test         # ejecuta las pruebas con Vitest
npm run build    # genera la versión de producción en dist/
```

## Uso

1. **Cargar datos** de alguna de estas formas:
   - **Cargar archivo CSV**: el archivo debe tener las columnas obligatorias `sku, nombre, categoria, stock_actual, demanda_diaria, desv_demanda, lead_time_dias, costo_unitario`. La columna `unidad_empaque` es opcional. Las demás columnas se ignoran. Se aceptan los separadores `,` y `;`, y la coma decimal (`0,25`).
   - **Usar datos de ejemplo**: carga `public/inventario_ejemplo.csv`.
   - **Agregar fila**: para escribir los datos a mano. Las filas cargadas desde un CSV también se pueden editar o borrar en la tabla, incluida la unidad de empaque.
2. **Elegir los parámetros**:
   - Nivel de servicio: 90 % (Z = 1,28), 95 % (Z = 1,65) o 99 % (Z = 2,33).
   - Días de cobertura objetivo (30 por defecto).
   - Presupuesto máximo (S/): opcional. Vacío significa sin límite. Si es negativo o no es un número, se muestra un error y no se simula.
3. Pulsar **Simular reposición**.
4. Revisar la orden y pulsar **Exportar orden de compra (CSV)**.

## Fórmulas

| Concepto | Cálculo |
|---|---|
| Stock de seguridad (SS) | ⌈Z × desv_demanda × √lead_time_dias⌉ |
| Punto de reorden (ROP) | ⌈demanda_diaria × lead_time_dias + SS⌉ |
| Stock objetivo | ⌈demanda_diaria × (lead_time_dias + días_cobertura) + SS⌉ |
| Cantidad necesaria | stock objetivo − stock_actual si stock_actual ≤ ROP; si no, 0 |
| Cantidad a pedir | cantidad necesaria redondeada hacia arriba al múltiplo de `unidad_empaque` (p. ej. 190 en bolsas de 25 → 200) |
| Días de cobertura | stock_actual / demanda_diaria (1 decimal; "∞" si la demanda es 0) |
| Estado | **Crítico** si stock_actual < demanda_diaria × lead_time_dias; **Reordenar** si stock_actual ≤ ROP; **OK** en otro caso |
| Costo de la línea | cantidad × costo_unitario (S/) |

Los resultados se ordenan por estado (Crítico, luego Reordenar, luego OK) y, dentro de cada estado, por días de cobertura de menor a mayor.

## Prioridad y presupuesto

1. Solo entran en la orden las líneas con cantidad a pedir > 0.
2. Se ordenan por estado (primero **Crítico**, luego **Reordenar**) y, dentro de cada estado, por días de cobertura de menor a mayor. Ese orden es la columna **Prioridad** (1, 2, 3…).
3. Se recorren en ese orden:
   - si el costo completo de la línea cabe en el presupuesto restante, queda **En orden** y se descuenta;
   - si no cabe, queda **Pendiente por presupuesto** y se pasa a la siguiente (nunca se compra una línea a medias).
4. Las tarjetas muestran el costo de la orden, el costo del pedido completo y el presupuesto usado y restante. Los montos se comparan en céntimos para evitar errores de redondeo.

El filtro por categoría solo cambia lo que se ve. La prioridad y el presupuesto se calculan con todas las categorías.

**Ejemplo con los datos de ejemplo** (95 %, 30 días, presupuesto S/ 400):

- quedan En orden CI-LM7805, LED-RGB, DIO-1N4007 y RES-220;
- el total es S/ 389.50 y quedan S/ 10.50;
- TRA-IRF540 (S/ 153) y CI-NE555 (S/ 123.75) quedan pendientes porque no caben después de las tres primeras;
- RES-220 (S/ 95) sí entra.

### Exportar orden de compra

El botón genera `orden_compra_AAAA-MM-DD.csv` solo con las líneas **En orden**, en orden de prioridad. Tiene las columnas `sku, nombre, cantidad, unidad_empaque, costo_unitario, costo_linea`, separador coma, punto decimal y codificación UTF-8 con BOM, para que Excel muestre bien las tildes.

El botón se desactiva si no hay líneas en orden, o si cambiaste datos o parámetros después de simular.

## Validación

Una fila se rechaza si:

- el SKU está vacío;
- algún valor numérico está vacío o no es numérico;
- el stock, la demanda o la desviación son negativos;
- el lead time es ≤ 0;
- el costo unitario es ≤ 0.

Si `unidad_empaque` falta, está vacía, no es numérica, es ≤ 0 o no es entera, la fila **no se rechaza**: se usa 1 y se muestra una **advertencia**.

Rechazos y advertencias aparecen en el panel **Filas rechazadas y advertencias**, con su número de fila del CSV (el encabezado cuenta como fila 1) y el motivo. Las filas válidas se procesan igualmente. Si no hay datos o el archivo no es un CSV válido, se muestra un mensaje y no se ejecuta la simulación.

## Estructura

```
data/inventario_ejemplo.csv      datos de ejemplo (usados por las pruebas)
public/inventario_ejemplo.csv    datos de ejemplo (servidos por la app)
src/lib/reposicion.js            lógica pura: lectura de CSV, validación, cálculos, presupuesto y CSV de la orden
src/lib/descarga.js              descarga del archivo en el navegador
src/login.jsx, login.html        pantalla de inicio de sesión
server/auth.js                   control de acceso (sesión firmada), con pruebas en server/auth.test.js
middleware.js                    middleware de Vercel que exige sesión
src/lib/reposicion.test.js       pruebas con Vitest
src/lib/formato.js               formato de soles y números (es-PE)
src/components/                  tabla editable, resultados y filas rechazadas
src/App.jsx                      pantalla principal
```

## Desplegar en Vercel

No necesita configuración extra: Vercel detecta Vite automáticamente.

**Opción A — desde GitHub**

1. Sube el proyecto a un repositorio de GitHub.
2. En [vercel.com/new](https://vercel.com/new), importa el repositorio.
3. Vercel detecta el preset **Vite** (build `npm run build`, salida `dist`). Pulsa **Deploy**.

**Opción B — desde la terminal**

```bash
npm i -g vercel
vercel          # despliegue de prueba
vercel --prod   # despliegue a producción
```

Antes del primer despliegue, define en Vercel las tres variables de entorno de la sección [Acceso](#acceso-con-usuario-y-contraseña). Sin ellas, nadie podrá entrar.

Si el proyecto está conectado a GitHub, cada `git push` a `main` despliega solo en producción.
