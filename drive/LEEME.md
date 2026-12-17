# Buzón de Google Drive (script de sincronización)

`sincronizacion.gs` es el código del Apps Script «Segundo cerebro - sincronizacion» de tu Drive.
La app le manda su copia, la baja cuando cambias de celular, archiva meses viejos y crea los avisos en Calendar.
El código no tiene ninguna clave: la clave vive en las propiedades del script.

## Qué hace la versión 2

- **Sube y baja.** Si abres la app en un celular nuevo y pegas el mismo link y la misma clave, la app trae todo sola.
- **No pisa datos de otro celular.** Si Drive tiene algo más nuevo guardado desde otro celular, la app te pregunta antes de subir.
- **No deja que un celular vacío borre Drive.** Si una copia trae menos de la mitad de los elementos que hay en Drive, el script la frena.
- **Guarda una copia de cada uno de los últimos 7 días** (pestañas ocultas `copia-AAAA-MM-DD`).
- **Archiva meses viejos.** Los meses de hace más de 210 días salen del celular y quedan en pestañas ocultas `archivo-AAAA-MM`. Las rachas (miran 200 días) y tu nivel no cambian. Desde Más → Sincronizar puedes traer un mes de vuelta.

## Cómo publicarlo (una sola vez, 3 minutos)

1. Abre el script «Segundo cerebro - sincronizacion» en https://script.google.com.
2. En `Código.gs`, borra todo y pega el contenido de `sincronizacion.gs`. Guarda (💾).
3. Arriba a la derecha: **Implementar → Gestionar implementaciones**.
4. Toca el lápiz ✏️ de la implementación que ya tienes, en **Versión** elige **Nueva versión** y toca **Implementar**.

El link `/exec` y la clave siguen iguales, así que en el celular no tienes que cambiar nada.
No pide permisos nuevos: usa las mismas hojas y el mismo calendario de antes.

Si la app dice «El script de Drive es la versión vieja», falta el paso 4.
