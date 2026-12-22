# Entrada protegida de credenciales para OpenCode

Recoge credenciales en un campo local protegido y las guarda sin incluir su valor en el chat, argumentos de herramientas ni respuestas al modelo.

## Características

- Herramienta `secret_request` y comando manual `/guardar-clave`.
- Selección entre un archivo `.env` del proyecto y Credenciales de Windows.
- Confirmación de sustitución sin mostrar el valor anterior.
- Campo enmascarado con revelado temporal y cancelación.
- Respuestas limitadas al estado de la operación y el destino.

## Requisitos

- OpenCode **2.6.4**.
- Node.js 24 o posterior para las pruebas de lógica; Node.js 26.4 o posterior para el runtime Node de OpenTUI.
- Bun 1.3.14 o posterior para el runtime de terminal y sus pruebas.

## Instalación

Desde la raíz del repositorio:

```sh
npm ci
```

Añade la ruta absoluta del repositorio a la lista `plugins` de `opencode.json` en el directorio de configuración de OpenCode, sin sustituir las entradas existentes:

```json
{
  "plugins": [
    "C:/plugins/secret-entry"
  ]
}
```

Sustituye la ruta del ejemplo por la ubicación real y reinicia OpenCode. La entrada de servidor se carga desde este paquete.

## Uso

| Control | Acción |
| --- | --- |
| `/guardar-clave` | Solicitar el nombre de variable y abrir la entrada local. |
| Enter / Escape | Guardar / cancelar. |
| Ctrl+U | Vaciar el campo. |
| Mantener pulsado el ojo | Revelar temporalmente la entrada. |

## Funcionamiento

La herramienta admite únicamente metadatos públicos:

```json
{"name":"SERVICE_API_KEY","service":"Servicio","destination":"ask","envFile":".env"}
```

`destination` admite `ask`, `env` y `windows`. El parámetro `envFile` admite `.env` o `.env.sufijo` en la raíz del proyecto. No existe un parámetro para el valor. La TUI debe estar abierta en la misma sesión y proyecto. Guardar una credencial no configura automáticamente su consumidor.

El adaptador `.env` conserva otras variables, usa escritura temporal y rechaza archivos versionados, enlaces simbólicos o duros y variables multilínea existentes. La entrada admite una línea de hasta 2.048 bytes. Credenciales de Windows utiliza `@napi-rs/keyring` y un espacio de nombres por proyecto y variable.

## Compatibilidad y límites

Un archivo `.env` sigue siendo accesible a procesos con permisos de shell. El bloqueo de las herramientas habituales de lectura y edición no constituye aislamiento frente a esos procesos. La extensión no recupera credenciales ni garantiza borrar todas las copias transitorias en memoria o portapapeles. El almacén nativo está orientado a Windows; otras plataformas requieren adaptación.

## Desarrollo

```sh
npm test
npm run typecheck
```

Las pruebas nativas de almacenamiento necesitan acceso a Credenciales de Windows y permiso para crear enlaces duros temporales. Utilizan datos ficticios y eliminan sus entradas al finalizar.

Las pruebas de lógica no sustituyen la comprobación interactiva en OpenCode. Cualquier cambio en adaptadores internos requiere verificar la versión del host y el ciclo de activación y descarga.
