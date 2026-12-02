# AGENTS.md — Proyecto: Informes Meteorológicos por Ciudad

Instrucciones para agentes de IA que trabajen en este repositorio. Este archivo es la
fuente de verdad sobre **cómo se hacen las cosas aquí**. Si algo contradice tu criterio
por defecto, gana este documento.

---

## 1. Propósito del proyecto

Generar **informes y presentaciones meteorológicas por ciudad** en español, a partir de
datos reales de APIs públicas, entregados como archivos autocontenidos (Markdown y/o HTML)
que el usuario pueda abrir, leer y compartir.

**Alcance:**

- Consultar condiciones actuales, pronóstico y calidad del aire de una ciudad.
- Producir un entregable visual en Markdown (formato presentación) o HTML (página única).
- Verificar el resultado y darlo por entregado con `present`.

**Fuera de alcance:** backend, base de datos, autenticación, aplicaciones servidas en
producción. Este repositorio es de **generación de documentos**, no de software de servicio.

### Entregables históricos

| Archivo | Ciudad | Estado |
|---|---|---|
| `presentacion-clima-santiago.md` | Santiago de Chile | Entregado (presentación Marp, 16/09/2026) |
| `presentacion-clima-santiago.pdf` | Santiago de Chile | Entregado (PDF 11 diapositivas, 16/09/2026) |

---

## 2. Reglas de oro

1. **Nunca inventes datos meteorológicos.** Si no puedes obtener un valor, escribe
   `no disponible`. Una cifra inventada es el peor fallo posible en este proyecto.
2. **Todo dato lleva fuente.** Cierra cada entregable con una sección de fuentes y
   metodología que indique API, coordenadas, zona horaria y hora de consulta.
3. **Verifica antes de entregar.** Confirmar que el archivo existe, que el contenido es
   coherente y que las horas y fechas cuadran (ver §6).
4. **Idioma: español.** Todo el contenido de los entregables va en español, incluidos
   títulos, condiciones del clima y recomendaciones.
5. **Datos reales por API, no scraping.** Los sitios de clima devuelven `403` con
   frecuencia; las APIs de Open-Meteo no.
6. **Un archivo por ciudad y por tipo de entregable.** Nada de sobrescribir la ciudad de
   otro informe.
7. **Sin dependencias externas en HTML.** Un solo archivo que funcione con doble clic,
   sin CDN, sin JS obligatorio, sin fuentes remotas.

---

## 3. Fuentes de datos

### 3.1 API principal — Open-Meteo (sin API key)

**Pronóstico y condiciones actuales:**

```
https://api.open-meteo.com/v1/forecast
  ?latitude={LAT}&longitude={LON}
  &current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m,cloud_cover,pressure_msl,is_day
  &daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,uv_index_max,sunrise,sunset
  &hourly=temperature_2m,precipitation_probability
  &timezone={TZ}&forecast_days=7
```

**Calidad del aire:**

```
https://air-quality-api.open-meteo.com/v1/air-quality
  ?latitude={LAT}&longitude={LON}
  &current=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,ozone,european_aqi
  &timezone={TZ}
```

Se consultan con `web_fetch`. Documentación: <https://open-meteo.com/>

### 3.2 Ciudades y coordenadas conocidas

Usa siempre estas coordenadas y zonas horarias; no las estimes de memoria.

| Ciudad | Latitud | Longitud | Zona horaria |
|---|---|---|---|
| Lima, Perú | -12.0464 | -77.0428 | `America/Lima` |
| Santiago, Chile | -33.4489 | -70.6693 | `America/Santiago` |
| Bogotá, Colombia | 4.7110 | -74.0721 | `America/Bogota` |
| Quito, Ecuador | -0.1807 | -78.4678 | `America/Guayaquil` |
| Buenos Aires, Argentina | -34.6037 | -58.3816 | `America/Argentina/Buenos_Aires` |
| Montevideo, Uruguay | -34.9011 | -56.1644 | `America/Montevideo` |
| São Paulo, Brasil | -23.5505 | -46.6333 | `America/Sao_Paulo` |
| Ciudad de México | 19.4326 | -99.1332 | `America/Mexico_City` |
| Caracas, Venezuela | 10.4806 | -66.9036 | `America/Caracas` |
| Madrid, España | 40.4168 | -3.7038 | `Europe/Madrid` |

Para una ciudad nueva: añádela a esta tabla **en el mismo cambio** en que generas su informe.

### 3.3 Códigos WMO (`weather_code`)

| Código | Significado (es) | Icono |
|---|---|---|
| 0 | Despejado | ☀️ |
| 1 | Mayormente despejado | 🌤️ |
| 2 | Parcialmente nublado | ⛅ |
| 3 | Nublado | ☁️ |
| 45, 48 | Niebla | 🌫️ |
| 51, 53, 55 | Llovizna (débil / moderada / densa) | 🌦️ |
| 61, 63, 65 | Lluvia (débil / moderada / fuerte) | 🌧️ |
| 71, 73, 75 | Nieve | ❄️ |
| 80, 81, 82 | Chubascos | 🌧️ |
| 95 | Tormenta eléctrica | ⛈️ |
| 96, 99 | Tormenta con granizo | ⛈️ |

### 3.4 Escala AQI europea (`european_aqi`)

| Rango | Clasificación |
|---|---|
| 0–20 | Buena |
| 20–40 | Aceptable |
| 40–60 | Moderada |
| 60–80 | Pobre |
| 80–100 | Muy pobre |
| >100 | Extremadamente pobre |

### 3.5 Escala UV

`0–2` bajo · `3–5` moderado · `6–7` alto · `8–10` muy alto · `11+` extremo.

---

## 4. Convenciones de archivos

### Nombres

- Minúsculas, kebab-case, sin acentos ni `ñ`: `presentacion-clima-santiago.md`,
  `informe-clima-lima.html`.
- Patrón: `{tipo}-clima-{ciudad}.{ext}` con `tipo` ∈ `presentacion` | `informe`.
- El `.md` de presentación y el `.html` de la misma ciudad **pueden coexistir**; no se
  sobrescriben entre sí.

### Markdown de presentación

- Formato **Marp**: front-matter `marp: true`, `paginate: true`, `lang: es`, y
  diapositivas separadas por `---`.
- Además de renderizar como presentación, debe leerse bien como documento plano.
- Estructura de diapositivas recomendada:
  1. Portada (ciudad, fecha, hora local, coordenadas)
  2. Resumen ejecutivo
  3. Condiciones actuales (tabla)
  4. Pronóstico de 7 días (tabla)
  5. Día crítico / punto de inflexión
  6. Calidad del aire
  7. Sol y radiación UV
  8. Contexto climático de la ciudad
  9. Recomendaciones prácticas
  10. Fuentes y metodología + cierre

### HTML de informe

- Archivo **único y autocontenido**: CSS en `<style>`, sin CDN ni dependencias.
- Debe verse bien en móvil y escritorio (usa `clamp()`, grid/flex, `max-width`).
- `lang="es"`, `<meta name="viewport">` presente.
- Sin JS salvo que el usuario pida interactividad o autoactualización.

---

## 5. Flujo de trabajo estándar

1. **Determinar la ciudad** y confirmar sus coordenadas en §3.2.
2. **Obtener el tiempo actual del sistema** (`Get-Date -Format "yyyy-MM-dd HH:mm:ss zzz"`)
   para poder validar después la coherencia de horas.
3. **Consultar las APIs** con `web_fetch` (pronóstico + calidad del aire) en paralelo.
4. **Convertir** los códigos WMO/AQI a texto en español usando §3.3–§3.5.
5. **Redactar el entregable** en el formato pedido (§4).
6. **Verificar** según §6.
7. **Entregar** con `present` e indicar la ruta y, si aplica, la URL.
8. **Actualizar** la tabla de entregables en §1 y, si es ciudad nueva, la tabla de §3.2.

---

## 6. Verificación obligatoria antes de entregar

- [ ] El archivo existe y tiene contenido no vacío (`Get-ChildItem`).
- [ ] La hora local del informe **concuerda** con la zona horaria de la ciudad, no con la
      hora del sistema del operador. Comprobar el desfase (p. ej. Lima GMT-5 vs Santiago
      GMT-3).
- [ ] La fecha corresponde al día real de la consulta (verifica el día de la semana).
- [ ] Las unidades están presentes en todas las cifras (°C, %, km/h, mm, hPa, µg/m³).
- [ ] No hay valores de relleno, `TODO`, `lorem ipsum` ni cifras sin origen.
- [ ] Si se sirve por HTTP, la URL responde `200` (ver §7).
- [ ] Si es HTML, se abre correctamente sin conexión a internet.

---

## 7. Servir archivos localmente

```powershell
python -m http.server 8080 --bind 127.0.0.1 --directory "C:\Users\User\Downloads\dsh-testing"
```

- Lanzar siempre como **job en segundo plano** (no bloquea la sesión).
- URL resultante: `http://127.0.0.1:8080/{archivo}`.
- Verificar con `Invoke-WebRequest` que devuelve `200` antes de anunciar el enlace.
- **Cuidado:** un `.md` servido por HTTP se ve como **texto plano**. Para verlo como
  presentación hay que renderizarlo (ver §8). No prometas diapositivas por esa vía.
- Detener el job cuando el usuario lo pida o cuando el archivo servido se elimine.
- **No** iniciar servidores que sustituyan la GUI de DSH en `127.0.0.1:3080`.

---

## 8. Herramientas de renderizado

| Objetivo | Comando |
|---|---|
| Previsualizar Marp en VS Code | Extensión *Marp for VS Code* → abrir `.md` → *Toggle preview* |
| Exportar a PDF/HTML/PPTX | `npx @marp-team/marp-cli presentacion-clima-{ciudad}.md` |
| Exportar a PDF | `npx @marp-team/marp-cli --pdf --browser chrome presentacion-clima-{ciudad}.md` |

Requieren descarga de paquetes por red: pide confirmación antes de instalar.

- **Usa siempre `--browser chrome`.** Evita que Marp descargue su propio Chromium (~150 MB):
  reutiliza el Chrome ya instalado (`C:\Program Files\Google\Chrome\Application\chrome.exe`,
  v152 probado) y cae a Edge si no lo encuentra.
- Resultado verificado: PDF 16:9 de 960×540 pt, una página por diapositiva, con acentos,
  subíndices (PM2.5, NO₂, O₃) y emojis correctos. Para validar un PDF exportado, cuenta
  páginas y extrae texto con `pypdf`; `pdftotext`/`qpdf` **no** están instalados en esta
  máquina.

---

## 9. Riesgos y trampas conocidas

- **Scraping de sitios de clima:** `pronosticoextendido.net` y similares devuelven `403`
  (protección anti-bot). No insistas: usa las APIs de §3.1.
- **Zonas horarias:** Chile usa GMT-3/-4 según horario de verano; Perú GMT-5 fijo. Nunca
  asumas el mismo offset. Usa siempre el parámetro `timezone` de la API.
- **Datos modelados, no de estación:** Open-Meteo devuelve el punto de malla más cercano
  (p. ej. Santiago: -33.43, -70.64, 538 m). Indica siempre la latitud/longitud efectiva en
  la sección de metodología y añade una nota de que distritos con otra altitud pueden
  diferir varios grados.
- **"Nublado" vs "parcialmente nublado":** el `weather_code` de `current` y el de `daily`
  pueden diferir el mismo día. Es normal: `daily` resume el día completo. No lo "corrijas".
- **Calor con humedad baja:** la sensación térmica puede ser *menor* que la temperatura
  (Santiago, 26.3 °C → 24.9 °C). No es un error de cálculo.
- **`git` no inicializado:** este directorio no tiene `.git`, así que DSH no dispone de
  marcador de raíz de proyecto y la búsqueda hacia arriba no queda acotada: podría
  incorporar `AGENTS.md` de directorios superiores. Verificado que este archivo se carga
  igualmente, pero `git init` hace el comportamiento determinista. Ver §10.

---

## 10. Notas sobre este propio archivo

- DSH carga `AGENTS.md` (y `CLAUDE.md`) desde la raíz del proyecto hasta el directorio de
  trabajo, de más amplio a más específico; los archivos más específicos ganan.
- El marcador de raíz de proyecto por defecto es `.git`. Este directorio **no es un
  repositorio git**, así que la raíz no está marcada y la cadena de instrucciones no queda
  acotada. Comprobado que el archivo se carga y se recarga igualmente; ejecutar `git init`
  aquí solo lo vuelve determinista y evita arrastrar instrucciones de directorios
  superiores.
- Si necesitas reglas personales que no se versionen, usa `AGENTS.local.md` (overlay local).
- Mantén este archivo por debajo de ~64 KB; es el presupuesto de contexto por defecto.
- Al cambiar convenciones, actualiza este archivo **en el mismo cambio** que el código o
  los entregables que las usan.
